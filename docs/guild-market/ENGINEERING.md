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

### Native entry candidate

Root entry waits for restored authentication; ordinary login uses the same role-aware destination. Explicit listing/size and coach booking/request intents take priority. No foreground reset, new authorization, association changes, or data migration. Market uses the existing discover endpoint's date-ordered branch and eligible product records; pull-to-refresh resets the discover page without changing listing data. Native splash color and real Guild mark come from existing assets; fade respects reduced motion and hides when fonts/navigation are ready. The existing coach/family Home, deep-link handler, cart, alerts and alert links remain intact.

### Owner Market cockpit (release candidate)
`/admin/market?view=overview&period=day` and the `/admin/market/overview` entry require the existing authenticated Guild admin role and exact server-only `GUILD_MARKET_OWNER_ID`. Missing configuration denies access. The dynamic server page reuses the existing admin client after authorization; no new endpoints or grants. Bounded queries use exact counts and explicit Guild scope; failed or truncated results are unavailable. ET calendar windows compare equal elapsed time (week starts Monday). Orders/offers are creation cohorts with current status, not historical status transitions. Live listing/follow snapshots are explicitly separate from period history. Recorded fee totals are not reconciled revenue or contribution. Geographic unique visitors and period listing traffic require a verified supported analytics integration; link to existing Vercel project instead. No analytics tracking, database change or payment changes.

Owner traffic follow-up: server-only adapter at `lib/market/owner-traffic.ts`, called after the existing exact owner/admin gate. Fixed project/team scope; existing secret-backed credential; GET only, no-store and bounded request timeout. No API route, migration, service-role grant, telemetry, or native change. Vercel Pro project already has analytics enabled; no plan upgrade required for the documented endpoints. No provider payload or secret is rendered. See METRICS for range/overflow behavior.

### Dec 30 — private listing presentation draft (not deployed)
- Based on main 40b254ec, isolated archive in Guild-Listing-Presentation-Draft. Existing photo-order helper is reused by grid, story and share metadata; wizard asks the existing shoe ID vision pass for all numbered query-photo cover assessments. Only matched complete high-confidence assessments are eligible, no additional AI request. Explicit in-session choice wins; missing/uncertain assessments leave order unchanged.
- Existing primary endpoint writes display order sequentially. Concurrent cross-device edits and interrupted writes are not transaction-safe; do not batch repair or activate automatic selection without a concurrency/rollback plan. No schema or production writes. Original upload files, storage paths and clean toggles remain intact.
- New seller notes are explicitly attested via API, represented by a versioned text marker in the existing description column for this no-schema draft. Legacy content is not split or auto rewritten. Public detail response omits legacy description; owner response is private/no-store. Existing legacy content remains intact. Owner review is draft-only until durable private archival and direct database/RLS/API exposure review are approved. Marker compatibility across older clients, all read surfaces and moderation need independent review before deployment.
- Exact-match manually verified, non-generated catalog short structured specs only; no unverified model facts or individual-pair claims. Conservative sensitive-text screening rejects rather than edits; not a complete moderation solution.

**Pre-merge gate:** this is a schema-free provenance-marker prototype, not a private archive. Existing authenticated active-listing row SELECT policy still allows access to the old description column; UI/API concealment is not database confidentiality. Do not claim old descriptions are private at the database layer. Verify all direct readers, old native client compatibility, and durable separately stored legacy provenance before release. Automatic cover uses the existing primary-image endpoint which is sequential, not atomic; a signed-in isolated concurrent-edit test and retry/rollback design are required before unattended production use. Never run a bulk repair. The sample local cover change is photo 4, then 1/2/3/5/6, rollback restores each original order and flags, not just the first image.
The exact ASICS Aggressor 4 model has a manufacturer-source fallback (ASICS US product page, checked Dec 30): lace-up wrestling shoe and listed 3.5 mm heel drop. No claim about individual pair wear, materials, sole construction or different editions. This avoids using synthetic catalog examples in the actual-product preview.
