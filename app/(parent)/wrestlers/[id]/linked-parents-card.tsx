'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
type ParentRow = { parentId: string; email: string; isPrimary: boolean };
export function LinkedParentsCard({
  youthWrestlerId,
  isPrimary,
}: {
  youthWrestlerId: string;
  isPrimary: boolean;
}) {
  const router = useRouter();
  const url = '/api/youth-wrestlers/' + youthWrestlerId + '/parents';
  const [parents, setParents] = useState<ParentRow[]>([]);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    void fetch(url)
      .then(async (r) => {
        if (r.ok) setParents((await r.json()).parents);
      })
      .catch(() => setNotice('Could not load family access.'));
  }, [url]);
  async function update(method: 'POST' | 'DELETE', target?: string) {
    if (busy) return;
    if (
      method === 'DELETE' &&
      !window.confirm(target || !isPrimary ? 'Remove family access?' : 'Cancel the current invitation?')
    )
      return;
    setBusy(true);
    setNotice('');
    try {
      const res = await fetch(url + (target ? '?parentId=' + encodeURIComponent(target) : ''), {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ email }) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || 'Please try again.');
      if (method === 'POST') {
        setLink(data.url);
        setCode(data.code.match(/.{4}/g).join(' '));
        setNotice('Share privately with the invited adult. This link expires in 24 hours.');
      } else if (!isPrimary) {
        router.replace('/my-wrestlers');
        router.refresh();
      } else {
        setLink('');
        setParents((rows) => rows.filter((row) => row.parentId !== target));
        setNotice('Access updated. Any outstanding invitation was canceled.');
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-6 space-y-3 rounded-xl border p-4 text-sm">
      <h2 className="text-lg font-bold">Family access</h2>
      {parents.map((row) => (
        <div key={row.parentId} className="flex flex-wrap items-center justify-between gap-2 break-all">
          <span>{row.email}</span>
          {row.isPrimary ? (
            'Primary'
          ) : isPrimary ? (
            <button
              disabled={busy}
              className="min-h-11 text-accent"
              onClick={() => update('DELETE', row.parentId)}
            >
              Remove access
            </button>
          ) : null}
        </div>
      ))}
      {isPrimary ? (
        <details>
          <summary className="cursor-pointer py-3 font-semibold text-accent">
            Invite a parent or guardian
          </summary>
          <p>
            The invited adult can see and edit training details and book sessions. Creating a new link cancels
            the previous one.
          </p>
          <label className="mt-3 block">
            Other guardian’s email
            <input
              className="mt-1 block min-h-12 w-full rounded-lg border bg-background px-3 text-base"
              type="email"
              disabled={busy}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setLink('');
                setNotice('');
              }}
            />
          </label>
          <button
            className="min-h-12 font-bold text-accent"
            disabled={!email.trim() || busy}
            onClick={() => update('POST')}
          >
            Create private link
          </button>
          {link && (
            <>
              <input
                className="block min-h-12 w-full bg-background"
                aria-label="Private invitation"
                readOnly
                value={link}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="block min-h-12 text-accent"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setNotice('Link copied. Send it privately.');
                  } catch {
                    setNotice('Select and copy the private link above.');
                  }
                }}
              >
                Copy link
              </button>
              <p>Tell the guardian this code by phone or in person. Never send it with the link.</p>
              <strong className="block text-xl tabular-nums">{code}</strong>
            </>
          )}
          <button className="block min-h-11" disabled={busy} onClick={() => update('DELETE')}>
            Cancel outstanding invitation
          </button>
        </details>
      ) : (
        <button className="min-h-11" disabled={busy} onClick={() => update('DELETE')}>
          Remove my access
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
