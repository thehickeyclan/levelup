import { coachPayment } from '@/apps/mobile/lib/coach-access';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BackLink } from '@/components/back-link';

export const metadata = {
  title: 'FAQs | The Guild',
  description: 'Frequently asked questions about The Guild.',
};

export default function FAQsPage() {
  return (
    <div className="container mx-auto px-4 py-16 max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">FAQs</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-muted-foreground">
          <details open>
            <summary className="cursor-pointer py-3 font-semibold text-foreground">When can families book with me?</summary>
            <p>Set your rates, post sessions and share your booking link after signup. Families can use your link while Guild reviews your public directory listing.</p>
            <Link className="inline-block py-3 text-accent underline" href="/requirements">Coach requirements</Link>
          </details>
          <details>
            <summary className="cursor-pointer py-3 font-semibold text-foreground">What does Guild charge coaches today?</summary>
            <p>{coachPayment} Existing fees and terms apply until the new plans are active.</p>
            <Link className="inline-block py-3 text-accent underline" href="/coach-agreement">Read the coach agreement</Link>
          </details>
          <details>
            <summary className="cursor-pointer py-3 font-semibold text-foreground">Can I start a monthly coach plan now?</summary>
            <p>No. Solo and Club are coming later. Signup does not start a subscription. Under the new plans, coaches will need Stripe verification to receive direct payments.</p>
            <Link className="inline-block py-3 text-accent underline" href="/coaches#plans">See upcoming plans</Link>
          </details>
          <details>
            <summary className="cursor-pointer py-3 font-semibold text-foreground">How do I find a time to train?</summary>
            <p>Choose a coach in Training. If no group is open, select Request training and sign in to ask for a time.</p>
            <Link className="inline-block py-3 text-accent underline" href="/training">Find a coach</Link>
          </details>
          <Link className="inline-block py-3 text-accent underline" href="/market/help">Guild Market help</Link>
          <p>
            <BackLink
              fallbackHref="/"
              label="Back to home"
              className="text-accent hover:underline"
            />
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
