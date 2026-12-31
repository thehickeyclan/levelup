import Link from 'next/link';
import { guestLinks } from '@/lib/auth/guest-navigation';
import { guildCompactHeaderRoute } from '@/lib/guild-mobile-nav';
import { GUILD_RECRUITING_PUBLIC } from '@/lib/guild-recruiting';

export function GuestNavigation({ pathname, params }: {
  pathname: string;
  params: Pick<URLSearchParams, 'get'>;
}) {
  const { signupHref, loginHref } = guestLinks(pathname, params);
  const coachSignup = signupHref === '/signup/coach';
  const actionStyle = coachSignup
    ? 'border border-accent/60 text-accent-light hover:bg-accent/10'
    : 'bg-[#dbb570] text-black hover:bg-[#ebc989]';
  const compact = guildCompactHeaderRoute(pathname);
  const sections = [
    { href: '/', name: 'Home', current: pathname === '/' },
    { href: '/market', name: 'Market', current: pathname.startsWith('/market') },
    { href: '/training', name: 'Training', current: pathname === '/training' || pathname.startsWith('/athlete/') },
    { href: '/coaches', name: 'Coaches', current: pathname === '/coaches' || pathname === '/signup/coach' },
  ];
  if (GUILD_RECRUITING_PUBLIC) sections.push({ href: '/recruit', name: 'Recruiting', current: pathname === '/recruit' });

  return (
    <nav aria-label="Main" className="contents flex-1 items-center justify-end gap-2 text-sm font-semibold md:flex md:gap-5 lg:gap-7 lg:text-base">
      <div className={`col-span-3 row-start-2 ${compact ? 'hidden md:flex' : 'flex'} border-t border-accent/20 bg-primary md:gap-5 md:border-0 lg:gap-7`}>
        {sections.map(({ href, name, current }) => (
          <Link key={href} href={href} aria-current={current ? 'location' : undefined}
            className="grid min-h-11 flex-1 place-items-center border-b-2 border-transparent text-white/90 hover:text-accent-light aria-[current=location]:border-accent aria-[current=location]:text-accent-light md:border-0">
            {name}
          </Link>
        ))}
      </div>
      <Link href={loginHref} className="guild-guest-auth grid min-h-11 place-items-center px-1 text-sm hover:text-accent-light lg:text-base">Sign in</Link>
      {pathname !== '/signup/coach' && (
        <Link href={signupHref} className={`guild-guest-auth grid min-h-11 place-items-center whitespace-nowrap rounded-lg px-3 text-xs font-bold min-[375px]:px-4 min-[375px]:text-sm lg:text-base ${actionStyle}`}>
          {coachSignup ? 'Create coach account' : <><span className="md:hidden">Join free</span><span className="hidden md:inline">Create Free Account</span></>}
        </Link>
      )}
    </nav>
  );
}
