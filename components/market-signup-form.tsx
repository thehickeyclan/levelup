'use client';

import { SignupAgeScreen } from '@/components/signup-age-screen';
import { type BirthInput } from '@/apps/mobile/lib/signup-age';
import { localReturn } from '@/lib/auth/guest-navigation';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useTenant } from '@/components/theme-provider';

export function MarketSignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tenant = useTenant();
  const supabase = createClient(tenant.slug);

  const safeRedirect = localReturn(searchParams?.get('redirect')) ?? '/market';

  const [birth, setBirth] = useState<BirthInput | null>(null);
  const [phone, setPhone] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Referral links (?ref=) still attribute, same storage as the main signup.
  useEffect(() => {
    const ref = searchParams?.get('ref')?.trim();
    if (ref) {
      try {
        window.localStorage.setItem('guild_referral_code', ref);
      } catch {
        /* ignore */
      }
    }
  }, [searchParams]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let referralCode: string | undefined;
      try {
        referralCode = window.localStorage.getItem('guild_referral_code')?.trim() || undefined;
      } catch {
        /* ignore */
      }
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'market',
          birth,
          phone: phone.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          password,
          ...(referralCode ? { referralCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not create your account');
        return;
      }
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authError) {
        router.push('/login?message=signup_success&redirect=' + encodeURIComponent(safeRedirect));
        return;
      }
      window.location.assign(safeRedirect);
    } catch {
      setError('Could not create your account — try again.');
    } finally {
      setLoading(false);
    }
  }

  if (!birth) return <SignupAgeScreen onContinue={setBirth} />;

  return (
    <section className="bg-black flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-accent text-center">
          The Guild
        </p>
        <h1 className="font-serif text-3xl text-white text-center mt-2">
          Create your account
        </h1>
        <p className="text-sm text-zinc-400 text-center mt-2">
          Save pairs, list shoes and find training.
        </p>

        <div className="mt-6" />
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name" aria-label="First name"
              autoComplete="given-name"
              className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-3 text-sm text-white placeholder:text-zinc-500"
            />
            <input
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last name" aria-label="Last name"
              autoComplete="family-name"
              className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-3 text-sm text-white placeholder:text-zinc-500"
            />
          </div>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email" aria-label="Email"
            autoComplete="email"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-3 text-sm text-white placeholder:text-zinc-500"
          />
          <input required type="tel" autoComplete="tel" value={phone}
            onChange={e => setPhone(e.target.value)} placeholder="Cell phone" aria-label="Cell phone"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-3 text-sm text-white placeholder:text-zinc-500" />
          <input
            required
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (8+ characters)" aria-label="Password (8+ characters)"
            autoComplete="new-password"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-3 text-sm text-white placeholder:text-zinc-500"
          />
          {error ? <p className="text-sm text-red-400">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-accent py-3 font-semibold text-black hover:bg-accent/90 transition-colors disabled:opacity-60"
          >
            {loading ? 'Creating your account…' : 'Create free account'}
          </button>
        </form>

        <p className="text-xs text-zinc-500 text-center mt-4">
          You can add training details when you book.
        </p>
        <p className="text-sm text-zinc-400 text-center mt-6">
          Already a member?{' '}
          <Link href={`/login?redirect=${encodeURIComponent(safeRedirect)}`} className="text-accent hover:underline">
            Sign in
          </Link>
        </p>
        <p className="text-xs text-zinc-500 text-center mt-4">
          By creating an account you agree to the{' '}
          <Link href="/terms" className="underline">Terms</Link> and{' '}
          <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </div>
    </section>
  );
}
