'use client';

import Link from 'next/link';
import { useState } from 'react';
import { coachResources, firstSessionSteps } from '@/apps/mobile/lib/coach-start';
import { CoachPaymentNote } from './coach-payment-note';

type Props = { coachId: string; firstName: string | null; bookingUrl: string };

export function CoachWelcomeClient({ coachId, firstName, bookingUrl }: Props) {
  const [copied, setCopied] = useState(false);
  function remember() {
    // A failed progress write must never interrupt scheduling.
    void fetch('/api/coach/welcome-seen', { method: 'POST', keepalive: true }).catch(() => {});
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      setCopied(true);
    } catch {
      window.prompt('Copy your booking link', bookingUrl);
    }
  }
  return (
    <section className="mx-auto max-w-md space-y-4 px-4 py-8 text-white">
      <p className="text-xs font-bold tracking-widest text-accent">THE GUILD</p>
      <h1 className="text-3xl font-bold tracking-tight">Welcome{firstName ? ', ' + firstName : ''}.</h1>
      <p className="text-base text-white/80">
        Start with one practice. Pick a time, set your price and share the link.
      </p>
      <Link
        onClick={remember}
        href="/coach-sessions/create"
        className="flex min-h-14 items-center justify-center rounded-xl bg-accent px-3 text-center font-bold text-black"
      >
        Create your first session
      </Link>
      <details className="rounded-xl border border-white/15 px-4">
        <summary className="cursor-pointer py-4 text-sm font-semibold">Show me how</summary>
        <ol className="space-y-4 pb-5">
          {firstSessionSteps.map(({ title, text }, i) => (
            <li key={title} className="flex gap-3 text-sm">
              <span className="font-bold text-accent">{i + 1}</span>
              <div>
                <strong>{title}</strong>
                <p className="mt-1 text-white/75">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link
          onClick={remember}
          href="/availability"
          className="inline-flex min-h-11 items-center text-sm text-accent"
        >
          Set recurring hours instead
        </Link>
      </details>
      <CoachPaymentNote />
      <div className="rounded-xl border border-white/15 p-4 text-sm">
        <strong>Your booking page</strong>
        <p className="my-2 text-white/70">Check that a time is available before you share.</p>
        <div className="flex flex-wrap items-center gap-x-5 text-accent">
          <a className="py-3" href={bookingUrl}>
            Preview
          </a>
          <button className="min-h-11" type="button" onClick={copy}>
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          <a className="py-3" href={'/qr/coach/' + coachId}>
            QR code
          </a>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 text-sm text-accent">
        <Link onClick={remember} className="py-3" href="/athlete-dashboard">
          Schedule
        </Link>
        <Link onClick={remember} className="py-3" href="/onboarding">
          Profile and payouts
        </Link>
        <Link className="py-3" href="/rate-card">
          Rates
        </Link>
      </div>
      <div className="flex flex-wrap gap-x-4 border-t border-white/15 text-sm text-white/75">
        {coachResources.map(([label, href]) => (
          <Link key={href} className="py-3 underline" href={href}>
            {label}
          </Link>
        ))}
      </div>
    </section>
  );
}
