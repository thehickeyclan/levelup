import { Suspense } from 'react';
import { MarketSignupForm } from '@/components/market-signup-form';

export default function MarketSignupPage() {
  return (
    <Suspense fallback={null}>
      <div className="theme-market guild-auth-page min-h-[70vh]"><MarketSignupForm /></div>
    </Suspense>
  );
}
