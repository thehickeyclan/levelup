'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/use-auth';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function InviteParent() {
  const { user, loading, userRole } = useAuth();
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const key = 'guild-parent-invitation';
    const value = location.hash.slice(1);
    if (value.length === 36) {
      sessionStorage.setItem(key, value);
      history.replaceState(null, '', '/invite-parent');
    }
    setToken(location.search ? '' : sessionStorage.getItem(key) || '');
  }, []);
  async function accept() {
    if (busy || !token || code.length !== 12) return;
    setBusy(true);
    try {
      const r = await fetch('/api/invite-parent/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, code, accept: true }),
      });
      if (!r.ok) throw Error();
      sessionStorage.removeItem('guild-parent-invitation');
      router.replace('/my-wrestlers');
      router.refresh();
    } catch {
      setError('Check the code and invited email, or ask for a new link.');
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-md space-y-5 px-5 py-10">
      <h1 className="text-2xl font-bold">Join a family</h1>
      {loading || token === null ? (
        <p>Checking your account…</p>
      ) : !token ? (
        <p>Ask the primary parent for a new invitation.</p>
      ) : !user ? (
        <>
          <p>Use the email the primary parent invited.</p>
          <Link className="block py-3 text-accent" href="/login?redirect=/invite-parent">
            Sign in
          </Link>
          <Link className="block py-3 text-accent" href="/signup?redirect=/invite-parent">
            Create a parent account
          </Link>
        </>
      ) : userRole !== 'parent' ? (
        <p>Sign in with a parent account.</p>
      ) : (
        <>
          <p>
            Signed in as {user.email}. Accept only if you are the invited parent or legal guardian. You can
            edit training details and book sessions. The primary parent can see your email and remove access.
          </p>
          <label className="block">
            Ask the primary parent for the 12-digit code by phone or in person.
            <input
              aria-label="Family code"
              inputMode="numeric"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 12))}
              className="mt-2 block min-h-12 w-full rounded-lg border bg-background px-3 text-base"
            />
          </label>
          <button
            className="min-h-12 w-full rounded-xl bg-accent font-bold text-black disabled:opacity-50"
            disabled={busy || code.length !== 12}
            onClick={accept}
          >
            Accept family invitation
          </button>
          <Link
            className="block py-3 text-center"
            onClick={() => sessionStorage.removeItem('guild-parent-invitation')}
            href="/training"
          >
            Cancel
          </Link>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
