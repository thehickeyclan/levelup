# Guild Market · decision log

Updated December 28, 2026. [Product](PRODUCT.md) · [Roadmap](ROADMAP.md) · [Release evidence](RELEASES.md)

| Date | Status | Decision and rationale | Owner or follow-up |
| --- | --- | --- | --- |
| Dec 27 | Established | Guild Market launched for wrestling shoe buyers, sellers, traders and collectors. Keep coaching software and Market economics separate. | Matt and Product |
| Dec 28 | Agreed | Shop. Collect. Trade. Discover, Collect and Transact organize the backlog. Prioritize the Vault, visual recognition and matching to support repeat use between purchases. | Product |
| Dec 28 | Agreed | Use authorized founder examples for product tests. Exclude founder supply from independent adoption. Unknown ownership stays unclassified. No fake messages, reviews, sales or demand. | Product and Engineering |
| Dec 28 | Agreed | Black and antique gold, phone-first web and native iPhone. Give each action a clear audience and a visible result. Real shoe photos and seller-confirmed details take priority over generated copy. | Product |
| Dec 28 | Merged #23, database verified | Public answers belong on the listing. A private thread is tied to the pair and both parties. Existing report and block tools remain available. The follow-up suppresses push on a failed preferences read. | Engineering. Participant read policies observed in production. Keep report review on the server. |
| Dec 28 | Built in #24 | Store private pairs outside public listing rows. Keep Wanted budgets private. Share only on explicit action. Avoid private photos in the public image bucket. | Engineering. Determine duplicate-pair and private media requirements. |
| Dec 28 | Built in #24 | A scanner result is editable and can start four tasks. A screenshot is a reference, not proof that a seller owns or photographed a pair. | Engineering. Verify model and sizing accuracy on founder examples. |
| Dec 28 | Built in #24 | Two independent shipments require two independent receipts. Fee payment alone cannot establish completion. Disputes pause the linked records. | Engineering. No production transaction activation yet. |
| Dec 28 | Existing behavior | Keep item-only commission, seller-purchased postage and external payout recording. Full seller proceeds include shipping paid by the buyer. No automatic payment release or live prepaid label promise. | No rate or rail change authorized. |
| Dec 28 | Governance | Product owns outcomes and prioritization. Engineering owns implementation, testing, operations and release evidence. Track production, preview and iOS independently. | Both leads update the six shared files in relevant PRs. |

### December 28 · release sequencing

Ship messaging first, then the collector subset of #24. Leave the exchange changes in a draft until shipping destinations, settlement and dispute handling are resolved. The collector SQL file is included to track the already installed schema and triggers. Do not reapply it. The production transaction routes stay unchanged.

## Open decisions

1. **Trade shipping.** Engineering recommends private destination collection and label-only handoff to each sender, with a defined exception path. Product and Matt must approve address visibility, handling for minors, label cost and retention before implementation changes who sees personal data.
2. **Cash-trade payout.** The draft blocks manual payout recording until both receipts. Matt has questioned withholding payment. Decide whether to retain this rule, how long a silent recipient can delay settlement, what evidence staff require and how to review legacy deals. Keep current sale behavior until decided.
3. **Founder attribution.** Confirm the founder and staff-test account mapping through private deployment configuration. No account IDs in Git. Approve any public badge cohort separately.

A decision is effective when the owner accepts it. A code change or applied schema alone does not grant approval for an access, payment, pricing or activation change.

## December 28 · Condition belongs to the seller

Stale image analysis contradicted seller updates. Restrict analysis to seller assistance, keep public condition and descriptions factual, and never make a text correction conditional on adding photos to an already active deal. Keep the publication standard for newly enabled deals.

## December 28 · Coach access and revenue

The intended offer is $20 Solo or $49 Club monthly after the first paid booking with zero Guild commission and processor fees paid by the coach. Do not market this as available. The live session split, existing coach contract and software plan differ. Keep public copy accurate while direct charges and first-payment activation remain unverified. Consent to the existing coach agreement must be explicit. Preserve historical records and leave missing acceptance unset.

## December 29 — Seller identity

All canonical routes, ownership, orders, payouts and messages continue to use IDs. Preserve every default alias. Store only explicit custom requests. Keep names unique within a tenant, including common digit and letter substitutions and underscores. Published names stay reserved after retirement, takedown or account removal to prevent another seller from inheriting links. Only approved names or their retired links resolve. Private Vault entries do not qualify a seller.
