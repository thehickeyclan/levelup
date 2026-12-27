import { coachSignupOffer, coachBookingFee } from '@/apps/mobile/lib/coach-start';
import Image from 'next/image';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ArrowRight, CalendarDays, Link2, Smartphone, Users } from 'lucide-react';
import { guildAppUrl } from '@/components/home/guild-app';
import { ParentReviewsCarousel } from '@/components/home/parent-reviews-carousel';
import { MarketSection } from '@/components/home/market-section';
import { fetchHomeReviews, fetchHomeReviewStats } from '@/lib/home/fetch-home-reviews';
import { EarningsPreview } from './earnings-preview';

const steps = [
  [
    CalendarDays,
    'Set your hours',
    'Choose your locations, rates and times for private, partner or small-group sessions.',
  ],
  [Link2, 'Share one link', 'Text your booking page to families or show your QR code at practice.'],
  [Users, 'Check your roster', 'See who booked, message families and track your earnings after practice.'],
] as const;
const questions = [
  [
    'When do I start paying?',
    `Create your coach page, post sessions and share your link for free. ${coachBookingFee} A request or a free session costs you nothing.`,
  ],
  [
    'Who can coach?',
    'Current and former college wrestlers and club and high school coaches can create an account and start scheduling right away.',
  ],
  [
    'Do I need to bring my own athletes?',
    'Start with the families you already coach. Share your link so each family can pick a time. Other families can also find open sessions.',
  ],
  [
    'Can I coach during my own season?',
    'Yes. Set a weekly schedule and block off travel, competition days and breaks.',
  ],
  [
    'What do families see?',
    'Your public page shows your coaching profile, available sessions and prices. Families can check the details before booking.',
  ],
] as const;

export async function CoachesLanding({ tenant, home = false }: { tenant: string; home?: boolean }) {
  const [reviews, stats, qr] = await Promise.all([
    fetchHomeReviews(tenant, 5),
    fetchHomeReviewStats(tenant),
    QRCode.toDataURL(guildAppUrl, { width: 300, margin: 4, errorCorrectionLevel: 'M' }),
  ]);
  return (
    <div className="bg-black pb-16 text-white md:pb-0">
      <section data-guild-hero className="relative isolate overflow-hidden border-b border-accent/25">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_75%_35%,#31240f,transparent_53%)]"
        />
        <div className="mx-auto grid max-w-6xl items-center gap-5 px-5 py-7 sm:px-9 md:grid-cols-[1.23fr_1fr] md:py-16 lg:py-20">
          <div className="flex flex-col items-center text-center md:items-start md:text-left">
            <Image
              priority
              src="/logos/guild-logo-hero.png"
              width={360}
              height={300}
              alt=""
              className="mb-4 h-[108px] w-auto object-contain md:hidden"
            />
            <p className="mb-4 text-[11px] font-bold uppercase tracking-[.24em] text-accent-light">
              The Wrestling Guild
            </p>
            <h1 className="font-serif text-[clamp(2.2rem,9vw,3.6rem)] font-black leading-[1.07] tracking-tight md:text-[clamp(2.7rem,5.2vw,4.6rem)]">
              {home ? (
                <>
                  Run your <br />
                  coaching <em className="text-accent-light">business.</em>
                </>
              ) : (
                <>
                  Your schedule.
                  <br />
                  <em className="text-accent-light">Your athletes.</em>
                </>
              )}
            </h1>
            <p className="mt-5 max-w-[28rem] text-base leading-relaxed text-zinc-300 sm:text-lg">
              {home
                ? 'Set your rates, share a booking link and manage private lessons and small groups from your phone.'
                : 'Give families one place to book and pay. Manage your calendar, roster and messages in The Guild.'}
            </p>
            <p className="mt-4 font-bold text-accent-light">Coaches, it’s free until your first booking.</p>
            <p className="mt-1 text-sm text-zinc-300">{coachBookingFee}</p>
            <div className="mt-4 flex w-full max-w-md flex-col gap-3 lg:flex-row">
              <a
                href={guildAppUrl}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-[#dbb570] px-4 font-bold text-black hover:bg-[#ebc989]"
              >
                <Smartphone size={19} aria-hidden />
                Get the iPhone app
              </a>
              <Link
                href="/signup/coach"
                className="inline-flex min-h-12 flex-1 items-center justify-center rounded-lg border border-accent/60 px-3 text-sm font-bold hover:bg-accent/10"
              >
                Create coach account
              </Link>
            </div>
            <Link
              href="/training?tab=coaches"
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-zinc-300 hover:text-white"
            >
              Looking for training? <span className="font-semibold text-accent-light">Find a coach</span>
              <ArrowRight size={15} aria-hidden />
            </Link>
            <Link
              href="/market"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-light md:hidden"
            >
              Shop Guild Market <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
          <div className="hidden flex-col items-center md:flex">
            <Image
              src="/logos/guild-logo-hero.png"
              alt=""
              sizes="(min-width: 1024px) 380px, 35vw"
              width={530}
              height={420}
              className="h-auto w-[84%] max-w-[380px] object-contain"
            />
            <a
              className="mt-6 flex items-center gap-4 rounded-xl border border-accent/30 bg-black/75 p-3 pr-5"
              href={guildAppUrl}
            >
              <Image
                unoptimized
                src={qr}
                width={88}
                height={88}
                alt="QR code for The Wrestling Guild on the App Store"
                className="rounded-md"
              />
              <span className="text-sm text-zinc-300">
                Scan with your iPhone
                <br />
                <strong className="text-base text-white">Get The Guild ↗</strong>
              </span>
            </a>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-10 sm:px-9 md:py-16">
        <h2 className="font-serif text-3xl font-bold">How it works</h2>
        <ol className="mt-7 grid gap-7 md:grid-cols-3">
          {steps.map(([Icon, title, copy], i) => (
            <li key={title} className="border-t border-accent/35 pt-4">
              <div className="flex items-center justify-between text-accent-light">
                <Icon aria-hidden size={23} />
                <span className="text-xs tracking-widest">0{i + 1}</span>
              </div>
              <h3 className="mt-3 text-lg font-bold">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-zinc-300">{copy}</p>
            </li>
          ))}
        </ol>
        {home ? (
          <div
            id="open-sessions"
            className="scroll-mt-20 mt-9 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-zinc-950 px-5 py-5"
          >
            <div>
              <h2 className="font-serif text-xl font-bold">Looking for a session?</h2>
              <p className="mt-1 text-sm text-zinc-300">
                Find a private lesson or a group with an open spot.
              </p>
            </div>
            <Link
              href="/training?tab=sessions"
              className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent-light"
            >
              Browse open sessions <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        ) : (
          <EarningsPreview />
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {home && (
            <Link
              href="/coaches"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-light"
            >
              Estimate coach earnings <ArrowRight size={16} aria-hidden />
            </Link>
          )}
          <Link
            href="/requirements"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-light"
          >
            Coach requirements <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </section>
      <ParentReviewsCarousel reviews={reviews} stats={stats} />
      <MarketSection />
      <section className="mx-auto max-w-3xl px-5 py-10 md:py-16">
        <h2 className="mb-5 font-serif text-3xl font-bold">Coach questions</h2>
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
        <p className="mt-8 text-center font-semibold text-accent-light">{coachSignupOffer}</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-6">
          <a
            href={guildAppUrl}
            className="inline-flex min-h-12 items-center rounded-lg bg-[#dbb570] px-6 font-bold text-black"
          >
            Download for iPhone
          </a>
          <Link
            className="inline-flex min-h-12 items-center gap-2 font-semibold text-accent-light"
            href={home ? '/coaches' : '/signup/coach'}
          >
            {home ? 'For coaches' : 'Create coach account'} <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </section>
    </div>
  );
}
