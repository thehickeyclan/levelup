import React from 'react';
import type { InvoiceQuote } from '../../lib/stripe/initial-invoice';

// Unrouted sandbox view. The short-lived reference is resolved on the server.
// Never submit a price, customer, payment method or permission from the browser.
export function FirstInvoiceReview({
  businessName,
  quote,
  reference,
}: {
  businessName: string;
  quote: Pick<InvoiceQuote, 'plan' | 'amount'>;
  reference: string;
}) {
  const amount = '$' + (quote.amount / 100).toFixed(2);
  return (
    <section aria-labelledby="review-heading" className="mx-auto max-w-md space-y-4 p-5">
      <p>Test mode · {businessName}</p>
      <h1 id="review-heading" className="text-2xl font-bold">
        Review your first invoice
      </h1>
      <p>Your first paid booking qualifies. The family’s payment stays separate.</p>
      <p>
        <strong>
          {quote.plan === 'solo' ? 'Solo' : 'Club'} · {amount} USD due today
        </strong>
      </p>
      <p>
        Pay on Stripe to start. Your business payment method will be charged {amount} USD every month until
        you pause or cancel in Billing. Guild takes no session commission on this plan. Stripe processing fees
        apply to sessions.
      </p>
      <form method="post">
        <input type="hidden" name="review" value={reference} />
        <button
          type="submit"
          name="decision"
          value="confirm-monthly"
          className="min-h-12 w-full rounded-xl bg-accent text-accent-foreground"
        >
          Continue to Stripe to pay {amount}
        </button>
        <button type="submit" name="decision" value="later" className="min-h-12 w-full">
          Not now
        </button>
      </form>
    </section>
  );
}
