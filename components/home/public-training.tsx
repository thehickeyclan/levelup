'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ProfileImage } from '@/components/profile-image';
import { formatEST } from '@/lib/format-date';
import { directoryLocations, directoryResults, sessionsPath, type Directory, type SortBy } from '@/apps/mobile/lib/training-directory';

export function PublicTraining({ coaches, scheduleKnown, locationsKnown }: Directory) {
  const [query, search] = useState('');
  const [venue, select] = useState('');
  const [open, toggle] = useState(false);
  const [sort, order] = useState<SortBy>('soonest');
  const venues = directoryLocations(coaches);
  const selection = venues.find(([key]) => key === venue);
  const results = directoryResults(coaches, query, selection?.[1].ids ?? '', open, sort);
  const control = 'min-h-12 min-w-0 rounded-xl bg-zinc-900 border border-white/20 px-3 text-base text-white';
  return <section className="mx-auto max-w-6xl px-4 py-6 text-white">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="font-serif text-3xl font-bold">Find a coach</h1>
      <Link className="inline-flex min-h-11 items-center font-semibold text-accent-light" href="/training?tab=sessions">Open sessions →</Link>
    </div>
    <p className="mt-1 text-sm text-zinc-300">Join an open session in the next 14 days or request training with a coach.</p>
    <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
      <input type="search" aria-label="Search coaches, schools or gyms" placeholder="Coach, school or gym" value={query}
        onChange={e => search(e.target.value)} className={control + ' col-span-2 sm:col-span-1'} />
      <select aria-label="Training location" value={venue} onChange={e => select(e.target.value)} className={control}>
        <option value="">All locations</option>
        {venues.map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <select aria-label="Sort coaches" className={control} value={sort} onChange={e => order(e.target.value as SortBy)}>
        <option value="soonest">Soonest first</option><option value="location">Location</option><option value="name">Name</option>
      </select>
    </div>
    {(!scheduleKnown || !locationsKnown) && <p role="status">Some {scheduleKnown ? 'locations' : 'session times'} are unavailable. <a className="underline" href="/training">Retry</a></p>}
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
      <button type="button" aria-pressed={open} onClick={() => toggle(!open)}
        className="min-h-11 rounded-full border border-accent/60 px-4 font-semibold aria-pressed:bg-accent aria-pressed:text-black">Open sessions only</button>
      <span aria-live="polite">{results.length} {results.length === 1 ? 'coach' : 'coaches'}</span>
    </div>
    {!results.length && <div className="py-8 text-center">
      <p>{open ? 'No open sessions match. Request training with a coach instead.' : 'No coaches found.'}</p>
      <button className="min-h-12 font-semibold text-accent-light" onClick={() => {
        if (open) toggle(false);
        else { select(''); search(''); }
      }}>{open ? 'Include coaches by request' : 'Show all coaches'}</button>
    </div>}
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {results.map(c => <li key={c.id} className="flex min-w-0 flex-col rounded-2xl border border-white/15 bg-zinc-950 p-3">
        <Link prefetch={false} href={'/athlete/' + c.id} className="flex grow gap-3 break-words">
          <ProfileImage guildFallback src={c.photo_url} alt="" rounded="lg" fit="contain" className="size-20 shrink-0 overflow-hidden bg-black" />
          <div className="min-w-0"><h2 className="text-lg font-bold leading-tight">{c.first_name} {c.last_name}</h2>
            {c.school && <p className="text-sm text-zinc-300">{c.school}</p>}
            <p className="mt-1 text-sm text-zinc-400">{c.venues.map(v => v.name).join(' · ')}</p>
          </div>
        </Link>
        <div className="mt-3 flex flex-col gap-2 text-center text-sm font-semibold">
          {c.next && <Link className="rounded-xl bg-[#dbb570] px-2 py-3.5 text-black"
            href={sessionsPath(c)}>
            View sessions · {formatEST(c.next, 'MMM d, h:mm a')} ET
          </Link>}
          <Link prefetch={false} href={'/login?redirect=' + encodeURIComponent('/book/' + c.id + '#request-time')}
            className={'rounded-xl px-2 py-3.5 ' + (c.next ? 'border border-white/20' : 'bg-[#dbb570] text-black')}>Request training</Link>
        </div>
      </li>)}
    </ul>
  </section>;
}
