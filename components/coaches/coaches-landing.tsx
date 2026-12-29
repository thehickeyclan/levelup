import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CalendarDays, CreditCard, Link2, Users } from 'lucide-react';
import { coachPayment } from '@/apps/mobile/lib/coach-access';
import { ParentReviewsCarousel } from '@/components/home/parent-reviews-carousel';
import { fetchLandingContent } from '@/lib/home/fetch-home-reviews';
import { CoachPlans } from './coach-plans';

const tools = [
  [
    CalendarDays,
    'Set your schedule',
    'Choose your times, locations and rates for private lessons, partner sessions and small groups.',
  ],
  [
    Link2,
    'Share one booking link',
    'Text your page to a parent. Families can see your rates, book an open session or request a time.',
  ],
  [Users, 'See your roster', 'Check who’s coming and message families about a change before practice.'],
  [
    CreditCard,
    'Track payments',
    'Parents pay online through Guild. Check your earnings and follow payouts from your dashboard.',
  ],
] as const;

const questions = [
  [
    'Who can coach?',
    'Current and former college wrestlers, club coaches and high school coaches can sign up. The current agreement requires SafeSport certification and a valid background check.',
  ],
  [
    'When can I share my booking link?',
    'Right after signup. Set your rates and post your first session. Families can book through your link while Guild reviews your public directory listing.',
  ],
  [
    'Can I work around my season?',
    'Yes. Set weekly hours and block off tournaments, travel days and breaks.',
  ],
  [
    'Does signing up start a subscription?',
    'No. The current coach agreement applies. Solo and Club are coming later. Creating an account today does not enroll you in either plan.',
  ],
] as const;

export async function CoachesLanding({ tenant }: { tenant: string }) {
  const { reviews, stats } = await fetchLandingContent(tenant, false);
  return (
    <div className="bg-black text-white">
      <section className="mx-auto grid max-w-6xl items-center gap-7 px-5 py-8 sm:px-9 md:grid-cols-[1.12fr_1fr] md:gap-10 md:py-16 lg:py-20">
        <div>
          <p className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[.2em] text-[#dbb570]">
            <span className="h-px w-7 bg-current" aria-hidden /> Guild for coaches
          </p>
          <h1 className="mt-4 text-[clamp(2.3rem,11vw,4rem)] font-bold leading-[1.03] tracking-[-.055em] md:text-[clamp(2.6rem,5.45vw,4.4rem)]">
            Your coaching business. <span className="block text-[#e5c183]">On your terms.</span>
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-zinc-300 lg:text-lg">
            Run private wrestling lessons in one place. Share your booking link, manage your schedule and
            athlete roster, and track payments.
          </p>
          <Link
            href="/signup/coach"
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-[#dbb570] px-6 py-4 font-bold text-black hover:bg-[#ebc989] sm:w-auto"
          >
            Create coach account <ArrowRight aria-hidden size={19} />
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-zinc-400">
            <strong className="font-semibold text-white">Today</strong> · {coachPayment}{' '}
            <a href="#plans" className="font-medium text-accent-light underline underline-offset-4">
              See upcoming plans
            </a>
          </p>
        </div>
        <Image
          priority
          src="/coaches/practice/guild-shirts-huddle.png"
          alt="Three Guild wrestling coaches on the mat"
          width={1024}
          height={856}
          sizes="(min-width: 1152px) 491px, (min-width: 768px) 45vw, 100vw"
          className="aspect-[16/10] w-full rounded-2xl object-cover object-[center_40%] md:aspect-[5/6] lg:aspect-square"
        />
      </section>
      <section aria-label="Coaching tools" className="mx-auto max-w-6xl px-5 pb-10 sm:px-9 md:pb-16">
        <ul className="grid gap-6 border-t border-white/15 pt-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {tools.map(([Icon, title, copy]) => (
            <li key={title} className="flex items-start gap-4 lg:block">
              <Icon
                className="mt-0.5 shrink-0 text-[#dbb570] lg:mb-4"
                size={24}
                strokeWidth={1.6}
                aria-hidden
              />
              <div>
                <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-zinc-300">{copy}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <CoachPlans />
      <ParentReviewsCarousel reviews={reviews} stats={stats} />
      <section className="mx-auto max-w-3xl px-5 py-10 md:py-16">
        <h2 className="mb-4 text-3xl font-bold tracking-tight">Coach questions</h2>
        {questions.map(([question, answer]) => (
          <details key={question} className="group border-b border-white/15">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-5 font-semibold">
              {question}
              <span aria-hidden className="text-xl text-accent-light group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="pb-5 leading-relaxed text-zinc-300">{answer}</p>
          </details>
        ))}
        <Link
          href="/requirements"
          className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-accent-light"
        >
          Coach requirements <ArrowRight size={16} aria-hidden />
        </Link>
      </section>
    </div>
  );
}
