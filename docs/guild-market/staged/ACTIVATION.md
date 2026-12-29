# Coach activation change set

**Staged only • December 29, 2026.** No app imports, route, migration, new flag, remote configuration or effective date. [Proposed agreement](COACH-AGREEMENT.md) · [Access and verification](VERIFICATION.md). All switches described below are future server controls, default off. A merge of documentation cannot enable billing.

## Contract review and ownership

Keep [the current agreement](https://www.wrestlingguild.com/coach-agreement) and its existing consent history intact. Use [#14](https://github.com/thehickeyclan/levelup/pull/14) as the single integration point after rebasing and removing its mixed-model copy. Do not ship its agreement as written. [#15](https://github.com/thehickeyclan/levelup/pull/15) owns family consent. Do not create a second waiver, weaken a guardian requirement or fold consent into a coach signature.

| Current surface | Proposed change for an eligible new business only |
| --- | --- |
| components/guild-independent-contractor-agreement.tsx §§1–4 | Preserve an immutable legacy copy. Replace contractor approval, minimum rates and sessions, playbook obligations, split, tax thresholds, restrictions and fee damages with GM-S1 §§1–4. Direct charges are a separate model. No promises about tax forms, exemption, gross take-home or instant bank deposit. |
| §§5–8 | Preserve safety training, checks, reporting, privacy and insurance verification. Limit media use and indemnity as drafted. Resolve the liability program comment in lib/pricing.ts against §6.4 with the insurer. Do not advertise coverage. |
| §§9–12 | Preserve old 30-day exit terms, earned payout commitments including the seven-day provision where applicable, surviving restrictions, claims and dispute terms on prior business. New plans use explicit nonrenewal, paid-through access and affirmative new terms. Never overwrite old signatures. |
| /terms, /coach-agreement and public policies | Keep legacy URLs readable and versioned. Link enrolled providers to their exact agreement. Name the provider before family checkout. Preserve accepted cancellation, refund, safety, support, credit and dispute rights. |
| app/(auth)/signup/coach/page.tsx and lib/coach-application-signup.ts | An agreement timestamp alone is insufficient. Keep basic registration separate from plan authorization. No manual hiring approval. Keep identity, age, safety, payment and directory checks separate. No automatic directory or payout eligibility. |
| /coaches, welcome, requirements, FAQ, apps/mobile/app/(auth)/signup.tsx and apps/mobile/lib/coach-access.ts | Use the same server-resolved program and accepted version everywhere. Maintain present 85% coach / 15% Guild language for existing users and legacy checkout. A stale client must not offer enrollment. Verify native subscription presentation separately before shipping. |

## Copy for the future program only

**Coach page** — Run your own coaching business. Set your rates, hours and cancellation policy. Guild handles scheduling and booking. Free until your first paid booking. Solo is $20 a month. Club is $49 a month for all your coaches on one bill. Pause or cancel anytime. Guild takes no session commission on this plan. Your business pays Stripe processing fees.

**Requirements** — Create your account and set your schedule. Before accepting paid bookings, verify your business with Stripe, complete safety requirements and authorize your plan. You’re responsible for your facility, instruction and supervision.

**Signup** — Choose your business. Solo covers one coach. Club covers the whole club. Nothing is due today. Review the monthly amount and when billing starts before you authorize it.

**Welcome** — Add your location, rate and available times. Connect Stripe and finish setup. Preview your booking page, then share it with your clients.

**When will I pay?** — Your first paid training booking starts your monthly plan. A request, cancellation before payment or failed checkout won’t start it. For a club, the first paid booking with any included coach starts one club plan.

**When do I get paid?** — Families pay your business through Stripe. Stripe deducts processing fees and pays out on your account’s schedule. Check Stripe for Instant Payout eligibility and fees.

**How do I stop renewal?** — Open Account → Billing and select Pause plan or Cancel plan. Check your paid-through date and save the confirmation. You can still manage existing bookings and refunds.

**Family checkout and terms** — You’re booking with {provider}. Your payment goes to {provider} through Stripe. Review the total, cancellation policy and waiver before paying. Open your booking for help or a refund request.

These are copy blocks, not instructions to send a message. Use the full payer-specific authorizations in GM-S1 beside the actual tax-inclusive amount. No generic cross-program “free” badge. Suppress the entire offer when eligibility or support is unknown.

## Required activation sequence

1. **Fence the cohort.** Resolve an immutable program on the business and booking at creation. Existing businesses, contracts, customers, open checkouts, prepaid packages and credits stay on original economics. Exclude packages from the new path until separately validated. Never infer acceptance from login, role, a previous signature or use. Unknown ownership blocks new enrollment. Never fall back to commission on a direct booking or bill both. A later migration needs its own reviewed transition.
2. **Authorize once per business.** Verify the billing principal, club membership and connected provider. Store an immutable version and document digest, signer, business, plan, amount, currency, tax disclosure, monthly interval, accepted time, customer, merchant, price, method authorization reference and revocation history. Keep payment details with Stripe. Save a retrievable receipt. Changing a binding invalidates the grant. Capture future-use authorization separately from the family card. Serialize withdrawal and trigger processing per business.
3. **Verify the session.** Check signed Connect events against the correct endpoint, mode and account. Persist dedupe by account and event. Reload the server booking and direct charge. Require a post-consent, noncanceled, unique, positive, fully paid USD session for the enrolled provider, with matching booking, amount, checkout, account, no platform fee or transfer, no refund or dispute. Check merchant eligibility again. A success URL, free lesson, request, failed checkout or pre-enrollment booking cannot start billing.
4. **Claim and reconcile.** Use the existing test-only firstPaidBooking and reconcileStart design. Implement durable compare-and-set journaling and a single business claim common to every club coach. Persist the original fingerprint and provider key before the network call. After a lost response, reclaim only an expired 90-second lease, recheck consent and reconcile all provider history. Retry identical inputs within one hour only. Beyond that, reconcile only. Conflicting history, revoked authorization or an uncertain outcome freezes new attempts. Never create a replacement to fix a decline. Cancellation racing an in-flight start requires provider reconciliation and correction before closing the request.
5. **Separate payment from entitlement.** A paid family booking remains valid even if the software invoice fails. Never debit family funds for software. Verify signed platform invoice and subscription events separately. Reload the current subscription and its matching paid invoice. Require the authorized customer, subscription, business, plan, quantity one, period, currency, price and expected total, active state and no effective stop. Advance paid-through once per invoice. A subscription ID, active status alone, void, stale event or unpaid invoice grants no new period. Preserve previous paid access and obligations. Recover authentication or payment failure on the existing invoice only.
6. **Stop and resume.** Before activation, record revocation and prevent delayed triggers. After activation, stop renewals with provider confirmation. Pause with future invoices voided and cancel at paid period end. Existing invoices can still retry. Reconcile pending attempts, invoice retries and open debts before confirming a stop. Never silently retry old debt on resume. Show exact dates and amounts. Maintain original cycle, no catch-up, no automatic restart. After paid access expires, block new paid bookings but retain fulfillment, refund, dispute, safety, records and support access. Keep canceled history terminal until a separately reviewed reauthorization flow exists.
7. **Roll back safely.** Disable new enrollment, new direct checkout and new starts independently. Keep reconciliation, refunds, cancellations, previously agreed service and support running. Drain ambiguous attempts before reopening. Never switch pricing on an existing order. A disabled feature flag alone cannot stop an already scheduled provider invoice.

## Evidence required before any launch

| Gate | Pass evidence |
| --- | --- |
| Contract and customer protection | Counsel reviews entity, eligibility, insurance, confidentiality, liability, arbitration, local renewal and notice rules. CPA checks reporting and tax configuration. Confirm actual cancellation and support links, durable copies, plan totals and accurate disclosures in both clients. Resolve the first-booking reversal policy before release. |
| Isolation | Separate disposable test businesses, synthetic adults and signed test endpoints. No existing accounts, customer contact, production database, live keys or real payment instruments. Demonstrate zero changes to historical jobs, balances, terms and package economics. |
| First booking | Test both plans including two different club coaches racing. One test subscription and invoice per business. Zero on expired, failed, refunded, disputed, unauthorized, old, wrong-merchant and free sessions. Repeat through actual checkout, not just event fixtures. |
| Recovery | Exercise process restart before and after provider response, duplicate and reordered events, invalid signatures, revoked grant, timeout after one hour, invoice authentication, decline and recovery. Confirm invoice IDs, retry counts, journal versions and paid-through dates using redacted test evidence. |
| Lifecycle | Advance test clocks through renewals, short months, failure, pause with an open invoice, cancellation before first charge and at renewal, resume and refund after the first booking. Check cancellation confirmation, no unexpected debit or backbilling, paid access and existing service. |
| Release | Independent authorization, privacy and payment review, versioned approvals, support readiness, rollback rehearsal, web and device signoff and explicit live activation decision. Until then keep production subscription starts disconnected and today's fees visible. |

Reference material for review — [Stripe direct charges](https://docs.stripe.com/connect/direct-charges), [Stripe invoice events](https://docs.stripe.com/billing/subscriptions/webhooks), [pause behavior and prior invoices](https://docs.stripe.com/billing/subscriptions/pause-payment), [North Carolina renewal statute for counsel to assess](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_75/GS_75-41.html). These references do not establish coverage or compliance for this business.
