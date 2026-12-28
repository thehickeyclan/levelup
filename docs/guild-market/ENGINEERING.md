# Guild Market · engineering guide

Updated December 28, 2026. [Product](PRODUCT.md) · [Releases](RELEASES.md) · [Decisions](DECISIONS.md)

## December 28 negotiation candidate

The listing uses the existing checkout and offer entry points. Shared logic lives in apps/mobile/lib/market-guide.ts, vault.ts and negotiation.ts. Pricing comes from market-fees.ts. The cash order includes shipping reimbursement and excludes postage purchases. Trade fees are a separate payment. A $750 price produces a $45 fee and $705 before postage.

The pending migration 20261228190000_market_negotiations.sql depends on the earlier collector and messaging schema. One pending offer per tenant, buyer and listing. Counters store previous amounts in revisions and change the deadline. The server checks participant identity, turn, blocks and the previous deadline. The thread is private and bound to an offer, with public Q&A and ordinary DMs separate. Notification links use the corresponding thread. A seller-only request reads the minimum. Public listing objects never contain the threshold.

gm_accept locks the offer and both listings in deterministic order, verifies stock and turn, rechecks the minimum, deducts one selected size and creates linked orders and trades in one transaction. Buy Now still uses reserveOrder and the same listing lock. gm_sizes and gm_availability serialize stock and settings with checkout. Failed payments rely on existing Stripe verification and scheduled release. Accepted cash offers allow 24 hours. Trade payments require both fees and then any cash within 72 hours. This branch includes the exchange changes from #24. Both receipts are necessary for completion and disputes block payout recording. Keep the existing manual payout method.

Run [the count-only preflight](../../supabase/scripts/check-market-negotiations.sql) with full visibility at cutover. Look for zero duplicate groups, two enabled collector triggers, four restrictive DM policies and both candidate objects absent before the first install. A partial install requires inspection. Review outstanding reservations, unpaid orders and open trades without clearing customer records. These counts cannot establish Stripe event delivery, permissions or applied policy definitions. Reconcile pending payment events separately. New writes can race the snapshot. The unique index is the final duplicate check.

Before rollout, verify zero duplicate pending keys, no in-flight legacy callbacks, and the existence of every required table, column and role on a production-equivalent copy. Verify service access to all three functions and minimum storage and denial for browser clients. The database changes restrict old size writers and reject legacy fee-only completion. Coordinate these changes with the new handlers and replay verified pending events. No standalone migration ahead of the application cutover. Keep all customer rows. Rollback requires matching API and policy versions. Do not re-enable payment-only completion.

## Boundaries and code map

This is the Guild repository, thehickeyclan/levelup. Market has its own transaction model. Recruiting data, family contact lists and coaching subscriptions are outside its scope. Use GitHub main for the deployed baseline and the linked PR heads for pending paths.

| Surface | Implementation | Key invariant |
| --- | --- | --- |
| Mobile web | `app/(market)/market/`, `components/market/` | Public browsing works signed out. Keep tap targets legible at 320, 375 and 390 px. Check desktop at 1000 px and full width. |
| Native | `apps/mobile/app/`, `apps/mobile/components/` | Expo routes and native share sheet need installed-build QA. A web deploy never proves iPhone release. |
| Shared rules | `apps/mobile/lib/market-{fees,shipping,stories,terms}.ts`, `collector.ts`, `swap.ts` | Reuse calculations and state transitions. Server enforces them again. |
| API | `app/api/market/`, `lib/market/auth.ts` | Resolve tenant, validate user and resource membership before privileged operations. Never serialize private columns to public clients. |
| Messaging | `app/api/guild/messages/`, `lib/guild-messaging.ts`, `lib/market/listing-dm.ts` | A public question, listing DM, offer, order, dispute and trade are separate contexts. Neither a guessed ID nor an admin login should grant routine access to private chats. |
| Payments | `app/api/market/webhook/`, `lib/market/reservation.ts`, `app/api/admin/market/[orderId]/payout/` | Reconcile intent, amount, identities, currency, reservations, refunds and disputes. Recording a payout is not sending money. |
| Analytics | `components/market/pulse.tsx`, `lib/market/pulse.ts` | Admin-only aggregates. Founder account mapping and founding collector badges are independent. Missing classification is unknown. |

## Database and release dependencies

SQL migrations in `supabase/migrations/` are hand-applied by Matt. Verify presence before acting. Do not replay an already applied migration. No secrets, customer IDs or personal data in these files or PR evidence.

| Migration | Purpose | December 28 evidence |
| --- | --- | --- |
| `20261228120000_guild_listing_dm.sql` | Listing DM shape and restrictive client insert policies | Both server-only insert policies visible in the Guild project. The REST schema does not expose the check constraint definition. |
| `20261228150000_guild_collect.sql` | Collector table, stock view, fulfillment, revision, inventory and order triggers | Owner reported completion. Dashboard displayed success and both trigger bindings. App reads passed and anonymous table/view reads failed with 42501. Local PostgreSQL checked behavior. |
| `20261228170000_guild_dm_participant_reads.sql` | Narrow direct SELECT access for listing DMs and messages | Production dashboard confirmed both participant SELECT policies for anon and authenticated on December 28. Isolated PostgreSQL confirmed participant access and denied an unrelated admin. Do not replay. |

### Search, collections and sharing in #24

The initial feed is bounded. The discover endpoint queries `market_stock` for active, unlocked, positive-stock records, filters before pagination, reads 61 IDs for a 60-row page and hydrates the first 60. Stable ID order breaks ties. The all filter admits buy, trade or offers. Showcase-only inventory belongs in collections. Size rows with zero quantity must not match. Never expose the reservation holder.

The preview warning appears when the full search request fails. The fallback can only filter already loaded pairs. A missing view, missing privilege, network error or hydration failure can all produce this warning. Test the first page, page two, empty results, multi-size stock, signed-in access and recovery. Record stage and coarse error codes only. Do not log query text or URLs containing searches.

Private records and Wanted entries are separate from public listings. Server queries bind owner and tenant. Use active, unlocked inventory for matching. Mutual suggestions require both sides to opt in. The snapshot reads up to 250 personal entries, 150 candidate listings, 150 owned listings and 300 reciprocal wants. This is a bounded recent sample. Dedupe, paging, normalization and duplicate owned pairs remain follow-ups. Sharing uses a maximum of five Wanted entries, excludes budgets and private records and generates an uncached image. No automatic posting.

### Messaging in #23

The server resolves the seller, buyer, tenant and listing, verifies bilateral blocks and constrains each DM to two participants. The ordinary inbox must exclude empty DM drafts before limiting results. Direct opens may retrieve the current empty composer. Staff review is through the existing compliance queue for reported content. The public reply stays on the listing. DM push is generic and must be skipped if recipient preferences cannot be loaded. No DM SMS.

### Transaction state and failure handling

| Path | Current production baseline | #24 behavior and remaining proof |
| --- | --- | --- |
| Cash sale | Buyer payment, seller purchases postage, tracking, buyer confirms, admin verifies and records external payout | No new payout rail. Check signed webhooks, seller recipient, partial refunds, payout references, disputes and repeated submissions with test accounts. |
| Straight trade | Both fees can mark a trade completed before either shipment | Fee clearance moves reserved pairs to traded and the deal to shipping atomically. Each side supplies its own tracking and confirms only the other shipment. Two confirmations complete. |
| Cash plus trade | Linked order and trade can disagree on completion | Cash and both fees must clear. The trade controls both shipments. The receiver’s shipment maps to the linked seller order. Completion mirrors to the order. Proposed payout guard requires both receipts. |
| Exceptions | Legacy completion is not proof of receipt | A reported problem pauses the deal. Linked refunds and disputes pause the trade. Ordinary unpaid cancellation and expiry release reservations. Legacy webhook retries may preserve empty revision-zero records. Never manufacture receipts. Escalate missing proof for manual review. |

The server compares the trade revision and side on participant fulfillment updates. A stale update must reload. Carrier links open USPS, UPS or FedEx tracking. A typed tracking number is not a verified carrier scan, proof of delivery or authentication of the shoe. Pirate Ship is an external label option. The 48-hour inspection, postage and settlement helpers under `lib/market/exchange/` are test-only.

**Address blocker.** Ordinary paid orders have a buyer destination visible to the seller while paid or shipped. Fee checkout does not collect two destinations. A linked cash order supplies at most one direction. No safe reciprocal trade-label flow was found. Do not ask customers to exchange home addresses in chat. Prototype two label-only handoffs with authorized test addresses, restricted access, expiry, correction and support recovery. No new access or live postage purchase without approval.

## Verification and rollback

Use Node 22 and npm. Run `npx vitest run > /tmp/vitest.txt 2>&1` and inspect failures before proceeding. Run `npx tsc --noEmit`, `npm run build`, then `npm run typecheck` and `npx expo export --platform ios` in `apps/mobile`. Run isolated database and route tests with buyer, seller, unrelated member and admin identities. Avoid production writes, customer alerts and real charges.

On release failure preserve reservations and receipts, stop the affected rollout, compare the deployed SHA with the last known good build, and reconcile open paid deals before reverting application code. Never drop collector records or recreate payments during recovery. Review compatibility with the earlier webhook before changing a deployment.

## Search recovery in the #24 follow-up

The shared parser gives an explicit size marker priority over model numbers. “Combat Speed 4 size 11” searches the model including 4 and requires size 11. Failed stock or listing reads yield a non-cacheable 503 with a one-second retry hint and stage-only warning. Web and iPhone retry a transient read once and discard stale responses after a filter change. The fallback only has previously loaded inventory. It must not claim a definitive empty result. Failed optional miss counting does not invalidate an empty search.
