import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ProfileImage } from '@/components/profile-image';
import type { CoachPreview } from '@/lib/home/coach-preview';


export function TrainingPreview({ preview }: {
  preview: CoachPreview;
}) {
  const { coaches, total } = preview;
  const more = total !== null && total > coaches.length;
  return (
    <section id="open-sessions" aria-labelledby="training-heading" className="mx-auto grid max-w-6xl scroll-mt-28 gap-5 px-4 py-7 sm:px-9 md:grid-cols-[2fr_3fr] md:items-center md:gap-x-10 md:py-8">
      <div>
        <h2 id="training-heading" className="font-serif text-3xl font-bold tracking-tight md:text-4xl">
          Guild <em className="text-[#dbb570]">Training</em>
        </h2>
        <p className="mt-2 text-sm text-zinc-300 sm:text-base">
          Book a private lesson, train with a partner or join a small group.
        </p>
      </div>
      {coaches.length > 0 && (
        <ul aria-label="Featured coaches" className="grid grid-cols-3 gap-2 sm:gap-4 md:col-start-2 md:row-span-2 md:row-start-1">
          {coaches.map((coach) => (
            <li key={coach.id} className="min-w-0">
              <Link href={'/athlete/' + coach.id} prefetch={false} className="group block rounded-xl hover:text-accent-light">
                <ProfileImage src={coach.photo_url} alt="" rounded="lg" fit="contain" className="aspect-square w-full overflow-hidden border border-white/15 bg-black group-hover:border-accent" />
                <p className="mt-2 break-words text-xs font-bold min-[375px]:text-sm sm:text-base">{coach.first_name} {coach.last_name}</p>
                {coach.school && <p className="mt-0.5 break-words text-xs text-zinc-400">{coach.school}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className={coaches.length ? "md:col-start-1" : "md:col-start-2 md:row-start-1"}>
        <div className="flex flex-wrap gap-2 text-sm font-bold">
          <Link href="/training?tab=coaches" className="inline-flex min-h-12 grow items-center justify-center gap-1 rounded-lg bg-[#dbb570] px-2 text-black hover:bg-[#ebc989]">
            {more ? 'See all ' + total + ' coaches' : 'Find a coach'}
          </Link>
          <Link href="/training?tab=sessions" className="inline-flex min-h-12 grow items-center justify-center rounded-lg border border-accent/60 px-2 hover:bg-accent/10">Open sessions</Link>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-t border-white/15 pt-6 md:col-span-2">
        <div>
          <h2 className="font-serif text-xl font-bold">Run your coaching business</h2>
          <p className="mt-1 text-sm text-zinc-300">Share a booking link and manage private lessons, your roster and payments in one place.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 text-sm font-semibold">
          <Link href="/coaches" className="inline-flex min-h-11 items-center gap-1 text-accent-light hover:text-white">
            Coach tools and fees <ArrowRight size={15} aria-hidden />
          </Link>
          <Link href="/signup/coach" className="inline-flex min-h-11 items-center rounded-lg border border-accent/60 px-4 hover:bg-accent/10">Create coach account</Link>
        </div>
      </div>
    </section>
  );
}
