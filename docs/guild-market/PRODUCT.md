# Guild Market · Shop. Collect. Trade.

Launched December 27, 2026. Updated December 28, 2026. Guild Market is the digital home of wrestling shoe culture. A wrestler should have a reason to return even on a day with no purchase planned.

[Roadmap](ROADMAP.md) · [Engineering](ENGINEERING.md) · [Releases](RELEASES.md) · [Metrics](METRICS.md) · [Decisions](DECISIONS.md)

## December 28 shopping update

Live on web in [#27](https://github.com/thehickeyclan/levelup/pull/27). Show the photo, model, size, wear, color, item price and shipping first. Follow with availability, purchase and offer actions, private contact, a short protection sheet, seller, description, public questions and related pairs. [Help](https://www.wrestlingguild.com/market/help) covers fees and policies. Making an offer never requires a prior message. Newly submitted offers last 24 hours. Old offers keep the recorded deadline. The iOS source is updated. Installed builds may still display 48 hours.

### Negotiation candidate · awaiting release

Buy Now requires a price. Cash and trade preferences are independent. A visible pair with both off and no price is a showcase. When both are enabled, one sheet offers Cash, Trade or Trade + Cash. Only the initiator can add cash. One active negotiation per buyer and listing retains prior prices. A minimum applies to cash-only bids because the value of an offered pair is unknown. A counter changes the amount and keeps the same shoes. Trade-only listings cannot counter with cash.

The personal collector Vault stays private. Hiding a public listing removes it from discovery. Previously shared public photos may remain accessible. Adding a new pair from the trade flow publishes it even if the buyer abandons the offer. Never promise authentication, insurance, automatic refunds or escrow.

## What a customer should be able to do

| Pillar | Customer outcome | Acceptance criteria |
| --- | --- | --- |
| Discover | Find a pair from a photo, screenshot or search | Browse without signing in. Show available sizes, actual condition, price and allowed actions. Let the customer correct identification. Preserve the size on the way to an offer. |
| Collect | Keep a personal collection and get a useful match | Saving privately never publishes a pair. A separate action shares selected items. Private budgets stay private. Mutual trade suggestions require both collectors to opt in. |
| Transact | Buy, sell or trade with a clear next step | A buyer knows which shoe, who can see a message, what is owed, what ships each way and how to report a problem before confirming receipt. |

## Current customer experience

The initial December 28 application baseline was [#22](https://github.com/thehickeyclan/levelup/pull/22). The Market is public to browse. It has listing photos and stories, brand and size controls, guided posting, collection/showcase listings, seller pages, saved pairs, questions, offers, trades, order tracking and a shared inbox. An existing public showcase and a private inventory record have different audiences. The current order flow uses seller-purchased postage. Payment processor availability is a separate deployment setting.

| Work | Customer-visible change | State |
| --- | --- | --- |
| [#23](https://github.com/thehickeyclan/levelup/pull/23) | Choose a public question or private listing DM before typing. One buyer, one seller, one listing. Report or block in context. | Merged at a3f0ccf0. Database policies verified. Native distribution separate. |
| [#24](https://github.com/thehickeyclan/levelup/pull/24) | Scanner connects to Find, Wanted, Private Vault and Sell or Trade. Saved includes private records, matches and favorites. Share Wanted artwork and pin storefront pairs. | Separate collector release from #24. See Releases for current verification. |
| #24 transaction changes | Three photos for new deals, two shipment records, two confirmations, dispute pause and conditional manual payout recording | Hold for the shipping and payout decisions in [Decisions](DECISIONS.md). |

## Design commitments

- Design for a phone first. Keep primary actions easy to tap, show the actual shoe upright, and use black with antique gold. A status reads as a status. A button performs an action.
- Keep listing descriptions in the seller’s words. Photos and model suggestions cannot establish authenticity, condition, color, sole construction or ownership. Ask for both shoes, soles, size tag and any damage.
- Use the Vault as a home for owned pairs. Explain clearly whether a pair is private, on display, open to offers, available for trade or for sale. The draft private record stores brand, model and size only. It does not yet support private photos, multiple identical pairs or a seamless move into a public listing.
- Keep public Q&A and private messages distinct. Only the intended participants should receive a DM. Provide report and block controls. No promise of continuous human monitoring.
- A social share must be deliberate. The current preview exports up to five Wanted items. It does not create an addressable public Wanted board or publish to social platforms automatically.
- Keep coaching subscriptions, recruiting accounts and Market transactions separate. Never import family contact information into advertising systems.

## Ownership and change process

The CPO owns priorities, customer outcomes and product decisions. Engineering owns architecture, implementation, testing, operational risk and release evidence. Matt retains production SQL, access changes, pricing, activation and customer communications. Include changes to these six files in the same PR as relevant behavior changes. Cite the commit and environment. Move a row to deployed only after verification. Record remaining gaps even when a build passes. Never commit private customer data or secret values.
