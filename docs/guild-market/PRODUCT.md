# Guild Market · Shop. Collect. Trade.

Launched December 27, 2026. Updated December 28, 2026. Guild Market is the digital home of wrestling shoe culture. A wrestler should have a reason to return even on a day with no purchase planned.

[Roadmap](ROADMAP.md) · [Engineering](ENGINEERING.md) · [Releases](RELEASES.md) · [Metrics](METRICS.md) · [Decisions](DECISIONS.md)

## Training discovery

Market stays first on Home. The Training preview links to all active coaches without an account. Search by coach, school or gym. The next public session and direct training request are separate actions. Sign-in belongs at booking or contact.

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

### December 28 · Guest navigation

Market leads the homepage and stays open to browse. Training shows three active coaches, a live directory count and open sessions. Full directory discovery starts with free signup. This is a browsing preview, not an access-policy change. Public profile links remain available. Coaches opens the business page. The intermediate preview starts with a role picker. Matt rejected that as the final signup experience. Keep the shopping or training destination through family registration and login. Existing parent invitation links remain specific to the invite.

### Follow-up · Market-first accounts

- Start with first name, last name, email and cell, plus secure authentication. No training role or athlete setup during Market signup. Support browsing, listing and permitted transactions, with youth safeguards intact. Do not default to a parent or give an unclassified seller adult payout privileges.
- On a first booking, ask who is training. A parent or guardian selects an existing linked athlete or supplies the athlete’s details. The parent’s account contact is separate. A wrestler supplies personal training details. Reuse known data and request only missing fields, including age, weight, experience, graduation year, athlete cell and club when applicable.
- A photo is optional during training setup. Keep the athlete image out of Market. Existing uploads use a public URL. Resolve photo visibility before describing it as private.
- Preserve the intended coach, session, athletes and cart across setup. Collect the applicable waiver from the correct signer before a booking or payment. A youth account cannot attest to being its own legal guardian. Keep Market signup independent of participation waivers.

### Approved signup for PR #30

Keep browsing public. Ask birth month and year before contact information, with day only for a boundary month. Below 13, direct the visitor to a guardian. General signup asks for first and last name, email, cell and password. Use existing youth and adult family roles internally. No new payout restrictions. Booking and waiver changes remain separate.

## December 28 · Featured pairs and seller facts

Show the four selected launch photos in campaign order with live listing links. Keep the two homepage actions, Shop shoes and List a pair. Sizes can be filtered inside Market. Keep Training immediately below the Market feature.

Buyers see the seller's chosen condition, photos and description. Photo scores, wear suggestions and missing views belong in the seller tools. Show a stable Market alias once. Let owners correct descriptions without changing other settings or supplying extra photos.

### Saved favorites

Show the listing cover beside the model, size and price or availability. The whole row opens that pair. Keep sold and traded favorites recognizable with a clear status. Never substitute a different shoe when a photo is unavailable.

### Native opening experience (December 29 — candidate, not distributed)

Market is the useful first screen for guests and signed-in wrestlers/families; coaches retain business Home. The family training Home remains a tab. Search and Buy Now/Trade/Offers lead into real recent listings; My Vault, Saved, Training, stories and account actions use existing routes. Respect explicit listing and booking links before any default. The opening mark is black/gold and only shown during actual startup, not a separate marketing screen.

### Listing presentation — private draft
Strongest actual photo first across cover consumers; seller controls always win. Seller notes (exact words) first, short verified About this shoe facts second. No public AI prose, invented provenance, or auto rewriting existing descriptions. Missing verified facts may be omitted. Legacy originals remain intact; separate notes require seller review.
