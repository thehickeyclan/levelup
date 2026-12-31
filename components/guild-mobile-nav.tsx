'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Home, Store, Dumbbell, MessageCircle, UserRound, Menu } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { guestLinks } from '@/lib/auth/guest-navigation';
import { guildHubActive } from '@/lib/guild-mobile-nav';
import { useCart } from '@/lib/cart-context';
import { useInboxUnreadCount } from '@/lib/hooks/use-inbox-unread-count';
import './guild-mobile-shell.css';
import { MarketAppearanceControl } from './market/market-appearance-control';
import { marketAppearanceRoute } from '@/lib/market/appearance';

export function GuildMobileNav({ signedIn }: { signedIn: boolean }) {
  const path = usePathname(), params = useSearchParams();
  const [open, setOpen] = useState(false);
  const { count } = useCart();
  const [unread] = useInboxUnreadCount(signedIn);
  const { loginHref, signupHref } = guestLinks(path, params);
  const tab = guildHubActive(path);
  const tabClass = 'relative flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold touch-manipulation text-zinc-300 aria-[current=page]:text-[#dbb570]';
  const entries = [ { key: 'home', label: 'Home', href: '/', icon: Home }, { key: 'market', label: 'Market', href: '/market', icon: Store }, { key: 'train', label: 'Train', href: '/training', icon: Dumbbell } ];
  const links = signedIn ? [ ['/market/my-listings','My Vault'], ['/market/collect','Saved & Wanted'], ['/market/offers','Offers'], ['/market/orders','Orders'], ['/training?tab=mine','My training'], ['/cart', `Training cart${count ? ` (${count})` : ''}`], ['/activity','Activity'], ['/notifications','Notifications'], ['/account','Account'], ['/coaches','For coaches'] ] : [[signupHref,'Create free account'],[loginHref,'Sign in'],['/coaches','For coaches'],['/market/help','Market help']];
  return <>
    <nav aria-label="Guild app navigation" className={`guild-app-nav fixed inset-x-0 bottom-0 z-40 flex border-t border-white/15 bg-[#101010] md:hidden ${marketAppearanceRoute(path) ? 'guild-market-chrome' : ''}`}>
      {entries.map(({key,label,href,icon:Icon}) => <Link key={key} href={href} aria-current={tab === key ? 'page' : undefined} className={tabClass}><Icon size={22} aria-hidden/><span>{label}</span></Link>)}
      {signedIn && <Link href="/messages" className={tabClass} aria-label={unread ? `Inbox, ${unread} unread` : 'Inbox'}><span className="relative"><MessageCircle size={22} aria-hidden/>{unread > 0 && <span className="absolute -right-2 -top-1 rounded-full bg-accent px-1 text-[9px] text-black">{unread > 99 ? '99+' : unread}</span>}</span><span>Inbox</span></Link>}
      <button type="button" className={tabClass} onClick={() => setOpen(true)}>{signedIn ? <Menu size={22} aria-hidden/> : <UserRound size={22} aria-hidden/>}<span>{signedIn ? 'More' : 'Account'}</span></button>
    </nav>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className={`bottom-0 left-0 right-0 top-auto w-full max-w-none translate-x-0 translate-y-0 rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))] bg-[#151515] sm:rounded-t-2xl ${marketAppearanceRoute(path) ? 'guild-market-chrome' : ''}`}><DialogHeader><DialogTitle>{signedIn ? 'Your Guild' : 'Your account'}</DialogTitle></DialogHeader><MarketAppearanceControl /><div className="grid grid-cols-2 gap-2">{links.map(([href,label]) => <Link onClick={() => setOpen(false)} key={href} href={href} className="min-h-12 rounded-xl border border-white/15 px-3 py-3 text-sm font-semibold text-white">{label}</Link>)}</div></DialogContent></Dialog>
  </>;
}
