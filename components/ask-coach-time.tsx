'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function AskCoachTime({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  async function open() {
    if (state === 'loading') return;
    setState('loading');
    try {
      const res = await fetch('/api/guild/messages/coach-inquiry', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coachUserId: id, senderMode: 'family' }),
      });
      const data = await res.json();
      if (!res.ok || !data.threadId) throw Error();
      router.push('/messages?thread=' + encodeURIComponent(data.threadId));
    } catch {
      setState('error');
    }
  }
  return <div>
    <button type="button" disabled={state === 'loading'} onClick={open}
      className="min-h-11 text-sm font-semibold text-accent-light underline underline-offset-4">
      {state === 'loading' ? 'Opening messages…' : 'Ask the coach for a time'}
    </button>
    {state === 'error' && <p role="alert">Couldn’t open messages. Try again.</p>}
  </div>;
}
