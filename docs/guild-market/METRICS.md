# Guild Market · adoption and transactions

Launch date December 27, 2026. First baseline December 28 at 11:40 a.m. Eastern. [Decisions](DECISIONS.md) · [Roadmap](ROADMAP.md)

## Snapshot

Read-only Guild aggregates. Active supply is a point-in-time count. Activity covers rows created since midnight Eastern on December 27 through the snapshot, including any prelaunch activity earlier that day. No message bodies, customer names, account keys or search text belong here.

| Measure | Observed | Interpretation |
| --- | ---: | --- |
| Active listing records | 86 | Four seller accounts. Eight listings have multiple available sizes. A listing is not a unit of inventory. |
| Largest single seller | 81 | 94% of listings. Concentration alone cannot identify the founder. |
| Founder / independent listings | Unknown / unknown | Matt reports most initial stock is founder-owned. No verified founder mapping was available for this measurement. |
| Active listings created since launch day began | 1 | Consistent with Matt’s report of a new independent listing. Attribution remains unverified. |
| Unlocked listings with stock | 86 | 61 allow at least one transaction action. 25 are display-only. |
| Priced / accepts offers / trade-enabled | 3 / 60 / 0 | Overlapping action counts from the stock view. A posted price does not prove a working checkout. |
| Public listing messages / new listing DM messages | 1 / 0 | Count messages by parent thread type and public flag. A message may land in an older thread. The reported DM is not independently attributable to this new thread type. |
| Offers / orders / trades created | 0 / 0 / 0 | No verified sales or trades from this cohort. This excludes off-platform agreements. |
| Delivered and completed orders / payouts recorded | 0 / 0 | A payout record is separate from a processor transfer. |
| Wanted records | 0 | The customer-facing release is still pending. |
| Unique visitors / retention / conversion | Unknown | No verified denominator. Do not infer conversion from views or listing counts. |

## Counting rules

- Segment every supply count into founder, independent and unclassified. Use a verified server-side founder account list. Never infer from name, photos, dates or the largest account. Keep the founding collector badge list separate. Separate independent-to-independent, founder-involved and test transactions.
- Count active rows by tenant, status and distinct listing ID. Use positive available size quantities, exclude locks, and count each listing once in the union. Keep total units and active listings separate. A private record never contributes to public supply.
- Reproduce through bounded, tenant-filtered reads. Check exact counts against retrieved lengths and order by ID. Use aggregate counts for activity. Count messages by message timestamp joined to thread type and audience. Count paid, received, disputed and paid-out events by their own timestamps for future reporting.
- The #24 admin panel uses a rolling seven days for activity. Its DM count is newly created threads with messages. Its empty-search count deduplicates signed-in shoppers by hour. Neither measure is the total number of messages or searches. Null or incomplete measures must show as unavailable.

## Weekly review

| Signal | Definition | Current gap |
| --- | --- | --- |
| Independent activation | Distinct independent accounts adding a first active deal listing, Wanted item or private pair | Founder and test exclusions |
| Search success | Successful searches with a relevant in-stock result divided by completed searches | Count errors separately and exclude abandoned requests |
| Meaningful conversation | Distinct private listing threads with a response from the other participant within 24 hours | Reply timestamps and role segmentation |
| Collector retention | Activated non-test collectors active again on days 7–13 divided by eligible activated collectors | Cohorts have not matured |
| Fulfillment | Paid deals with both required receipts, disputes and overdue shipments by type | Never use the legacy trade completed flag alone. Deduplicate linked cash orders. |
| Inventory generation | New independent listings attributable to shared Wanted or storefront links | Optional, privacy-reviewed referral measurement |

Proposed launch benchmarks from product feedback are 100 founding collectors, 1,000 Vault pairs, 300 available listings, 500 Wanted items and 25 established storefronts. These are discussion targets. Confirm definitions and exclude founder supply before adopting targets.

## Seven-day Market activity

The existing admin dashboard now groups the last seven days of offer and order creation by current status. Accepted offers do not establish payment. The paid group includes paid, shipped, delivered and completed orders. Confirmed orders are a subset. Disputed, refunded and canceled orders appear separately. Cash swaps may also have an order. Do not add these columns to estimate unique transactions.

Repeat editors have activity markers on at least two distinct UTC days in the rolling window. This excludes read-only visits. It is not a retention cohort. Founder activity can be present. A second receipt is required to count a completed trade, and trades use the most recent update timestamp. Missing or truncated samples show a dash for the affected breakdown. This uses existing records only and adds no tracking or third-party events.

## December 29 public snapshot

78 Shop pairs include 13 Buy Now and 65 unpriced pairs. Public Showcase and Shop overlap. These totals include founder inventory and do not measure independent seller adoption. No ownership attribution was attempted. The available Search Console property picker did not include wrestlingguild.com. Impressions, CTR and average position for “wrestling shoes” and “wrestling sneakers” are unknown. Use a verified Guild property, Web results, last 28 complete days, exact queries and Market landing pages for the first baseline.

### Owner cockpit: Vercel US web traffic
The owner-only page reads the official Web Analytics count and aggregate endpoints, restricted to the existing LevelUp production project and US country. Site, Market route family and listing detail route totals are independently deduplicated by Vercel; never add visitors across paths or periods. Display actual pageviews separately. Traffic uses complete elapsed hours in Eastern calendar windows, with matched prior duration capped at the previous period boundary. Provider delay is possible. Individual current public listings use the bounded active/unlocked stock intersection, real covers and sizes. Historically viewed removed listings can contribute to route totals but are not exposed as rows. The grouped request limit is 100 (falls back to 50 or 10 if rejected); no cursor is documented, and Others or limit exhaustion means omitted rows are unknown, not zero. No browser-side token, new tracking, payment or schema changes. Production verification is a separate release gate.

Production verification of #56/#57 identified a provider mismatch: documented count returned zero for a nonzero ISO interval; grouped aggregate returned paths. Use the documented aggregate, one US-country group per complete scope, not count or a sum of grouped unique visitors. Compare listing path pageviews against scope totals; disagreement is unavailable.
