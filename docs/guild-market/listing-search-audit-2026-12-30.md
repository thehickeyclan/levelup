# Individual listing search audit — December 30, 2026 ET

Read-only production inspection, logged-out raw HTML and public listing fields, plus authorized Search Console URL-prefix property. No inventory, pricing, descriptions, photo order, indexing requests, schema, payment, ads or production setting changes. This is an isolated SEO draft based on main #58, not a deployment.

| | Cronin | ASICS |
|---|---|---|
| Listing ID | 55fd68ca-0708-411f-b860-c7da17c2dc58 | 74ae171f-1c5c-4804-ad4d-a869d2031f03 |
| Stored public model / size | Cronin Combat Speed, US men's 9 | Asics Ex-Eo, US men's 10 |
| Color / condition | Pink, new in box | Russian Original — Royal Blue / Red / White, Good |
| Availability | Active collection, accepts offers, no asking price | Active collection, accepts offers, no asking price |
| Current HTML title | Cronin Combat Speed wrestling shoes \| Guild Market | Asics Ex-Eo wrestling shoes \| Guild Market |
| Current meta content | Model, size, condition, open to offers; missing color | Model, size, condition, open to offers; missing named Russian colorway |
| Initial HTML | HTTP 200; H1, size, condition, offer status, photo | Same |
| Canonical | Exact stable listing URL | Exact stable listing URL |
| Robots/sitemap | Allowed, present | Allowed, present |
| Google URL inspection | URL is on Google / Page is indexed | URL is on Google / Page is indexed |
| Share image | Actual pink side view, HTTPS JPEG 200, 1512×1512 | Actual blue side view, HTTPS JPEG 200, 1512×1512 |
| Product/Offer markup | Not present — correct without actual sale price/review | Same |

Search Console URL-prefix property, sitemap /sitemap.xml: submitted Dec 29, last read Dec 30, Success, 87 discovered pages, zero videos. 11 site-wide search clicks displayed in overview; indexing coverage report processing, not a current count of indexed inventory. No rank or organic CTR claim. Both URLs separately inspected. Sitemap is a discovery signal, not evidence of indexing on its own. Initial HTML has generic model-only image alt and inherits coaching keywords. Live guide URLs include ASICS and several established brand/model directories, not a Cronin or EX-EO model-specific guide. The live ASICS guide has a self-canonical, 13 listing links and includes the Russians listing. Individual initial listing HTML lacks return links to specific guides. No thin new guides added.

## Draft

Read only existing public product color fields in the same active/unlocked, public-listing lookup; no permissions/schema changes. Safe color lexicon with fallback to public family; avoid copying free seller text into metadata. Use existing ASICS EX-EO Russian-labeled colorway as search name, not verification of authenticity. Size, color, model and brand in title, colorway and condition in description and photo alt. Preserve canonical, actual image, offer-only semantics. No structured price or review invented. Priced products retain existing Product/Offer eligibility, exact price and availability rules. Remove inherited coaching keywords. Provide reciprocal links only to eligible existing brand/model guides via a single brand-scoped, ordered, bounded lookup; hide on error, does not scan entire catalog. No changes to detail client, image pipeline or #59. Hydrated gallery's generic alt and richer authoritative catalog taxonomy can be coordinated in listing presentation work; no duplicate work.

Proposed titles:
- Cronin Combat Speed Pink wrestling shoes · Men’s 9 | Guild Market
- ASICS EX-EO Russians Blue wrestling shoes · Men’s 10 | Guild Market

Production remains unchanged. No indexing request made. After separate approval/deployment, check raw HTML, Google inspection/Rich Results Test and actual search impression trends; do not guarantee ranking. Google docs: https://developers.google.com/search/docs/appearance/structured-data/product-snippet .

## Payment status, separate unchanged #54

Prior owner-provided Mac evidence confirms Stripe test-only Standard account suitable for sandbox evaluation. This turn's restricted shell independently confirmed the existing Guild environment key has sk_test_ prefix but read-only SDK balance retrieval failed StripeConnectionError before verifying livemode=false in this execution context. The requested authorized network escalation was rejected by the current execution permission profile (sandbox approval disabled) before execution. Zero checkout/payment/refund/payout API writes attempted; no provider objects or signed provider events created. Do not infer a global account/merchant setup failure or create duplicate account. No live fallback or network circumvention. The existing fee and lifecycle in-memory fixture suite (16 tests) passed; local signed sample event and reconciliation only, no actual Stripe payment or isolated app DB proof. Current #54 still does not import proposed direct charges into actual app checkout. Owner next action: enable supported authorized development execution access to api.stripe.com:443 (and Stripe CLI Connect webhook forwarding in test mode); use existing test merchant and isolated test data, not another merchant or live credentials. Once available, reverify read-only livemode gate, use one synthetic checkout keyed idempotently, test hosted card, signed Connect events, balance/settlement and refund; reconcile against actual fee ledger. No activation or deployment.
