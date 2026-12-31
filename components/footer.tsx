'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTenant } from './theme-provider';
import { useAuth } from '@/lib/auth/use-auth';
import { Instagram } from 'lucide-react';
import { MarketAppearanceControl } from './market/market-appearance-control';
import { marketAppearanceRoute } from '@/lib/market/appearance';
import { guildHubRoute } from '@/lib/guild-mobile-nav';
import { GUILD_RECRUITING_PUBLIC, GUILD_VENTURES_FOOTER_LINE } from '@/lib/guild-recruiting';

export function Footer() {
  const tenant = useTenant();
  const { effectiveRole, userRole, loading, user } = useAuth();

  const pathname = usePathname();
  if (pathname === '/market/giveaway') return null;
  const marketLinks = pathname === '/' || pathname === '/market' || pathname.startsWith('/market/');

  /** Logged-in coaches were hitting /earnings (marketing) instead of payouts. */
  const wrestlerCoachesEarningsHref =
    !loading && !!user && effectiveRole === 'coach' ? '/coach-earnings' : '/coaches#plans';
  const wrestlerCoachesEarningsLabel =
    !loading && !!user && effectiveRole === 'coach' ? 'Your payouts' : 'Fees and upcoming plans';

  return (
    <footer className={`bg-primary text-white py-12 mt-auto border-t border-accent/20 ${marketAppearanceRoute(pathname) ? 'guild-market-chrome' : ''} ${guildHubRoute(pathname) && userRole !== 'admin' && effectiveRole !== 'coach' ? 'guild-hub-footer' : ''}`}>
      <div className="container mx-auto px-4">
        {marketAppearanceRoute(pathname) && <div className="mb-6 max-w-md"><MarketAppearanceControl /></div>}
        <div className={marketLinks ? 'grid grid-cols-2 gap-5 mb-6 md:grid-cols-4' : 'grid grid-cols-1 md:grid-cols-4 gap-8 mb-8'}>
          {marketLinks ? (
            <nav aria-label="Guild Market">
              <h4 className="mb-4 text-lg font-semibold text-accent">Guild Market</h4>
              <Link className="flex min-h-11 items-center text-sm text-white/80 hover:text-accent" href="/market">Shop all shoes</Link>
              <Link className="flex min-h-11 items-center text-sm text-white/80 hover:text-accent" href="/market?type=buy">Buy now</Link>
              <Link className="flex min-h-11 items-center text-sm text-white/80 hover:text-accent" href="/market?type=trade">Trades</Link>
              <Link className="flex min-h-11 items-center text-sm text-white/80 hover:text-accent" href="/market?type=offer">Open to offers</Link>
              <Link className="flex min-h-11 items-center text-sm text-white/80 hover:text-accent" href="/market/listing/new">List a pair</Link>
            </nav>
          ) : (
            <div className="md:col-span-1">
              <div className="mb-4">
                <h3 className="text-3xl font-serif font-bold text-accent">
                  THE GUILD
                </h3>
                <div className="h-1 w-16 bg-accent mt-2" />
              </div>
              <p className="text-white/80 text-sm mb-2">
                Connecting Division I programs to the wrestling community.
              </p>
              <p className="text-white/60 text-sm">{tenant.tagline}</p>
            </div>
          )}
          <div>
            <h4 className="font-semibold text-lg mb-4 text-accent">
              For Parents
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/training?tab=coaches"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  Browse Coaches
                </Link>
              </li>
              <li>
                <Link
                  href="/how-it-works"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  How It Works
                </Link>
              </li>
              <li>
                <Link
                  href="/pricing"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  Pricing
                </Link>
              </li>
              <li>
                <Link
                  href="/faqs"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  FAQs
                </Link>
              </li>
              <li>
                <Link
                  href="/tournament-of-champions"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  Tournament of Champions
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-lg mb-4 text-accent">
              For NCAA Wrestlers & Coaches
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/coaches"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  Join The Guild
                </Link>
              </li>
              <li>
                <Link
                  href="/requirements"
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  Requirements
                </Link>
              </li>
              <li>
                <Link
                  href={wrestlerCoachesEarningsHref}
                  className="block py-2.5 text-white/80 hover:text-accent transition-colors min-h-[44px] flex items-center"
                >
                  {wrestlerCoachesEarningsLabel}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-lg mb-4 text-accent">Company</h4>
            <ul className="space-y-2 text-sm mb-6">
              <li>
                <Link
                  href="/about"
                  className="text-white/80 hover:text-accent transition-colors"
                >
                  About The Guild
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="text-white/80 hover:text-accent transition-colors"
                >
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  className="text-white/80 hover:text-accent transition-colors"
                >
                  Privacy
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="text-white/80 hover:text-accent transition-colors"
                >
                  Terms
                </Link>
              </li>
            </ul>
            <div className="text-sm">
              <p className="break-words text-white/80 mb-1">{tenant.supportEmail}</p>
              <p className="text-white/80 mb-1">{tenant.phone}</p>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 pt-6 sm:pt-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
            <p className="text-sm text-white/60">
              © {new Date().getFullYear()} The Guild. Contact:{' '}
              <a href="mailto:info@WrestlingGuild.com" className="text-accent hover:underline">
                info@WrestlingGuild.com
              </a>
              {GUILD_RECRUITING_PUBLIC && (
                <span className="block mt-1">{GUILD_VENTURES_FOOTER_LINE}</span>
              )}
            </p>
            <div className="flex gap-4">
              <a
                href="https://www.instagram.com/WrestlingGuild/"
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 -m-3 text-accent hover:text-accent-hover transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                aria-label="Instagram @WrestlingGuild"
              >
                <Instagram className="w-5 h-5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
