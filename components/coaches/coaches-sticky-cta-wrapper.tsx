'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/use-auth';
import { useMobileBottomNavVisible } from '@/lib/mobile-bottom-nav';
import { CoachesStickyCta } from '@/components/coaches/coaches-sticky-cta';

/** Sticky Apply bar when mobile has no bottom nav (logged-out / coach visitors). */
export function CoachesStickyCtaWrapper() {
  const { loading } = useAuth();
  const bottomNavVisible = useMobileBottomNavVisible();

  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    const hero = document.querySelector('[data-guild-hero]');
    if (!hero || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      ([entry]) => setPastHero(entry.boundingClientRect.bottom < 70),
      { rootMargin: '-70px 0px 0px 0px' },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);
  if (loading || bottomNavVisible || !pastHero) return null;

  return <CoachesStickyCta />;
}
