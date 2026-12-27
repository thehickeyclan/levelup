'use client';
import Link from 'next/link';
import { guildAppUrl } from '@/components/home/guild-app';
export function CoachesStickyCta() {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-2 border-t border-accent/40 bg-black pb-[env(safe-area-inset-bottom)] text-sm font-bold md:hidden"
      aria-label="Coach shortcuts"
    >
      <Link className="flex min-h-14 items-center justify-center text-white" href="/signup/coach">
        Coach signup
      </Link>
      <a className="flex min-h-14 items-center justify-center bg-[#dbb570] text-black" href={guildAppUrl}>
        Get the app
      </a>
    </nav>
  );
}
