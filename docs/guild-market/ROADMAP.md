# Guild Market · 30-day roadmap

December 28, 2026 through January 26, 2027, inclusive. [Product](PRODUCT.md) · [Releases](RELEASES.md) · [Decisions](DECISIONS.md)

**Release objective.** Prove one private inquiry and one complete exchange between two independent accounts, then measure how often a saved shoe brings a collector back. Review launch activity against [the baseline](METRICS.md) every week. Dates are planning windows, not commitments to activate.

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

## December 28 priority update

1. **Live web** — #27 simplifies listings and offers. Check completion time and cancellations on mobile with test accounts. The ten-second cash offer target is unmeasured.
2. **P0 before the next merge** — Validate the pending migration in isolation and review effective privileges. Resolve reciprocal shipping without chat or premature address exposure. Decide cash trade payout timing before activating the two-receipt payout check.
3. **P0 release tests** — Use separate hosted buyer and seller test accounts, Stripe test mode and an unrelated account. Race Buy Now against acceptance. Exercise expired checkout, partial payment, retries, cancellation, refunds, tracking, both receipts and a dispute. Confirm production cron and webhook delivery separately.
4. **iPhone** — Validate on hardware and TestFlight. Confirm keyboard, back navigation, sign-in return, VoiceOver and private thread links. Exporting JavaScript does not publish an app.
5. **Next** — Evaluate private media storage and revocation for previously published photos. Do not advertise archive as revoking prior URLs.

## Release gates

1. Check the exact candidate against its actual base. Run Vitest, both type checks, database tests, web build, iOS export and required PR checks. Independent security and traffic reviews follow the final affected diff.
2. Validate the production-compatible schema without changing production. Have Matt apply any additional migration. Keep evidence of denied access as well as successful reads.
3. Exercise real app routes with isolated test accounts and test-mode payments. Confirm address delivery, error recovery, support resolution and payouts. Never use customer accounts for testing.
4. Merge in dependency order. Verify main, Vercel production and the public route. Track installed iOS build and device validation separately. Preserve disputes and receipts across rollback.
