'use client';
import { useState } from 'react';
import { coachPayoutFromParentPrice, coachRevenueSharePercentDisplay } from '@/lib/pricing';

export function EarningsPreview() {
  const [rate, setRate] = useState('60');
  const [count, setCount] = useState(1);
  const valid = /^\d{1,4}(\.\d{1,2})?$/.test(rate) && Number(rate) > 0;
  return (
    <section
      aria-labelledby="estimate-title"
      className="mt-9 rounded-xl border border-accent/30 bg-zinc-950 p-5 sm:p-7"
    >
      <h2 id="estimate-title" className="font-serif text-2xl font-bold">
        What would a session pay?
      </h2>
      <p className="mt-2 text-sm text-zinc-300">
        Try a rate per athlete. This estimate uses the current {coachRevenueSharePercentDisplay(null)}% coach
        share.
      </p>
      <div className="mt-5 grid grid-cols-2 items-end gap-4 sm:grid-cols-3">
        <label className="text-sm">
          Rate per athlete
          <span className="mt-2 flex h-12 items-center gap-2 rounded-lg border border-white/25 px-3 focus-within:border-accent">
            $
            <input
              value={rate}
              inputMode="decimal"
              maxLength={7}
              onChange={(e) => setRate(e.target.value)}
              className="w-full min-w-0 bg-transparent text-base outline-none"
            />
          </span>
        </label>
        <label className="text-sm">
          Athletes
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="mt-2 block h-12 w-full rounded-lg border border-white/25 bg-zinc-950 px-3 text-base"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <div className="col-span-2 sm:col-span-1">
          <p className="text-sm">Estimated payout</p>
          <output
            aria-live="polite"
            className="mt-2 flex min-h-12 items-center text-2xl font-bold text-accent-light"
          >
            {valid ? (
              '$' + (count * coachPayoutFromParentPrice(Number(rate))).toFixed(2)
            ) : (
              <span className="text-sm">Enter a rate like 60.</span>
            )}
          </output>
        </div>
      </div>
    </section>
  );
}
