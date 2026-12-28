import { signupAge } from '@/apps/mobile/lib/signup-age';

export function signupEligibility(role: unknown, birth: unknown, now = new Date()) {
  const age = signupAge(birth, now);
  if (age === 'invalid' || age === 'day-needed') {
    return { error: 'Enter your birth details. If you use the app, update it or sign up on the website.' } as const;
  }
  if (age === 'child') return { error: 'Ask a parent or guardian to manage your account.' } as const;
  if (age === 'teen' && role !== 'market' && role !== 'youth_wrestler') {
    return { error: 'Use your own Market account or ask a parent or guardian for help.' } as const;
  }
  // 'market' is an intent, never a new database role. Ignore client age flags.
  return { role: role === 'market' ? (age === 'teen' ? 'youth_wrestler' : 'parent') : String(role) } as const;
}
