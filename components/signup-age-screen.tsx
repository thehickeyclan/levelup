'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { signupAge, type BirthInput } from '@/apps/mobile/lib/signup-age';

const field = 'mt-1 block min-h-12 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-base text-white';
const childKey = 'guild-guardian-needed';

export function SignupAgeScreen({ onContinue, adultOnly = false }: {
  onContinue: (birth: BirthInput) => void;
  adultOnly?: boolean;
}) {
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [day, setDay] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    try { setBlocked(sessionStorage.getItem(childKey) === '1'); } catch { /* storage disabled */ }
  }, []);
  const needsDay = signupAge({ month, year }) === 'day-needed';
  function next(event: React.FormEvent) {
    event.preventDefault();
    const birth = { month, year, ...(needsDay ? { day } : {}) };
    const age = signupAge(birth);
    if (age === 'invalid' || age === 'day-needed') return setError('Enter a valid birth date.');
    if (age === 'child') {
      try { sessionStorage.setItem(childKey, '1'); } catch { /* storage disabled */ }
      setBlocked(true);
      return;
    }
    if (adultOnly && age !== 'adult') return setBlocked(true);
    onContinue(birth);
  }
  if (blocked) return (
    <section className="mx-auto max-w-sm px-4 py-10">
      <h1 className="font-serif text-3xl font-bold">Ask a parent or guardian</h1>
      <p className="mt-3 text-zinc-300">A parent or guardian can manage your account. You can keep browsing shoes.</p>
      <Link className="mt-5 inline-flex min-h-12 items-center rounded-lg bg-accent px-5 font-bold text-black" href="/market">Browse Market</Link>
    </section>
  );
  return (
    <section className="mx-auto max-w-sm px-5 py-10">
      <h1 className="font-serif text-3xl font-bold">Create a free account</h1>
      <p className="mt-2 text-zinc-300">When were you born?</p>
      <form onSubmit={next} className="mt-6 space-y-4">
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <label className="text-sm font-medium">Month
            <select required autoComplete="bday-month" className={field} value={month}
              onChange={e => { setMonth(e.target.value); setDay(''); }}>
              <option value="">Month</option>
              {Array.from({length: 12}, (_, i) => <option key={i} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en-US', {month: 'long'})}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">Year
            <input required inputMode="numeric" autoComplete="bday-year" placeholder="YYYY" maxLength={4} className={field}
              value={year} onChange={e => { setYear(e.target.value); setDay(''); }} />
          </label>
        </div>
        {needsDay && <label className="block text-sm font-medium">Day of birth
          <input required inputMode="numeric" autoComplete="bday-day" placeholder="DD" maxLength={2} className={field} value={day} onChange={e => setDay(e.target.value)} />
        </label>}
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button className="min-h-12 w-full rounded-lg bg-[#dbb570] font-bold text-black">Continue</button>
      </form>
      <Link href="/market" className="mt-3 grid min-h-11 place-items-center text-sm font-semibold text-accent-light">Browse Market</Link>
    </section>
  );
}
