# Guild Market · release ledger

As of December 28, 2026. [Product](PRODUCT.md) · [Engineering](ENGINEERING.md) · [Roadmap](ROADMAP.md) · [Metrics](METRICS.md) · [Decisions](DECISIONS.md)

## December 28 · Listing and offer presentation

Web deployed via [#27](https://github.com/thehickeyclan/levelup/pull/27) at [a2281d24](https://github.com/thehickeyclan/levelup/commit/a2281d2468e9da411e00bac00d85f33663dd6b49). [Vercel success](https://vercel.com/matthickey-gyaanais-projects/levelup/A9j4umWMQB4T636qBJnRVP1puc1c). A public listing served the protection and unified form bundles. All nine help sections returned HTTP 200 on the same help page. Local fixture showed zero horizontal overflow at 320, 375, 390, 430, 1000 and 1440 pixels. Protection, cash and trade controls opened. Passed 362 tests, both type checks, Next production build and iOS JS export. Photography, price, unified offer sheet, private seller link, protection FAQ and fee previews. New offers expire after 24 hours. Prior deadlines stand. Followers no longer get a pending-offer alert. No changes to checkout, reservations or payout rules in this release. The negotiation migration, seller controls and trade receipts are a separate release. An iOS export does not update installed apps.

## Negotiations and trade receipts · held

[#28](https://github.com/thehickeyclan/levelup/pull/28) · December 28. Matt reported zero duplicate pending groups in the production preflight. This clears the duplicate check at that instant only. The [web preview](https://levelup-2wwb6s10q-matthickey-gyaanais-projects.vercel.app/market) built at 77102565. The read-only [preflight](../../supabase/scripts/check-market-negotiations.sql) passed local PostgreSQL fixtures for clean and duplicate data, outstanding reservations, unpaid orders, open trades and installed objects. Remaining production checks are pending. No migration or customer transaction followed from this result.

Separate development branch feat/guild-simple-offers includes the #24 exchange changes. Do not merge #24 independently. 392 Vitest tests, TypeScript for both clients, Next production build and iOS export passed. Local tests used synthetic actors and no live payment or outbound customer communications. PostgreSQL fixtures exercised migration, owner size replacement, stale settings, lock contention, duplicate rejection, counter turn, payout arithmetic, both trade types and receipt prerequisites. Local signed-in Next messaging round trip passed with a web buyer, bearer seller and excluded bystander. No hosted end-to-end purchase, physical iPhone or real carrier test. Simulator service unavailable.

Production remains gated by coordinated owner SQL, effective privilege checks, approved shipping handoff, settlement policy and Stripe test-mode verification. No live migration performed. Verify new clients before distributing iOS. Older builds can still state the previous 48-hour deadline.

**December 28 release sequence.** Messaging merged first, followed by a separate collector build. Keep the exchange changes in #24 on hold. Trade address handling and cash payout policy are unresolved.

## Earlier production baseline

[Main at 78f9bd06](https://github.com/thehickeyclan/levelup/commit/78f9bd061e05a2bc8bd8d40502a6f4ebfb8ba8f2) had a successful Vercel deployment. [Public Market](https://www.wrestlingguild.com/market). This records the deployed web baseline. It does not establish the installed App Store build.

| Merged work | Scope |
| --- | --- |
| [#6](https://github.com/thehickeyclan/levelup/pull/6) through [#9](https://github.com/thehickeyclan/levelup/pull/9) | Transaction fixes, offer status, brand filter and postage |
| [#10](https://github.com/thehickeyclan/levelup/pull/10) | Payment sandbox. No evidence of a live inspection or automated release system. |
| [#12](https://github.com/thehickeyclan/levelup/pull/12) and [#13](https://github.com/thehickeyclan/levelup/pull/13) | Shipping options and guided posting |
| [#16](https://github.com/thehickeyclan/levelup/pull/16) through [#20](https://github.com/thehickeyclan/levelup/pull/20) | Market-first homepage, header, curated photos and mobile storefront code |
| [#21](https://github.com/thehickeyclan/levelup/pull/21) and [#22](https://github.com/thehickeyclan/levelup/pull/22) | Opening inbox messages, clearer listing notes, colors and Market inbox entry |

[Documentation release #25](https://github.com/thehickeyclan/levelup/pull/25) deployed successfully at e6783760. Public Market returned HTTP 200. Customer application code remained at #22.

## Pending web and native changes

| Work | Evidence | Hold |
| --- | --- | --- |
| [#23](https://github.com/thehickeyclan/levelup/pull/23) · [DM preview](https://levelup-git-feat-guild-listing-dm-matthickey-gyaanais-projects.vercel.app/market) | Original head 339770e1 passed 345 tests. Independent re-review found an admin read gap, missing preference handling, inaccessible public replies and empty draft crowding. | Merged at a3f0ccf0 after isolated HTTP testing. See below for scope. |
| [#24](https://github.com/thehickeyclan/levelup/pull/24) · [Market preview](https://levelup-git-feat-guild-coll-04eaa0-matthickey-gyaanais-projects.vercel.app/market) | Original head 4b878dd5 passed 358 tests, both type checks, web build, iOS bundle export, security and traffic reads and Vercel preview. Tested sample components at 320, 375 and 390 px. | 8dcc3948 includes the #23 fixes. 370 tests, both type checks, build, iOS export and preview search passed. Hold transaction activation pending address exchange, payout policy and two-account payment validation. |

## Verification log

- **Database.** Matt reported running the collector migration. Supabase showed success, both trade triggers and both earlier DM insert policies. Bounded app reads succeeded for the stock view, collector table and new trade columns. Anonymous reads of the two new objects returned permission denied. No production SQL was run by engineering.
- **Search.** The reported “Full search unavailable” warning did not recur on the #24 web preview after migration. All pairs loaded 60 plus one more. ASICS returned listings and ASICS size 11 returned two. This is consistent with the 61 eligible records in the database. The original request failure was not captured. A missing view before migration is plausible, not established.
- **Local transactions.** Isolated PostgreSQL verified rollback on a mismatched reservation, two receipts, both hold directions, refund, cancellation, expiry, old webhook retry and stock size filtering. This is not a live payment or installed-device test.
- **Privacy.** The original DM migration protected inserts. A legacy general admin SELECT exception remained. The supplemental policies passed an isolated participant, unrelated admin and report-scoped server test. No private customer messages were opened.

## Handoff rules

Built means the code exists. Tested identifies the actual checks run. Pushed means the remote head was verified. Previewed means a named test deployment was exercised. Deployed requires production deployment evidence and a live smoke check. Native distribution additionally requires a build/version, distribution record and physical-device verification. A green preview or successful export alone never establishes production delivery.

For every release append the date, owner, PR, exact commit, verification environment, outstanding risks, rollback plan and next action. Keep old evidence tied to the tested SHA. Recheck dependent branches after changes to the base.

### #23 follow-up · December 28

[5365bc8c](https://github.com/thehickeyclan/levelup/commit/5365bc8ce48dcd53fdc413d36476d3404ebb3342) includes public listing replies, draft filtering before the inbox limit, push suppression when preferences are missing and a supplemental participant-only read policy. Local results were 349 tests, web and iPhone type checks, Next.js build and independent security and notification reviews passed. The isolated database test allowed both participants and denied an unrelated admin. Report review remained available through the server. The production policy verification below supersedes the original database hold.

### December 28 · #23 database verification and route checks

Engineering verified the Guild production dashboard showed a successful result and both listing_dm_participant_threads and listing_dm_participant_messages for SELECT by anon and authenticated. The two server-only INSERT policies remain present. No engineering production SQL or customer sends.

The [#23 preview](https://github.com/thehickeyclan/levelup/commit/c7aa255eacb935aa88b015d9db37f1b132355a9f) passed Vercel. On that app code, the expanded local suite passed 350 tests. The new route test uses simulated identities and mocked database and notification clients. It covers opening from a listing, replying from a public question, both send directions, shoe context, unread count, bystander and unrelated admin denial, blocking and private notification content. The isolated PostgreSQL policy test also passed. Neither check used real customer accounts.

The local exchange below supersedes the isolated test hold. Preserve the restrictive policies and existing messages if application rollback is necessary. Verify the web deployment and native distribution separately.

### December 28 · messaging and collector release

- Engineering merged [#23](https://github.com/thehickeyclan/levelup/pull/23) at [a3f0ccf0](https://github.com/thehickeyclan/levelup/commit/a3f0ccf0a700ba100927a9dec6361fe6a9995fc3). Testing at 175c6e82 used the real Next.js routes, Supabase clients, three local test sign-ins, local auth and REST adapters and isolated PostgreSQL. A web cookie buyer and bearer seller exchanged replies on the right pair. An unrelated admin got 403. Notification content was generic. No external send or hosted customer test.
- The collector release separates search, scanner, Vault, Wanted, matching, sharing, seller and listing improvements, message actions and activity reporting from [#24](https://github.com/thehickeyclan/levelup/pull/24). The exchange branch retains both shipment legs, receipt confirmation, linked order updates, dispute handling and payout guards. Payment, order, trade, shipping and webhook routes stay at the production baseline.
- 362 tests, both type checks, web build, isolated iOS bundle export and independent security and traffic reviews passed. Native distribution and physical-device testing are outstanding. The database already has the collector migration. Do not run it again.
- Check Vercel and public search after merge. Roll back the collector application independently to a3f0ccf0 if needed. Preserve collector data, privacy policies and all transaction records. Never mark a hosted or App Store release based solely on local checks.
