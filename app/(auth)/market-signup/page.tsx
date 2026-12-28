import { Suspense } from 'react';
import { MarketSignupForm } from '@/components/market-signup-form';

export default function MarketSignupPage() {
  return (
    <Suspense fallback={null}>
      <MarketSignupForm />
    </Suspense>
  );
}
