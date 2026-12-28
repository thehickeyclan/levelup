'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ListingDMButton({
  listingId,
  questionId,
  compact = false,
}: {
  listingId: string;
  questionId?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function open() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch('/api/guild/messages/threads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId, questionId }),
      });
      if (!res.ok) throw new Error();
      const { id } = await res.json();
      if (!id) throw new Error();
      router.push('/messages?filter=market&thread=' + encodeURIComponent(id));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void open()}
        disabled={busy}
        className={cn(
          'flex min-h-11 items-center justify-center gap-1.5 font-semibold disabled:opacity-50',
          compact ? 'text-xs text-accent' : 'w-full rounded-xl border border-accent text-sm text-accent',
        )}
      >
        <LockKeyhole className="h-4 w-4" aria-hidden />
        {busy ? 'Opening…' : questionId ? 'Reply privately' : 'DM seller'}
      </button>
      {failed && (
        <p role="alert" className="text-xs text-muted-foreground">
          DM unavailable. Nothing was posted.
        </p>
      )}
    </div>
  );
}
