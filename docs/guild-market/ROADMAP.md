# Guild Market · 30-day roadmap

December 28, 2026 through January 26, 2027, inclusive. [Product](PRODUCT.md) · [Releases](RELEASES.md) · [Decisions](DECISIONS.md)

**Release objective.** Prove one private inquiry and one complete exchange between two independent accounts, then measure how often a saved shoe brings a collector back. Review launch activity against [the baseline](METRICS.md) every week. Dates are planning windows, not commitments to activate.

December 29 update. The seller trade switch, size handoff, native Market inbox and listing return are in the current release branch. Verify the four paths on a signed iPhone build when the linked Expo project grants build access. Keep subscription activation off pending Stripe test events, recovery, entitlement and existing customer terms checks.

| Window | Priority and owner | Work and current state | Done when |
| --- | --- | --- | --- |
| Dec 28–30 · days 1–3 | P0 Engineering | All three database changes observed. Synthetic buyer and seller route checks passed. Passed an isolated Next.js exchange using test sign-ins and local adapters. Verify hosted and physical iPhone behavior separately. The collector release excludes the #24 exchange routes. | Evidence includes both policies, trigger names, public search by model/size and second page, denied private reads, buyer/seller exchange and bystander denial. |
| Dec 28–Jan 3 · days 1–7 | P0 Engineering + Matt | Close the gap in shipping addresses on swaps. Approve one path for each package and a cash-trade release policy. | Two test accounts can obtain correct shipping instructions without chat addresses. A dispute or refund stops the linked order. No cash release occurs before the approved conditions. |
| Dec 31–Jan 3 · days 4–7 | P0 Engineering | Validate both clients, signed-in roles and a Stripe test checkout, including failed and replayed webhooks. Ship #23 before dependent work. Split discovery from transaction changes if payment decisions remain open. | No mixed threads, lost reservations, duplicate transfers or misleading delivery states. Confirm production SHA and smoke test. Verify iPhone separately. |
| Jan 4–10 · days 8–14 | P1 Engineering + Product | Make the Vault coherent. Bring private and public pairs into one clearly labeled management flow. Support duplicates and an explicit publish step. | A user can save, edit, showcase or list without retyping details or accidentally publishing. Test device account switching. |
| Jan 4–10 | P1 Engineering | Improve scanner accuracy, search recovery and multi-size selection. Build a reference set from authorized founder pairs. | Corrected brand/model and chosen size survive the next screen. Model numbers stay intact. A failed search never looks like zero inventory. |
| Jan 11–17 · days 15–21 | P1 Engineering | Expand matching beyond recent results. Add a useful no-result action and a list of new matches since last visit. | Matching respects size, budget, availability, seller identity and mutual opt-in. No private pair leaks. Measure repeat visits without automatic sends. |
| Jan 11–17 | P1 Product + Engineering | Test shareable Wanted images, pinned storefronts and social handoff on a physical iPhone. | Shares exclude private fields, open the right public destination, and survive cancellation. Report failures by platform. |
| Jan 18–26 · days 22–30 | P1 Product + Matt | Pilot with independent collectors. Use founder-owned examples for sale, trade, showcase and offers only as authorized. | Report independent supply, search success, first reply and two-sided completion separately from founder activity. Do not count staff tests as adoption. |
| Jan 18–26 | P2 Engineering + Product | Evaluate saved-search alerts, public Wanted requests, seller reputation and storefront expansion. | Decide with measured missed searches, matched pairs and returning collectors. Any audience or outbound change gets a separate review. |

## December 28 operating order

Photos in Favorites shipped on web. Next, verify public coach discovery, then reconcile coach activation and subscriptions with #14. Verify family consent and return paths against #15 before changes to booking. Follow with profile actions, transaction safeguards, inventory discovery, listing accuracy, personal navigation, homepage and funnel measurement. Validate native distribution separately for every release.

## Release gates

1. Check the exact candidate against its actual base. Run Vitest, both type checks, database tests, web build, iOS export and required PR checks. Independent security and traffic reviews follow the final affected diff.
2. Validate the production-compatible schema without changing production. Have Matt apply any additional migration. Keep evidence of denied access as well as successful reads.
3. Exercise real app routes with isolated test accounts and test-mode payments. Confirm address delivery, error recovery, support resolution and payouts. Never use customer accounts for testing.
4. Merge in dependency order. Verify main, Vercel production and the public route. Track installed iOS build and device validation separately. Preserve disputes and receipts across rollback.

### Follow-up · PR #30 · December 28

1. Support a minimum-data Market membership without a training role. Verify web and native authentication, youth transactions and existing account compatibility before activation.
2. Collect missing training data at booking, including selecting an existing athlete or adding one from the parent account. Verify optional photo, cancellation, failed upload and retry without duplicate athletes.
3. Confirm signer authority, approved waiver text, acceptance persistence, and web and native enforcement before payment, including credit and zero-cost bookings. Test failed writes and older mobile builds.
4. Require independent review and explicit approval for any access change. The owner released the navigation and signup hold separately. Existing roster lookup and native feed policies stay unchanged per Matt.

## December 28 · Immediate checks

- Verify the four live homepage links and two actions at phone and desktop widths. Confirm Training remains next.
- Check the founder's two-photo correction through the seller interface and verify public output and price afterward.
- Test installed iPhone signup and editing when Expo distribution access is restored. Decide on contact verification separately before changing any access or message policies.

## December 28 · After trade receipts and subscription retries

- Keep live billing off. Finish the durable claim store, verified provider testing, signed terms, cancellation and entitlement recovery and existing customer comparison before any activation.
- Verify both trade shipments in isolated accounts with a safe address flow. Keep legacy and disputed orders on manual review and reconcile preexisting payment links separately.
- Check model aliases, dual US sizing, secondary stock and the My training shortcut on web and iPhone. Follow the selected size into listing and checkout. Track the installed build separately from iOS export.

Market first. Keep training availability unchanged. Matt controls which pairs enter the market and at what prices. Track photo permissions in the December 29 audit. Validate the public sitemap and structured data, then measure the two search queries once Guild property access exists. Hold public iOS release for device QA. The subscription draft stays separate.

### Native Market-first entry

Source candidate: role-aware root/login, compact Market home, real fresh drops, obvious My Vault and Training, branded launch mark. Local regression, native/web typechecks and unsigned Expo export completed. Remaining gate: physical iPhone cold/warm launch, deep links, VoiceOver and reduced motion, narrow screen inspection, then authorized TestFlight candidate and device QA before public distribution. No build or distribution requested for this change.

### Draft only — proposed Market sale fees, December 30

[Fee proposal and test evidence](drafts/sale-fees/README.md): unlimited free listings; model 5% on item/cash sale only, proposed one-time completed-sale Guild commission credit awaiting explicit confirmation. Pricing, processing economics, canonical identity verification, independent-session concurrency, versioned historical payout, terms and activation gates remain open. Existing pricing, trade fees and payout rails unchanged.
