// UI session resolution only. Server authentication and authorization remain unchanged.
export type EntrySession<S> = { session: S | null; role: string | null; loading: boolean };
type Identified = { user: { id: string } };

export function createEntrySession<S extends Identified>(
  readRole: (id: string) => Promise<string | null>,
  publish: (state: EntrySession<S>) => void,
) {
  let state: EntrySession<S> = { session: null, role: null, loading: true };
  let version = 0;
  let pending: Promise<string | null> | null = null;
  const update = (next: EntrySession<S>) => { state = next; publish(next); };

  function accept(session: S | null, refresh = false): Promise<string | null> {
    const owner = session?.user.id;
    const same = owner === state.session?.user.id;
    if (!owner) {
      version++;
      pending = null;
      update({ session: null, role: null, loading: false });
      return Promise.resolve(null);
    }
    if (same && pending) {
      update({ ...state, session });
      return pending;
    }
    if (same && !refresh && !state.loading) {
      update({ ...state, session });
      return Promise.resolve(state.role);
    }
    const revision = ++version;
    update({ session, role: same ? state.role : null, loading: !same || state.loading });
    pending = Promise.resolve().then(() => readRole(owner)).catch(() => null).then(role => {
      if (revision !== version) return null;
      update({ ...state, role, loading: false });
      pending = null;
      return role;
    });
    return pending;
  }

  return { accept, current: () => state, invalidate: () => { version++; pending = null; } };
}

export type PreviewMode = 'coach' | 'parent' | 'athlete';
export function restoredPreview(raw: string | null, owner: string | undefined): PreviewMode | null {
  if (!raw || !owner) return null;
  try {
    const data = JSON.parse(raw);
    return data?.owner === owner && ['coach', 'parent', 'athlete'].includes(data.mode) ? data.mode : null;
  } catch { return null; }
}
