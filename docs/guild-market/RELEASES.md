# Guild Market · release ledger

As of December 28, 2026. [Product](PRODUCT.md) · [Engineering](ENGINEERING.md) · [Roadmap](ROADMAP.md) · [Metrics](METRICS.md) · [Decisions](DECISIONS.md)

**Current verdict — hold the two application releases.** Existing production stays operational. The collector schema is present. Both participant-read policies are installed. Signed-in test account verification remains open. Trade address handling and cash payout policy are unresolved.

## Production baseline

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
| [#23](https://github.com/thehickeyclan/levelup/pull/23) · [DM preview](https://levelup-git-feat-guild-listing-dm-matthickey-gyaanais-projects.vercel.app/market) | Original head 339770e1 passed 345 tests. Independent re-review found an admin read gap, missing preference handling, inaccessible public replies and empty draft crowding. | Fixes included in c7aa255e. Test with signed-in accounts before enabling listing DMs. |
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

Engineering still needs a signed-in exchange with dedicated test accounts in an isolated environment. Preserve the restrictive policies and existing messages if application rollback is necessary. Verify the web deployment and native distribution separately.

### #24 follow-up · December 28

The combined branch includes the #23 app changes from c7aa255e and the added tests and documentation from 175c6e82. [#25](https://github.com/thehickeyclan/levelup/pull/25) merged only the six shared documents into main at e6783760. The customer application baseline remains #22.

- 371 tests in 63 files, web and native type checks, Next.js production build and iOS bundle export passed. No hardware test or App Store release.
- Synthetic route tests exercised outsider rejection, wrong-side confirmation, stale revision, unpaid trade, dispute freeze, both receipts, seller-only sale address access, Stripe amount and dispute mismatches, missing receipts and repeat payout recording. These are mocked dependencies. They do not establish real payment, carrier or two-account behavior.
- Search now preserves numeric model names, retries a transient read once and distinguishes failed inventory or listing fetches from zero results. Tests cover errors in both stages, search miss counting failure and model/size parsing. The 8dcc3948 preview returned 61 distinct eligible listings. Three numeric models matched the requested size.
- Still on hold for signed-in messaging checks, private two-way shipping, cash settlement and a full test-mode exchange. Keep founder supply separate from independent uptake.
