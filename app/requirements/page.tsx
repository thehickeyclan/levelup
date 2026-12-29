import { coachPayment } from '@/apps/mobile/lib/coach-access';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckCircle } from 'lucide-react';
import Link from 'next/link';
import { BackLink } from '@/components/back-link';

export const metadata = {
  title: 'Requirements | The Guild',
  description: 'Review eligibility, credentials, session commitments and current fees for Guild coaches.',
};

export default function RequirementsPage() {
  return (
    <div className="container mx-auto px-4 py-16 max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Coach requirements</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>Set your rates, post sessions and share your booking link after signup. Families can book through that link while Guild reviews your directory listing.</p>
          <h2 className="font-semibold">What the current agreement requires</h2>
          <ul className="space-y-2 text-muted-foreground">
            <li className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent flex-shrink-0" />
              Current or former college wrestler, club coach or high school coach
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent flex-shrink-0" />
              Current SafeSport certification and a valid background check
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent flex-shrink-0" />
              Offer private, partner and small-group sessions. Coach at least 10 sessions in each rolling six-month period.
            </li>
          </ul>
          <Link href="/coach-agreement" className="inline-block py-2 text-accent underline">Read the current coach agreement</Link>
          <p><strong>Current fees</strong> · {coachPayment}</p>
          <p>Existing fees and terms apply until the <Link href="/coaches#plans" className="text-accent underline">upcoming plans</Link> are active. Signing up does not start a subscription.</p>
          <p>
            <Link href="/signup/coach" className="text-accent hover:underline">
              Create coach account
            </Link>
          </p>
          <p>
            <BackLink
              fallbackHref="/"
              label="Back to home"
              className="text-muted-foreground hover:text-accent hover:underline text-sm"
            />
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
