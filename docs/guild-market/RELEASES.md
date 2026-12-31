# Guild Market · release ledger

As of December 29, 2026. [Product](PRODUCT.md) · [Engineering](ENGINEERING.md) · [Roadmap](ROADMAP.md) · [Metrics](METRICS.md) · [Decisions](DECISIONS.md)

## December 29 · Public coach pages

The coach page leads with scheduling, booking links, rosters and payments. Coach navigation points to coach signup. The current agreement and 85% coach share remain in effect. The Solo and Club preview has no enrollment or checkout. Direct booking links work during directory review. Verify the public signup path and current terms separately from subscription testing in draft #43.

## December 29 · Market shopping and seller controls

The web editor exposes the existing sale listing trade flag separately from cash offers. Search results and stories pass sizing through registration, listing and offer entry. A missing size requires a new selection. Native sign-in returns to the original pair without replaying an action. The Market inbox shortcut filters conversations for coaches too. No schema, access, payment or pricing changes.

[PR #42](https://github.com/thehickeyclan/levelup/pull/42) includes guest middleware coverage after preview found a missing offer size. Local verification passed 469 tests, web and iPhone type checks and Expo iOS export. With simulated data, web buyer and seller components passed offer size, checkout link, switch persistence and lock checks. Native component tests covered guest signup return, size overrides and four inbox roles. Hosted signed-in and device verification remain separate.

The 29 subscription tests use a fake provider. A separate local exercise verified webhook signature rejection, 25 concurrent deliveries producing one simulated subscription, Club plan consent and expired-lease recovery. No remote Stripe test credential was available. Live billing stays disconnected. App Store lookup still shows 1.0.3. Exporting 1.0.4 does not distribute the app.

## December 28 · Favorites and Training

[#32](https://github.com/thehickeyclan/levelup/pull/32) merged at 4c4cf9a2. [Production](https://vercel.com/matthickey-gyaanais-projects/levelup/DPaVdcdsFcttxBiCQ3iY9ptXeZs2) passed. Verified a signed-in saved shoe, loaded photo, sizing and offer status at 320, 375, 390 and 430 px. US App Store lookup returned 1.0.3 released November 13. New iPhone code is undistributed.

Training candidate adds public browsing and a user-initiated availability inquiry. Check the deployed directory and its session query before calling it live.

## December 28 · Listing and offer presentation

Release candidate from d5ef8394. Photography, price, unified offer sheet, private seller link, protection FAQ and fee previews. New offers expire after 24 hours. Prior deadlines stand. Followers no longer get a pending-offer alert. No changes to checkout, reservations or payout rules in this release. The negotiation migration, seller controls and trade receipts are a separate release. An iOS export does not update installed apps.

**December 28 release sequence.** Messaging merged first, followed by a separate collector build. Keep the exchange changes in #24 on hold. Trade address handling and cash payout policy are unresolved.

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

### December 28 · Market search focus

The web search field uses one rounded gold outline while typing. Keyboard focus moves separately to photo search and Clear. Browsers without CSS :has support retain the normal field indicator. No changes to search requests, inventory, native code or access. Local verification passed 362 tests, TypeScript, production build and independent CSS review.

### December 28 · Guest signup and training preview

Web and iPhone source changes include visible guest signup and a three-coach preview. Web keeps shopping first with Training underneath. The public web schedule uses counts and skips the roster request. Access policies and the existing mobile feed are unchanged at Matt’s direction. No migration or new sender. The guest navigation is a presentation change. Existing participant lookup access and the mobile feed’s inclusion of invite-only sessions remain for owner review. Verify the merge commit on Vercel before calling it live. iPhone requires a separate release and device test.

**Historical preview · The original hold was superseded by Matt’s request to publish the simplified signup now.** At d7b5d4af, guest homepage and signup navigation rendered at 320, 375, 390, 430, 1000 and 1440 pixels without horizontal overflow. The preview showed three of 32 coaches and a working empty state for open sessions. These are preview observations. No account, booking, photo upload or payment was submitted. The follow-up adds an optional athlete photo at initial setup and a retry path. It does not introduce private image storage.

December 28 · PR #30 release candidate replaces the signup role picker with a shared web and iPhone age screen. Local validation passed 380 tests, both type checks, the Next build and an iOS export. No SQL, pricing or payout changes. Native distribution is separate. Verify the production Vercel deployment after merge.

## December 28 · Live signup and next listing release

[PR 30](https://github.com/thehickeyclan/levelup/pull/30) merged at 42f16314. Production Vercel succeeded. Verified guest navigation, coach preview, Create Free Account and the age step on the public domain. Existing family roles and waiver rules remain. Native distribution is blocked by Expo project access.

Listing candidate replaces the homepage lineup, removes the size selector, hides public grades and trades' AI commentary, adds seller aliases and allows a description-only correction. Local checks passed 386 tests and both type checks. The iOS export is a bundle check only. Verify deployment separately. No database migration.

## December 28 · Saved favorites

[PR 31](https://github.com/thehickeyclan/levelup/pull/31) deployed at 728041c7. Verified four homepage photos and the two-photo description correction on production with price, shipping and offers preserved.

Favorites candidate adds the actual listing cover, shoe name, size and current price or status to each tappable row on web and iPhone. The existing signed-in response supplies the cover and gallery. If an image fails, try another photo of that pair only. No change to saved items, permissions or schema. All 389 tests passed. Native distribution is separate.

## December 28 · Training verified

[#33](https://github.com/thehickeyclan/levelup/pull/33) at 4f92cfd6 passed [production deployment](https://vercel.com/matthickey-gyaanais-projects/levelup/qzb9a2trHaNvASnaHtcMJeYRC5re). Production guest responses showed 32 active coaches, 24 with a gym and no public openings within 14 days. Preview testing covered home to directory, mobile widths, gym filter, empty results and login/signup return to the selected coach. The iOS export passed. Its session action opens web. No customer contact or transaction.

## December 28 · Coach signup verified

[#34](https://github.com/thehickeyclan/levelup/pull/34) merged at aaab0c46. [Production](https://vercel.com/matthickey-gyaanais-projects/levelup/9m8yEiq658skHG2U7bx43PuorQLw) returned 200 on the coach landing page, registration, terms and FAQ with the corrected direct access and fee wording. Preview tested via Home → Coaches → Create coach account across five widths. Simulated Stripe events and local tests passed. No live account or payment was created. First-paid-booking subscriptions are not live.

## December 28 · Booking and seller safeguards

- [#33](https://github.com/thehickeyclan/levelup/pull/33) and [#34](https://github.com/thehickeyclan/levelup/pull/34) deployed. Verified the guest directory and current coach terms. Billing is unchanged.
- [#35](https://github.com/thehickeyclan/levelup/pull/35) merged at f565cef7. Production coach profile displayed both actions, estimated rates and a request-specific login redirect. Preview signup kept the intended request. No purchase or App Store release.
- Seller guard candidate passed 416 tests, web and native type checks and Next build. Tested the fee and payout handlers with synthetic fixtures. Existing external checkout URLs and payments already in flight require separate reconciliation. No live financial actions were taken.

## Market seller controls and trade receipts

[#36](https://github.com/thehickeyclan/levelup/pull/36) deployed on web at 66fcf065. 420 tests and both type checks passed. Production Market returned 200. No live payment tests. Unsupported youth seller accounts and coaches without a valid adult birth date cannot start a new sale checkout, pay a trade fee or record a payout. Prior hosted links require review.

[#37](https://github.com/thehickeyclan/levelup/pull/37) deployed at bb3fa056. [Web production](https://vercel.com/matthickey-gyaanais-projects/levelup/HqC92eBTSEtXsii8fpbqEmrr1Sgx) passed and Market returned 200. 437 tests, both type checks, Next build and iOS export passed. This isolates receipt changes from #24 and #28. Both payment flows start shipping only. Require two independent confirmations or pause the trade for a dispute. Synthetic route tests cover retries, legacy holds, mismatched payments and reversals. Uses the existing collector triggers. No automatic release, new payment rail or new address visibility. Legacy trades without proof require manual support. Native distribution remains separate.

## Coach software sandbox

[#38](https://github.com/thehickeyclan/levelup/pull/38) merged at 1dd9a9f3. [Web production](https://vercel.com/matthickey-gyaanais-projects/levelup/8NKVy19J8WQqE7tgrXHdYQHaSDpu) passed and Market returned 200. 447 tests passed. Timeout recovery tested using synthetic bookings, an in-memory journal and simulated provider responses. No production registration, checkout, pricing, entitlements or subscription settings changed. Existing customer agreements stay intact.

## December 28 · Market search and navigation

[#39](https://github.com/thehickeyclan/levelup/pull/39) deployed at [fc49fee1](https://vercel.com/matthickey-gyaanais-projects/levelup/7ut3qdYkTm1U351sk72bQnfm561S). Search supports common EX-EO and Combat Speed variants, dual US sizes and stocked secondary sizes. Before release, a guest search for Combat Speed III 11M returned zero while Combat Speed 3 11M returned one. All three queries including 12.5W returned one matching pair in production. Preview tested through search and listing detail. No horizontal overflow at 320, 375, 390, 430 and 1024 px. 455 tests, both type checks, Next build and iOS export passed. Signed-in Market navigation adds My training. US App Store still shows 1.0.3 from November 13. No iPhone distribution.

## December 28 · Admin Market activity

Seven-day funnel candidate uses existing tenant-scoped records. See [definitions](METRICS.md). Synthetic server render checked all ten tenant filters, accepted offers, paid and confirmed order counts and both receipt filters. 458 tests, both type checks, independent review and Next build passed. Signed-in hosted dashboard and actual customer counts remain unverified.

## Market link previews

[#40](https://github.com/thehickeyclan/levelup/pull/40) merged at c2c2d653. The hosted preview redirected a signed-out admin request to Login.

The Market landing page previously returned the generic Guild logo to Facebook and X. Its replacement uses the existing approved Cronin, custom adidas and ASICS campaign photos, with no live prices or availability claims. The canonical URL stays [wrestlingguild.com/market](https://www.wrestlingguild.com/market). Check the raw HTML and [1200 × 630 JPEG](https://www.wrestlingguild.com/market/guild-market-share-v1.jpg) anonymously after deployment. Social networks may retain a cached preview. Leave individual listing cards and the default site image alone.

## December 29 · Compact listing controls

Web listing CSS only. Both gallery controls use the existing 44 px square touch target. The action row sticks below the Guild header. On portrait screens up to 375 px wide the rail reserves space for the controls and safe areas, with tighter spacing on short screens. Photos still use contain. Long names, disclosures and large text can extend the page.

Local QA passed 469 tests and the web type check. Isolated guest and member navigation fixtures for the Combat Speed 3 listing passed at 320 × 568, 375 × 667, 375 × 812, a 375 px safe-area case, 390, 430, 768, 1000 and 1440 px. At 320 × 568 the guest buttons ended at 535 px instead of 632 px. These are browser measurements, not physical device results. No server, checkout or native code change.

## December 29 — Trading visibility

Candidate verified locally with 481 tests, web and Expo type checks, isolated seller toggles and web and native buyer simulations through Make Offer → Trade. See [audit evidence](UX-AUDIT-2026-12-29.md). The seller API keeps disjoint groups for older builds and now supplies the trade flag. Web Trading and both owner filters can include sales. No migration or writes. A separate signed iPhone release is required.

Trading visibility shipped to web in [#46](https://github.com/thehickeyclan/levelup/pull/46), merge 7b54f4ba. Vercel green. Logged-out Trading and For sale both contained the two eligible shoes. Legacy filter, main Trade floor and public flags agreed. No iPhone distribution.

## December 29 — Guest navigation candidate

See the [mobile audit](UX-AUDIT-2026-12-29.md). Keep guest actions below both header rows, show all Market categories, label partial counts, increase storefront touch targets, fix the footer and align the request link with coach profiles. Group case variants in the location picker without changing venue records or session paths. Remove ambiguous rate wording from the checklist. No pricing or billing changes.

## December 29 — Browse and profiles

[#48](https://github.com/thehickeyclan/levelup/pull/48) merged at 02b74d51. Vercel production green. Preview at 375px restored the Buy Now query and 810px scroll offset after a photo tap and browser Back. At 390px the separate Story control opened the correct pair. Of 13 Buy Now galleries, only Matbourne and Aggressor 4 needed verified alternate covers. Original order stays intact.

Next candidate aligns web Showcase with iPhone public collection pairs and keeps collector profiles accessible. Coach rate and availability precede QR sharing. Show completed sessions instead of milestone counts and ratings only with reviews. See the audit for photo permissions. Web and native type checks, 485 tests, mocked buyer/seller journeys and iOS export passed. Signed build and device review are separate.

[#49](https://github.com/thehickeyclan/levelup/pull/49) merged at 910bd47c. Production Vercel succeeded. Public HTML showed 73 Showcase pairs, the collector link, nine placeholder marks and 11 completed sessions on the sampled coach profile. Rates and availability appeared before QR. [iOS build 73](https://expo.dev/accounts/wrestling-guild/projects/guild-wrestling/builds/cca567e8-de78-4f70-98f5-fe014bc72143) started with existing credentials. Distribution and device checks remain separate.

## December 29 — Public search candidate

Before this change, robots and sitemap returned 404 and the sampled listing HTML had no product heading. Verify the public XML, filtered canonical, public links and images, priced pair, offer-only pair, unavailable pair and responsive layouts on preview and again on production. No private activity or payment actions needed.

## December 29 · Native Market-first opening — draft source candidate

- Separate `feat/guild-native-market-home`, based on main at `bd758660`; no changes to #51, SQL, Apple association, billing or production data.
- Local: 79 Vitest files / 503 tests (11 new), native and web TypeScript clean, unsigned iOS Expo export successful. Isolated React renderer exercised actual Index and Market components for guest/family/coach, recent synthetic fixture order, Vault and Training/Home actions, search and filters; zero network calls. This is component evidence, not installed-device behavior.
- CoreSimulatorService connection invalid in this environment; no simulator screenshot or physical-device claim. Distribution, warm navigation on device, reduced motion, VoiceOver and push/deep-link regressions still require device QA. Do not submit or activate from this candidate.

### PR #53 follow-up gate (December 29)

- Signup and ordinary login use the same role-aware destination; explicit listing/size and coach request/book intents win. Existing signup endpoints auto-confirm email; if account creation succeeds but sign-in fails, return to Login with the original intent rather than repeat account creation. No verification policy changed.
- Account-scoped preview preferences; stale account lookup/restore results cannot replace a newer role or session. Optional storage, role, and notification errors no longer strand startup. Unowned legacy preview flags are intentionally not restored. Admin's existing selected-coach preference restores only under admin role.
- Latest browse uses the existing tenant-filtered active, unlocked, in-stock and transaction-eligible endpoint; fresh drops do not fall back to the broader listing feed. Logged-out production smoke before merge: homepage, Market, Coaches and latest endpoint all HTTP 200; first 60 public results sorted by timestamp, more available.
- Local 80 Vitest files / 510 tests, both typechecks, unsigned iOS export, and isolated actual signup/login/AuthProvider/root font failure/TabsLayout/Market component fixture checks passed. Device navigation and accessibility still require real iPhone QA; no signing or public submission.

### Owner cockpit — candidate
Scope: owner-only Market reporting UI and bounded aggregate reader, route authorization and tests. No pricing, payments, inventory edits, alias changes, coaching, or native changes. Production verification pending hosting checks; owner configuration must be present. Prior-period traffic and reconciled revenue unavailable, not zero.

### Mobile web Home and Market appearance — release candidate (December 30)
- Web-only source from the independently reviewed mobile appearance candidate. Warm light by default on Home and Market, browser-local dark option, contextual navigation, real components for listing, offer, Vault, checkout and account flows. Training/admin theme remains unchanged.
- Actual isolated browser fixture used synthetic accounts/orders and authorized shoe photos; no writes. Checkout reflows at 200% text at 320/375/390/430 CSS px; 320px sign-in corrected, Showcase selector verified through URL. Hosted SSR/build and production checks pending. Native source remains in its separate draft, not included.
- No attribution, migrations, billing or payment logic in this release.

### Dec 31 — item-only listing creation (isolated candidate)

New web/iPhone listing price is item-only. No seller postage fields, $10 default, $8 API fallback, validation or unsupported suggested-price CTA. Guild draft insert ignores older clients' shipping parameter; seller-initiated first publish clears the draft-only compatibility column to 0, which is **not a shipping quote**. Published values/old offer and order terms unchanged. New Buy Now reservations and binding acceptance of new cash-bearing proposals fail closed until the transaction-specific quote and payment flow is independently certified. Cash and cash-plus-trade negotiations remain available as private nonbinding records and counter messages; original offer terms are not modified. Existing counter history and timestamps remain intact. New proposals are stored in the previously nonpayable countered state with a server marker; no payment, reservation or order may be created from that state. Existing accepted/order paths and pure trades stay available; new private messages remain available. UI explains shipping and unavailable checkout without inventing rates or implying free delivery. No SQL, live payment, customer testing/sends, or pricing activation. Synthetic Marsteller fixture: Adidas Combat Speed 4, blue/black/solar green, US 11.5, new without box, item $400; tested draft/publish in process using a synthetic database adapter, no real listing created.

**Release gate:** Not deployed. Synthetic route and message fixtures verify quote-required submissions, counter note/history, repeat requests, role denial and old-state distinction. Concurrent multi-session proof and hosted checks still required; native changes are source only.

### Dec 31 — public listing shipping disclosure (candidate)
Public listing server HTML, metadata and brand/model guide summaries no longer read historical listing postage; use item price and separate shipping notice. Schema retains item-price-only Offer data, no invented shipping rate. Existing order/offer records, checkout, pricing, and private inventory unchanged. Generated share art uses the item price only; no fixed shipping amount.

### Dec 31 — new cash-only sales, 7% all-in (candidate)
- Free unlimited listings; $25 minimum on new fixed-price listing publication/price changes and new cash-only proposals. Existing unchanged below-minimum active listings and pre-cutover proposals are grandfathered. Trades and cash-and-trade retain the original rates and fees. Platform fee on item price only, card processing included; shipping and applicable tax separate and not commissionable. No first-sale subsidy.
- New Guild cash-only offers remain nonbinding `countered` (same #74 reservation/payment gate), with a distinct server-written terminal fee-policy marker. The immutable item amount and rate version are the fee snapshot; cent rounding is deterministic (7% half-up), e.g. $400 -> $28 fee, $372 before postage. No migration; V1 notes, retries, history, old counters and accepted/order rows untouched. Counter proposals inherit the original version and persist only private price/note under the same exact offer thread. All existing payable orders continue to use the frozen stored fee/payout and legacy settlement calculator. Before future V2 payment activation the quote/order adapter must persist the fee version, exact fee and payout from the immutable offer terms, never recalculate from a listing.
- Web/native new/edit wizard and offer projections, help, Vault and seller-only order economics aligned; currently installed iPhone build is unchanged. New item transactions still cannot become payable; no live Stripe/Tax or payout change, no schema, record mutation, customer send, or actual payment test. Shipping quote/tax/payment and #54 direct-charge economics are separate gates. New proposal terms are not a claim of actual processor cost or contribution margin.
