# Guild Market · engineering guide

Updated December 28, 2026. [Product](PRODUCT.md) · [Releases](RELEASES.md) · [Decisions](DECISIONS.md)

## Directory contract

Web Training and iPhone Find use the same active coach projection and ordering. The mobile GET for open sessions accepts view=directory. The default feed is unchanged. The next session comes from a public, scheduled session with remaining seats in the next 14 days. Private calendars are separate. The server checks aggregate seat counts and paid status for checkout placeholders. Never send roster, buyer or payment data to the public directory.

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

### Account and waiver dependencies · December 28

The checked-in users role constraint has no neutral Market member. The short signup posts parent with marketOnly, which skips phone and ZIP. Both clients currently authenticate with email and password. Market authorization, listing DMs and payout recipient routing use role. A new membership model requires scoped access review, data compatibility checks, a migration plan and a way to authenticate with the proposed fields. Never convert every shopper to a parent. No production SQL was executed.

The waiver is marked draft. Booking and registration check acceptance in some paths. Cart accepts missing consent, and the writer logs failures without stopping checkout. The current iPhone cart lacks the web checkbox. Require a verifiable signer and persist the approved version, athlete, session and timestamp before confirming. Reconcile older app clients before enforcing. Keep the separate guest roster access issue open.

PR #30 uses market as a signup intent. The server maps declared ages 13–17 to youth_wrestler with the existing self-managed record and adults to the existing parent role. The Market form skips ZIP. Birth inputs are not stored by signup. Existing account roles and payout routing remain unchanged. Clients without birth details must sign up on the web or update. This is self-declaration. Full separation of training roles is still pending.

## December 28 · Seller corrections and campaign

The homepage joins reviewed photo IDs to tenant-scoped, active, unreserved listings. Campaign WebP assets contain the shoe only. Prices, sizes and links use current listing data. Remove static assets when retiring the campaign. Aliases are deterministic display labels and can collide. Route and authorize with the seller ID only.

Web and native owners can PATCH only the description. Existing ownership, status and lock checks apply. The photo policy compares effective options including price changes. New deals still need three photos. Buyers receive no condition read, and trade review no longer joins the AI table. Seller tools retain private observations. No schema, grants, payout, price or message changes.

Signup currently auto-confirms email and collects a phone without proof of ownership. Neither is a verified contact signal.

## Coaching revenue release boundary

Direct booking by link already accepts pending coaches. Directory review and suspended or rejected accounts are separate. The standard 85/15 split remains in lib/pricing.ts. The Solo and Club sandbox has no production call site. The production webhook handles the-guild metadata, while the sandbox requires guild-coaching, a connected account and test mode. Preserve this boundary until subscription consent, account onboarding, durable idempotency, event routing and sandbox reconciliation are verified together. Do not activate draft #14 as a billing migration. No automatic backfill of agreements.

## Family booking compatibility

Keep #15 separate. Its schema and agreement changes are not part of the booking navigation release. The current waiver is parent-specific and recording is best effort. Older native cart clients can omit acceptance. A youth checkout is not proof of guardian consent. Do not claim verified consent without a persisted link to the signer, athlete, session and waiver version. Do not add the draft club field until the column is verified. Keep sign-in returns local to Guild and native destinations restricted to known screens.

### Seller eligibility

Check the server-side role and the self-managed youth record before reserving a size, returning a hosted payment link or recording an external payout. Recheck both sellers for trade fees. An account link alone establishes no financial authorization. Live Market has no trusted youth payment mandate, so youth seller and trade payment paths remain unavailable until guardian authorization and provider verification can be validated. Preserve purchase history and review any prior settlements manually. Treat a changed recipient, unknown role or failed lookup as ineligible.

### Trade receipts

Payment callbacks verify both fee sessions against the tenant, trade, payer, amount and charge. A cash order with a reversed fee keeps its payment intent under dispute. Only the winning fees_pending to shipping transition emits a payment update. The installed guild_sync_swap trigger handles inventory and linked order status. The participant endpoint uses revision checks and opposite-side receipts. A provider outage blocks advancement while issue reporting stays available. The legacy completion status alone cannot authorize settlement. No new delivery addresses are exposed. Support must confirm unresolved shipping details outside chat.

### Subscription recovery in the sandbox

Only a matching, paid, non-refunded direct booking created after explicit agreement can claim a start. The claim records the original terms, customer, merchant and booking. On retry, reconcile all provider subscription statuses for that customer first. Only retry an unchanged claim using the original idempotency key within an hour. After that, reconcile only. A competing write cannot erase a recorded result. A subscription ID alone never grants access.

Live billing remains disabled. The tests use an in-memory versioned store and a simulated provider. Before live activation require a durable atomic journal, signed event routing, explicit terms, entitlement and cancellation reconciliation, payment failure recovery, grandfathering checks, and test-mode provider validation. Pending, canceled and incomplete invoices cannot silently enroll an existing customer.

## Market indexing

Start with the tenant-scoped market_stock view, limited to active unlocked inventory with stock. Read only product facts for search. Published offers in market_listings are separate from private pairs in market_collector. The latter is never a source. No seller accounts, conversations, free-form descriptions, youth details or payment data in the search projection. Only fixed-price sales with positive integer cents, a model, available size and HTTPS photo get Product and Offer. Recheck listing state before loading photos. Keep checkout authority in the existing transaction code.

Brand and model guides require three pairs and two sizes. A model group identical to the whole brand is suppressed. Filters share the Market canonical. Each pair uses its own canonical regardless of preselected size. The search directory is bounded at 500 listings. Split into stable sitemap pages before that threshold. Verify private routes using existing auth tests. Robots directives are crawl hints only.

## December 29 — Staged storefront identity

Leave GUILD_MARKET_HANDLES unset. No production migration, backfill or activation. The additive migration 20261229160000_market_storefront_handles.sql adds a dedicated table, indexes and invoker triggers. It also adds a narrowly scoped hook to public.users for account anonymization. Review its impact on the deletion flow before applying even with the application switch off. RLS has no client policies. Public, anon and authenticated privileges are revoked. The server binds tenant and seller to the authenticated request. Moderation requires an active Guild admin in the server-only GUILD_MARKET_HANDLE_REVIEWERS UUID list in addition to the existing admin check. The empty list denies everyone. No names or contact data come from account profiles. The owner alone receives editor data in the private, uncached seller response. The moderation queue returns only request ID, seller ID, handle and state to existing admins.

The database serializes attempts per tenant and seller, then per folded name. It allows three admitted requests and ten total eligible attempts per rolling day, one pending at a time. A conflict stores no attempted name. Approval rechecks public inventory, policy and prior state. The trigger retires the old name in the same transaction. The tenant-scoped unique index arbitrates simultaneous claims. Short links under /market/s/ resolve exact active or retired names with an uncached 307 to /market/seller/{id}. Deleted, missing and blocked targets return 404. No user-supplied redirect target is accepted.

Run scripts/market-handles-isolated.cjs with @electric-sql/pglite 0.2.17 on NODE_PATH. It uses a disposable database and synthetic roles. Before activation verify actual service access, tenant isolation, owner cache isolation, staff review, cross-account denial and simultaneous claims in isolated hosted staging. A missing grant is a stop condition. No automatic grants.

After approved rollout only, GUILD_MARKET_HANDLES=1 permits requests. Freeze submissions and approvals by switching to readonly and redeploying. Only authorized exact-name lookups and takedowns of published links remain available to moderators. Existing labels and redirects stay live. Unset for emergency shutdown, which restores generated names and disables only the new short links. Preserve the table and reserved names in both cases. Never drop or repurpose the history during rollback.

### Review of bcf6dc32

- Community activity stays on the preexisting generated alias path. Do not attach a shareable handle to family activity payloads. This release leaves existing activity data unchanged.
- Public handle reads, editor history, review and redirects require an unarchived owner. A normal archive hides the name. Anonymization in the existing deletion flow detaches every reference to that seller across the account, cancels pending requests and keeps prior names reserved. The hook relies on the deletion flow's exact placeholder format. Physical deletion uses the public user foreign key. Exercise both using disposable fixtures with the real hosted role privileges before migration.
- Reviewer identity comes from authenticated admin context and a separate, initially empty server allowlist. The transaction checks current reviewer role and archival status again. No role grants. Confirm direct client restrictions on role editing in hosted staging. Roll back using the switch, never by removing a user account or dropping history.
- Remaining release gates include independent re-review, hosted two-connection races under READ COMMITTED, real PostgREST joins, anonymous and owner cache tests, physical device redirects including universal links, approval for migration and activation. Do not use any earlier SQL snippet. Use the final reviewed migration only.

Re-review of 619e1a1c flagged opposite lock order between archival and moderation. Handle writes now use NOWAIT on the account, listing and size locks. Contention returns a retryable 409 without replaying a stale approval. The parent listing lock also conflicts with a new child size foreign key check when no sizes exist yet. Before rollout use two independent connections to verify both orderings of approval against anonymization, first size insertion, stock exhaustion and cancellation, then competing same-name and same-owner submissions. Confirm deletion succeeds and no name can change ownership. The local single-session database cannot establish these concurrent outcomes.

### Storefront release gates

PR #51 runs the exact migration in an isolated GitHub Actions network with temporary Supabase PostgreSQL and PostgREST containers. Only synthetic identities are involved. Check the printed revision and migration digest. The role test checks image defaults, a missing grant and a restricted table ACL in a rolled-back transaction. Neither the test nor the app grants production privileges. Default grants on the target may differ. Verify the actual migration owner's defaults, service access to the new table and existing lock permissions before rollout. The anonymization hook runs independently of the app flag.

The repository build invokes Next.js only. The PR job is restricted to #51. A manual migration script exists. These facts cannot exclude external Supabase GitHub deployments or project-specific Vercel overrides. Hold merge until external deployment controls are verified. No production SQL or feature activation during this review.

Routing is independent in [#52](https://github.com/thehickeyclan/levelup/pull/52). See its docs/MOBILE_APP.md for the physical iPhone gate. Build 73 lacks the fix. Do not enable broad association paths for older apps.

### Signed-in cache test and audited rollout boundary (December 29)

The #51-only hosted harness also runs `lib/market/storefront-cache-isolation.test.ts`. It uses the real seller GET handler, tenant resolution, optional authentication resolver, public alias and owner editor logic with synthetic request contexts and stubbed I/O. Two distinct owners and a guest request each identical URL sequentially and concurrently, using cookie and bearer contexts. The shared URL-only cache model must receive `private, no-store` on every response, store nothing, and never expose private pending names, pin slots or collection valuation to other viewers. A negative control strips cache headers and proves the test catches an owner response served to a guest. No network or real accounts are used in this test. It is not an end-to-end test of Supabase authentication or Vercel's deployed edge cache. Anonymous hosted preview checks returned 200, `private, no-store`, cache MISS and age zero twice. No verified disposable database behind that preview is available, so do not exercise signed-in preview with customer accounts or change deployment settings to run this check.

The production catalog-only verification at `e12b2795` showed new public tables created by postgres or supabase_admin inherit the needed service-role privileges; existing users, market_listings and market_listing_sizes have RLS and service-role SELECT/UPDATE. The migration explicitly revokes client access to the handle table. The handle table does not yet exist in production. No production SQL changes or grants are part of this check.

Before activation, Matt must designate primary and backup reviewers from existing active Guild admins, explicitly approve the narrow server allowlist and confirm coverage of pending requests, impersonation, offensive names and exact-name emergency takedowns (including while frozen). Reviewers may not approve their own request. Do not assign people or grant roles in this release. Use the existing admin gate plus tenant, current active-role and allowlist checks; retain reviewer decisions and reserved names. Escalate suspected impersonation or unauthorized access to Matt, freeze approvals if reviewers are unavailable, and do not collect new family data.

Proposed sequence: keep the switch unset and #51 unmerged; obtain separate approval for the exact migration and confirm no automatic deployment migration hook. After approved manual application, verify catalog permissions, RLS, trigger installation and unchanged generated aliases with the switch still off. Review the activation gate separately: complete moderation coverage and require approval before setting `GUILD_MARKET_HANDLES=1`. Requests remain moderated before publication; monitor failures, conflicts and review backlog. To freeze, use `readonly` following approval, preserving approved labels and redirects while allowing scoped takedowns. For emergency full rollback unset the switch, restoring generated aliases and stable ID URLs; keep history/constraints and never drop or recycle reserved handles. No billing or inventory changes. Native distribution separately requires the signed-device gate.
