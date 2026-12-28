import Link from 'next/link';
import { ArrowRight, Dumbbell, Footprints, Users } from 'lucide-react';
import { isMarketReturn } from '@/lib/auth/guest-navigation';

export function SignupChoices({ destination, campaign, referral }: {
  destination: string | null;
  campaign?: string;
  referral?: string;
}) {
  const market = isMarketReturn(destination);
  function href(role: 'youth_wrestler' | 'parent') {
    const params = new URLSearchParams({ role });
    if (destination) params.set('redirect', destination);
    if (campaign) params.set('campaign', campaign);
    if (referral) params.set('ref', referral);
    const form = market && role === 'parent' ? '/market-signup' : '/signup';
    return form + '?' + params.toString();
  }
  const options = [
    { name: 'Wrestler', description: 'Shop, trade and find training for myself.', url: href('youth_wrestler'), Icon: Footprints },
    { name: 'Parent or guardian', description: 'Shop and book training for my wrestler.', url: href('parent'), Icon: Users },
    { name: 'Coach', description: 'Set my rates and manage sessions.', url: '/coaches', Icon: Dumbbell },
  ];
  return (
    <section className="mx-auto max-w-md px-4 py-8 sm:py-16" aria-labelledby="signup-title">
      <h1 id="signup-title" className="font-serif text-3xl font-bold text-white">Create a free account</h1>
      <p className="mt-2 text-zinc-300">Which describes you?</p>
      <div className="mt-6 grid gap-3">
        {options.map(({ name, description, url, Icon }) => (
          <Link key={name} href={url} className="flex items-center gap-3 rounded-xl border border-white/15 bg-zinc-950 p-4 hover:border-accent focus-visible:outline-accent-light">
            <Icon size={22} className="shrink-0 text-accent-light" aria-hidden />
            <div className="flex-1">
              <p className="font-bold text-white">{name}</p>
              <p className="mt-1 text-sm text-zinc-400">{description}</p>
            </div>
            <ArrowRight size={17} className="shrink-0 text-accent-light" aria-hidden />
          </Link>
        ))}
      </div>
      <p className="mt-5 text-center text-sm text-zinc-300">
        Already a member?{' '}
        <Link href={destination ? '/login?redirect=' + encodeURIComponent(destination) : '/login'} className="inline-flex min-h-11 items-center px-1 font-semibold text-accent-light hover:underline">Log in</Link>
      </p>
    </section>
  );
}
