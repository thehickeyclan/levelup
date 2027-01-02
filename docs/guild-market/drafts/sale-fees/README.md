# Guild Market — sale pricing proposal (December 30, 2026)

**DRAFT ONLY — NOT APPROVED, NOT CUSTOMER TERMS, NOT ACTIVE.** Base main `40b254ec` (#53). No live routes, calculators, disclosures, configurations, SQL migrations, payout identity, existing listing/order or transaction changes. Keep listings unlimited and free. Do not present "first listing free" as though subsequent listings cost money.

## Recommendation and owner decisions

- Proposed: **Free to list. 5% Guild seller commission on the pair's cash price.** No commission on buyer-paid shipping or sales tax. Preserve existing buyer-paid shipping, seller-purchased postage and actual payout path.
- Proposed only, awaiting explicit confirmation: return the 5% commission as a one-time credit to the verified payout recipient for the first eligible completed standalone sale. No listing fee either before or after it. No credit on cash-and-trade or straight trades in this draft; confirm this exclusion.
- Recommend Guild absorb standard payment processing (and no mandatory seller payout surcharge). eBay's final value fee already includes payment processing. Passing processing through to sellers fails the proposed 25% promise in valid cases. Do not introduce a buyer surcharge to make a seller-only comparison appear cheaper.
- Confirm whether "first" means first eligible newly priced completed sale after activation for all recipients (draft assumption) or first-ever sale. First-ever requires authoritative verified-recipient history, not an inference from one auth account. Existing orders remain on their agreed terms, no credits or retroactive edits.
- Confirm post-completion refund policy: the consumed benefit is not restored automatically, even if payout is subsequently reversed. Before completion, cancellations/full or partial refunds/disputes do **not** consume it. Partial refunds/dispute resolution and any recovery need separately approved settlement rules. Leave payout/recovery unchanged until verified.
- First-sale credit requires provider-verified canonical payout identity and adjudicated successful, delivered/received, non-disputed, non-refunded sale completion. Existing role-based eligibility is not sufficient verification of a real-world payout identity; do not widen it or assume Stripe Connect is enabled. Unverified recipients cannot receive promotional credit.
- Confirm new flat rate and explicit new fee terms acceptance for new orders, including treatment of existing inventory and pending offers. No pricing/activation approvals implied by this draft.

## Verified eBay US benchmark

Sources checked December 30: [non-Store selling fees](https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees-managed-payments-sellers-without-ebay-store?id=4822), [Store selling fees](https://www.ebay.com/help/selling/fees-credits-invoices/store-selling-fees-managed-payments-sellers?id=4809), [Stripe standard US pricing](https://stripe.com/pricing?locale=en-US). The eBay category rows are Men's Shoes > Athletic Shoes and Women's Shoes > Athletic Shoes. Do not assume every wrestling shoe is listed in one of those categories, or claim all eBay categories/rates/countries.

| Eligible category | Fee-bearing total below $150 | Fee-bearing total $150+ |
|---|---:|---:|
| Non-Store / Starter Store | 13.6% + order fee | 8%, no order fee |
| Basic / Premium / Anchor / Enterprise Store | 12.7% + order fee | 7%, no order fee |

The percentages are on the fee-bearing total, not just the item price. Include sales tax, ordinary buyer-paid shipping, handling and other applicable amounts. The per-order fee is $0.30 up through $10 and $0.40 above $10 for the lower sneaker tier; no per-order fee on the high tier. $149.99 and $150.00 can therefore have sharply different fees. There are exceptions for fee-bearing postage: eBay Authenticity Guarantee sneaker free-label transactions have no final-value fee on shipping; certain other shipping arrangements use the cheapest applicable domestic option. Enter the actual fee-bearing shipping and tax from the comparable order, not Guild's shipping price by default. At a borderline exception where the comparator's tier is uncertain, test the stronger 7% case too. The draft models a single pair per order; combined eBay orders require allocating one order fee and calculating categories per item, not charging per-order fee per pair.

eBay non-Store has a monthly free insertion allowance, with normal insertion charges after allowance; starting-price $150+ athletic shoes have free insertion. Paid Store allowances and monthly costs differ. Include any actual unavoidable insertion fee and allocated Store subscription cost where applicable; use $0 for each in the conservative per-sale benchmark rather than inflating the competitor fee. Optional promotion/boosts, subscriptions not needed for the selected benchmark and optional upgrades are excluded. Compare like-for-like completed sales, no fee-credit/refund, international surcharge, extraordinary seller-performance fee or optional service. If additional mandatory charges apply to either platform, include all of them before publishing a comparison. Cents use nearest-cent half-up as an explicit modeling convention; exact eBay invoice rounding and multi-item allocation are not independently verified.

### Examples (USD, one pair, no insertion or Store cost)

| Item | Fee-bearing shipping | Tax | eBay no Store | eBay Basic+ | Guild proposed commission | Savings vs Basic+ |
|---:|---:|---:|---:|---:|---:|---:|
| $100.00 | $0 | $0 | $14.00 | $13.10 | $5.00 | 61.8% |
| $149.99 | $0 | $0 | $20.80 | $19.45 | $7.50 | 61.4% |
| $149.99 | $0.01 | $0 | $12.00 | $10.50 | $7.50 | 28.6% |
| $150.00 | $0 | $0 | $12.00 | $10.50 | $7.50 | 28.6% |
| $150.00 | $10.00 | $12.80 | $13.82 | $12.10 | $7.50 | 38.0% |
| $225.00 | $10.00 | $0 | $18.80 | $16.45 | $11.25 | 31.6% |
| $750.00 | $0 | $0 | $60.00 | $52.50 | $37.50 | 28.6% |

For the $150/$10/$12.80 example with an eBay free-label shipping exclusion, eBay fee basis $162.80: 7% = $11.40, so $7.50 is 34.2% less. Taxes are illustrative actual checkout inputs, not a tax-rate recommendation. The comparison uses cents and the condition `4 × Guild mandatory fee <= 3 × eBay mandatory fee`; never round a failing result up into a pass. Exhaustive sweep at each cent from $1 to $2,000, both eBay tiers, zero added costs: passes; explicit shipping/tax crossings, tiny sales and rounding boundaries tested. On an eligible fee-bearing total at least $150, commission-only 5% vs 7% has a 0.25 percentage-point margin against the 25%-off limit (5.25%); even rounding cannot erase that margin at the $150 minimum. For lower-tier totals the order fee and higher rate leave more room. No universal eBay claim outside these assumptions.

### Processing and economics — the important exception

Existing Guild cash checkout collects item plus shipping on the platform Stripe account and records seller payout as item minus Guild seller fee plus buyer shipping. It does not add a buyer processing line or deduct a separate processor line from the seller. Actual contracted Stripe fees, payout-provider charges and refund losses are not read in this draft. Stripe's published domestic-card standard estimate is 2.9% plus $0.30, applied to the charged amount; other cards/methods/Connect/payout/dispute costs may differ. eBay's quoted fees already cover payment processing.

| Item / charged amount | 5% Guild fee | Estimated card cost | Guild contribution before other costs | First-sale contribution if full credit | If passed to seller: mandatory seller fees |
|---|---:|---:|---:|---:|---:|
| $1 / $1 | $0.05 | $0.33 | -$0.28 | -$0.33 | $0.38 |
| $100 / $100 | $5.00 | $3.20 | $1.80 | -$3.20 | $8.20 |
| $150 / $150 | $7.50 | $4.65 | $2.85 | -$4.65 | $12.15 |
| $150 / $172.80 | $7.50 | $5.31 | $2.19 | -$5.31 | $12.81 |
| $225 / $235 | $11.25 | $7.12 | $4.13 | -$7.12 | $18.37 |

At $150 with no shipping/tax, $12.15 is **15.7% MORE** than eBay Basic+ ($10.50) and 1.25% more than non-Store ($12); the 25%-cheaper target fails both. Even if eBay's tax/shipping basis increases, do not assume it saves the comparison. First sale "free" means no Guild commission only; not free postage and not zero economic cost. If Guild absorbs estimated processing, break-even before other costs is about $14.29 item price, zero shipping/tax, ignoring cent rounding (about $28.10 with $10 shipping); customer service, refunds, fraud, payout and taxes can lower margin. Do not set a new minimum, fee, tax, or subsidy policy here. Current checkout does not add a separate sales-tax line; tax collection/remittance configuration must be reviewed before launch. No tax/payout policy changes made.

## Proposed web/iPhone payout preview — not public copy

Use one shared, versioned server calculation and same visual language before publish/edit and before seller accepts any offer. Exact cents for known inputs. Display buyer-paid shipping as reimbursement, not revenue from the pair. Separate actual postage paid by seller from the transfer amount. If the seller chooses free shipping, reimbursement is $0. If unpriced listing, show rate and calculate on entered offer amount when accepting.

Example $150 pair, $10 shipping, Guild absorbs processor costs:

| Seller preview | Amount |
|---|---:|
| Pair price | $150.00 |
| Guild seller commission (5%) | −$7.50 |
| Buyer-paid shipping | +$10.00 |
| **Base payout after verified completion** | **$152.50** |
| Proposed first completed sale credit, if eligible and earned | +$7.50 |
| **If credit earned** | **$160.00** |

Below: "You buy postage. Your payout includes buyer-paid shipping; actual label cost reduces your take-home amount. Payment and delivery must be verified and any disputes resolved." Before acceptance, show identical exact amounts for negotiated price and shipping, and require acceptance of the fee version and base transfer quote. Example buyer total $160 plus applicable tax (if any); taxes do not belong to seller. No new buyer charge or processing surcharge.

Concurrency matters: an unconditional zero-fee quote on multiple simultaneous orders could promise the benefit twice. The recommended base payout is guaranteed with respect to pricing for that order (not shipping costs, refunds, dispute or payment eligibility); the **exact optional credit** is separately disclosed before publish/accept but not guaranteed until completion. At final verified completion, the committed credit makes final fee/net exact. If Matt requires an unconditional exact final payout before acceptance, he must choose either a single reserved promotional order (which can block other sales or cease to mean the first completed sale) or remove the concurrent first-completion promotion. Do not advertise "first sale free" until this conflict is decided and implemented.

## Engineering findings and staged integration gates

Current source:
- `apps/mobile/lib/market-fees.ts` tiered 10%/8%/7%/6%, shared by web/iPhone. Its older 20%-cheaper generic eBay comment is not an accurate current category comparison. No edits to it or current terms.
- `lib/market/reservation.ts` persists item, shipping, commission, payout_recipient_id and seller payout on order creation. `lib/market/fees.ts` currently recomputes using live calculator and rejects mismatch; it would break historical payouts if the global rate is changed. `app/api/market/activity/route.ts`, guide, posting, offers, inspection/exchange settlement, checkout and admin payout paths need audit. All old orders must keep immutable original economics (including legacy shipping normalization); new orders need server-only versioned snapshots, not price-based inference of policy. Existing listings must not be rewritten; explicit fee terms and offer review before new orders. Legacy order and accepted-offer behavior must stay intact.
- `lib/market/seller.ts`: current adult role and youth fail-closed validation returns auth user ID, not canonical provider-verified identity. `app/api/admin/market/[orderId]/payout/route.ts` verifies Stripe payment/delivery/disputes and records payout reference via existing manual rails. No live onboarding or payment changes. Need a reliable provider-verified opaque payout recipient key, stable across linked/duplicate seller accounts, provider account re-link and same program, no emails, names, bank data or account PII in logs. Unknown identity fails credit closed. No new service-role usage or permissions without independent review and explicit authorization.
- `app/api/market/offers/[id]/respond/route.ts` cash-and-trade calls `reserveOrder` for boot once **and** creates a linked trade. `app/api/market/trade/[id]/fee/route.ts` separately charges each participant $4.99 plus current starter's 3% cash adjustment; `lib/market/offer-inbox.ts` previews deduction. Do not charge 5% on the full value of either shoe or charge cash commission twice. Draft example $100 boot: cash commission $5 exactly once, receiver trade fee $4.99, receiver transfer $95 before separately paid trade fee (net $90.01 before shipping); starter trade fee $7.99; total Guild commissions/trade fees $17.98. Straight trades unchanged. eBay cash-sale comparison is NOT a trade-fee claim. First-sale promotion excludes cash-and-trade pending confirmation.

### First-sale completion design (not a production migration)

- Draft test model deliberately separates `draft_sale_orders` and immutable credit ledger. A unique canonical recipient key and unique order ID prevent duplicate grants, even if several accounts resolve to one recipient. Key is program-wide, not seller/listing/tenant. Only trusted verified evidence, new order policy snapshot, fully paid amount, confirmed receipt, verified delivery and clean dispute/refund state qualify. A real implementation must verify current recipient and charge/order/tenant identity, recheck under transactional lock, reject mismatches and serialize final completion plus credit claim in one DB transaction; no client inserts/grants.
- Winner is the first **committed verified eligible completion**, not first listing, payment, accepted offer or webhook arrival. The same transaction locks the order, transitions once, then inserts one claim via unique index; credit value equals order's stored 5% commission. Retries read stable outcome; never issue a second payout. Refund after a claim retains the consumed marker and requires existing refund/dispute recovery review; no automatic regrant, no retroactive changes.
- Never conflate a credit ledger with settlement. Final payout must use base snapshot plus confirmed credit and any allowed postage reconciliation, with existing Stripe payment/dispute/receipt verification and idempotent external payout reference. Define payout-side transaction/outbox and retry recovery before automation, verify trade linkage on both order/trade rails; no production settlement change in this draft.
- Proposed rollout: review policy/identity and terms, independent security + financial/traffic reads as applicable; isolated multi-session PostgreSQL transaction/race/rollback tests, sandbox hosted payment and receipt/refund/disputes/payout tests for both web/iPhone; versioned fee source + legacy compatibility, gated UI and backend off by default; separate explicit approval for additive migration and for activation. Rollback only disables new quotes; already accepted orders and claims remain immutable, with version-aware settlement continuing. No blanket migration or data recalculation.

## Test evidence

`lib/market/drafts/sale-fees.test.ts` models cents, tiers, exceptions, payment scenarios, shared exact publish/accept preview view model and cash+trade. The preview is not wired to any page. `isolated-ledger.sql` and `verify-ledger.mjs` implement a disposable PostgreSQL-engine-only fixture, never under supabase/migrations. PGlite existing local test package: 32 concurrently submitted separate purchase completion calls, exactly one claim for one verified recipient; 16 same-order concurrent calls, one claim; transaction rollback, replay, pre/post-completion refunds, cancellation, missing verification/key, partial refund, dispute, delivery, legacy, malformed fee, linked trade, and other recipient cases pass. The engine uses a single local connection; real independent PostgreSQL session lock/deadlock/retry behavior is NOT verified (local Docker socket denied access). No payment calls, network, real customers, production reads/writes or grants. Provider verification, actual payment/settlement and device UI are not verified.
