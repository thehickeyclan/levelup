'use client';
import { useState } from 'react';
import {
  checkHandle,
  handleRules,
  handleReview,
  handleGuidance,
  type HandleEditorState,
  type HandleAction,
} from '@/apps/mobile/lib/storefront-handle';

export function StorefrontHandle({ editor, reload }: { editor: HandleEditorState; reload: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checked = checkHandle(value);
  async function send(command: HandleAction) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await fetch('/api/market/handle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
      if (!result.ok) {
        setError((await result.json()).error || 'Please try again.');
        return;
      }
      setValue('');
      reload();
    } catch {
      setError('Could not reach Guild. Refresh before trying again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded-2xl border border-white/15 bg-zinc-950 px-4">
      <summary className="cursor-pointer py-4 font-semibold text-accent-light">
        {editor.pending ? 'Handle under review' : 'Edit storefront handle'}
      </summary>
      <div className="space-y-3 pb-4 text-sm">
        {editor.pending ? (
          <>
            <p className="break-all">
              @{editor.pending.handle} is waiting for review. Your public name hasn’t changed.
            </p>
            <button
              className="min-h-11 text-accent-light underline"
              disabled={busy}
              onClick={() => send({ action: 'cancel', id: editor.pending!.id })}
            >
              Cancel request
            </button>
          </>
        ) : (
          <>
            {editor.declined && (
              <p>That name wasn’t approved or was removed. Choose a different nickname.</p>
            )}
            {editor.canRequest && (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!checked.error) void send({ action: 'request', handle: checked.handle });
                }}
              >
                <label htmlFor="store-handle" className="font-semibold">
                  Public handle
                </label>
                <div className="flex items-center rounded-xl border border-white/30 px-3 focus-within:border-[#dbb570]">
                  <span aria-hidden>@</span>
                  <input
                    className="h-12 w-full min-w-0 bg-transparent text-base focus:outline-none"
                    id="store-handle"
                    placeholder="mattempo"
                    autoCorrect="off"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-describedby="handle-hint handle-error"
                    value={value}
                    onChange={(e) => {
                      setValue(e.target.value);
                      setError('');
                    }}
                  />
                </div>
                <p className="text-zinc-300" id="handle-hint">
                  {handleRules} {handleGuidance}
                </p>
                <p className="text-zinc-300">{handleReview}</p>
                {value && !checked.error && (
                  <p className="break-words text-accent-light">
                    wrestlingguild.com/market/s/
                    <wbr />
                    {checked.handle}
                  </p>
                )}
                <button
                  className="min-h-12 w-full rounded-xl bg-[#dbb570] font-bold text-black disabled:opacity-50"
                  disabled={busy || !!checked.error || checked.handle === editor.active?.handle}
                >
                  Request handle
                </button>
              </form>
            )}
            {editor.active && (
              <button
                className="min-h-11 break-all text-accent-light underline"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      'Restore ' +
                        editor.fallback +
                        '? The old link will still work, but you can’t claim that name again.',
                    )
                  )
                    void send({ action: 'reset', id: editor.active!.id });
                }}
              >
                Restore {editor.fallback}
              </button>
            )}
          </>
        )}
        <p role="status" id="handle-error" className="text-amber-200">
          {error || (value && checked.error !== handleRules && checked.error)}
        </p>
      </div>
    </details>
  );
}
