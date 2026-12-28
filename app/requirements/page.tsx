import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckCircle } from 'lucide-react';
import Link from 'next/link';
import { BackLink } from '@/components/back-link';

export const metadata = {
  title: 'Requirements | The Guild',
  description: 'Set up your coaching page and review your responsibilities before training athletes.',
};

export default function RequirementsPage() {
  return (
    <div className="container mx-auto px-4 py-16 max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Coach requirements</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>Create your account and start scheduling right away. You are responsible for safe training.
            A Guild account does not certify your qualifications.</p>
          <ul className="space-y-2 text-muted-foreground">
            <li className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent flex-shrink-0" />
              Current or former college wrestler, club coach or high school coach
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent flex-shrink-0" />
              Keep your SafeSport training and background check current.
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-accent flex-shrink-0" />
              Set your own hours and rates. Share a booking link when you’re ready.
            </li>
          </ul>
          <p>
            <Link href="/signup/coach" className="text-accent hover:underline">
              Create your coach account →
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
