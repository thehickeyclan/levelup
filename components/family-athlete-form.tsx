'use client';
import { familyReturn } from '@/lib/family-return';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth/use-auth';
import {
  athleteError,
  blankAthlete,
  fromAthlete,
  levels,
  trainingPayload,
  type TrainingAthlete,
} from '@/apps/mobile/lib/family-training';

export function FamilyAthleteForm({ id }: { id?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { userRole } = useAuth();
  const [a, setA] = useState(blankAthlete);
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(!id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState('');
  const locked = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const url = id ? '/api/youth-wrestlers/' + encodeURIComponent(id) : '/api/youth-wrestlers';
  const returnPath = params.get('redirect');
  const destination = familyReturn(returnPath) ? returnPath : id ? '/wrestlers/' + id : '/my-wrestlers';
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setReady(false);
    fetch(url, { signal: controller.signal })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok || !data.youthWrestler) throw Error();
        if (!controller.signal.aborted) {
          setA(fromAthlete(data.youthWrestler));
          setReady(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load this wrestler. Go back and try again.');
      });
    return () => controller.abort();
  }, [id, url]);
  function change(key: keyof TrainingAthlete, value: string) {
    setA((old) => ({ ...old, [key]: value }));
    setError('');
    setDuplicate('');
  }
  function move(next: number) {
    setStep(next);
    setError('');
    setDuplicate('');
    heading.current?.focus();
  }
  async function save(allowDuplicate = false) {
    if (locked.current || !ready) return;
    const issue = athleteError(a, step === 0 ? 0 : undefined);
    if (issue) {
      setError(issue);
      return;
    }
    if (step === 0) {
      move(1);
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await fetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...trainingPayload(a), allowDuplicate }),
      });
      const data = await r.json();
      if (r.status === 409 && data.duplicateOf?.id) {
        setDuplicate(data.duplicateOf.id);
        return;
      }
      if (!r.ok) throw Error(data.error || 'Could not save. Try again.');
      router.replace(destination);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (!id || busy || !window.confirm('Permanently delete this wrestler? This cannot be undone.')) return;
    setBusy(true);
    try {
      const r = await fetch(url, { method: 'DELETE' });
      if (!r.ok) throw Error();
      router.replace('/admin');
    } catch {
      setError('Could not delete this wrestler.');
      setBusy(false);
    }
  }
  function field(
    key: keyof TrainingAthlete,
    label: string,
    inputMode: 'text' | 'numeric' | 'tel' | 'decimal' = 'text',
    placeholder = '',
  ) {
    return (
      <label className="block min-w-0 text-sm font-medium">
        {label}
        <input
          value={a[key]}
          onChange={(e) => change(key, e.target.value)}
          autoComplete="off"
          className="mt-2 block min-h-12 w-full rounded-xl border border-white/20 bg-black px-3 text-base text-white focus:border-accent"
          inputMode={inputMode}
          placeholder={placeholder}
          maxLength={key === 'club' ? 120 : 80}
        />
      </label>
    );
  }
  return (
    <main className="mx-auto max-w-md px-4 py-6 pb-28 text-white">
      <section className="rounded-2xl border border-white/15 bg-zinc-950 p-4 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-accent">Step {step + 1} of 2</p>
        <h1 tabIndex={-1} ref={heading} className="mt-2 text-2xl font-bold focus:outline-none">
          {step ? 'Training details' : id ? 'Edit wrestler' : 'Who’s training?'}
        </h1>
        <p className="mt-1 text-sm text-white/70">
          {step
            ? 'Enter the athlete’s cell number and graduation year.'
            : 'Age, weight and experience help coaches match partners.'}
        </p>
        {ready && (
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={busy} className="space-y-4">
              {step === 0 ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {field('firstName', 'First name')}
                    {field('lastName', 'Last name')}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {field('age', 'Age', 'numeric')}
                    {field('weightClass', 'Weight (lb)', 'decimal')}
                  </div>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">Experience</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {levels.map((level) => (
                        <button
                          type="button"
                          key={level}
                          aria-pressed={a.skillLevel === level}
                          onClick={() => change('skillLevel', level)}
                          className="min-h-12 rounded-xl border border-white/20 text-sm font-medium capitalize aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-accent"
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </>
              ) : (
                <>
                  {field('phone', 'Athlete phone', 'tel')}
                  {field('graduationYear', 'High school graduation year', 'numeric', '2030')}
                  {field('club', 'Club (optional)')}
                </>
              )}
            </fieldset>
            {duplicate && (
              <div role="alert" className="space-y-2 text-sm">
                <p>A wrestler with this name is already in your family.</p>
                <button
                  type="button"
                  className="block min-h-11 text-accent underline"
                  onClick={() => router.replace('/wrestlers/' + duplicate)}
                >
                  View existing wrestler
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="min-h-11 underline"
                  onClick={() => void save(true)}
                >
                  Add a different wrestler with the same name
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}
            {!duplicate && (
              <button
                disabled={busy}
                className="min-h-12 w-full rounded-xl bg-accent font-bold text-black disabled:opacity-50"
              >
                {busy
                  ? 'Saving…'
                  : !step
                    ? 'Continue'
                    : returnPath
                      ? 'Save and continue'
                      : id
                        ? 'Save changes'
                        : 'Add wrestler'}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => (step ? move(0) : router.back())}
              className="min-h-11 w-full text-sm"
            >
              {step ? 'Back' : 'Cancel'}
            </button>
            {id && userRole === 'admin' && (
              <button type="button" className="min-h-11 text-red-300" disabled={busy} onClick={remove}>
                Delete wrestler
              </button>
            )}
          </form>
        )}
        {!ready && (
          <p role="status" className="mt-4">
            {error || 'Loading…'}
          </p>
        )}
      </section>
    </main>
  );
}
