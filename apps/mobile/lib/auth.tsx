import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { coachMode } from './entry-route';
import { createEntrySession, restoredPreview, type PreviewMode, type EntrySession } from './entry-session';
import { registerForPushNotifications, unregisterPushToken } from './push';
import { clearSelectedCoach, getSelectedCoach, saveSelectedCoach } from './coach-preview';

export type AppRole = 'parent' | 'coach' | 'admin' | 'youth_wrestler' | string;

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  role: AppRole | null;
  /** Effective UI mode — coach when role is coach, or when preview is on. */
  isCoachView: boolean;
  previewCoachView: boolean;
  setPreviewCoachView: (on: boolean) => void;
  /** Coach/admin only: browse the app as a parent (mirrors web view-as). */
  previewParentView: boolean;
  setPreviewParentView: (on: boolean) => void;
  /** Testing only: browse the family side with athlete-specific copy and milestones. */
  previewAthleteView: boolean;
  setPreviewAthleteView: (on: boolean) => void;
  selectedCoachId: string | null;
  selectedCoachName: string | null;
  selectCoach: (id: string, name: string) => Promise<void>;
  clearCoachSelection: () => Promise<void>;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<AppRole | null>;
  signOut: () => Promise<void>;
};

// Legacy preview flags were not tied to an account. Do not restore them for another user.
const PREVIEW_KEY = 'guild.accountPreview';
const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchRole(userId: string): Promise<AppRole | null> {
  const { data } = await supabase.from('users').select('role').eq('id', userId).maybeSingle();
  return (data?.role as AppRole | undefined) ?? null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [{ session, role, loading }, setIdentity] = useState<EntrySession<Session>>({ session: null, role: null, loading: true });
  const [preview, setPreview] = useState<PreviewMode | null>(null);
  const [selectedCoachId, setSelectedCoachId] = useState<string | null>(null);
  const [selectedCoachName, setSelectedCoachName] = useState<string | null>(null);
  const resolver = useRef<ReturnType<typeof createEntrySession<Session>> | null>(null);
  if (!resolver.current) resolver.current = createEntrySession(fetchRole, setIdentity);
  const entry = resolver.current;
  const previewCoachView = preview === 'coach';
  const previewParentView = preview === 'parent';
  const previewAthleteView = preview === 'athlete';

  function clearPreview() {
    setPreview(null);
    setSelectedCoachId(null);
    setSelectedCoachName(null);
  }
  function changePreview(mode: PreviewMode, on: boolean) {
    const owner = entry.current().session?.user.id;
    if (!owner) return;
    setPreview(previous => on ? mode : previous === mode ? null : previous);
    const write = on ? AsyncStorage.setItem(PREVIEW_KEY, JSON.stringify({ owner, mode }))
      : AsyncStorage.removeItem(PREVIEW_KEY);
    void write.catch(() => {});
  }

  useEffect(() => {
    let mounted = true;
    let eventVersion = 0;
    // A later auth event wins over a slower cold-start storage/session read.
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!mounted || event === 'INITIAL_SESSION') return;
      eventVersion++;
      const previous = entry.current().session?.user.id;
      if (previous !== next?.user.id) clearPreview();
      void entry.accept(next, event === 'USER_UPDATED');
      if (next?.user && previous !== next.user.id) void registerForPushNotifications().catch(() => {});
    });
    const initialVersion = eventVersion;
    void (async () => {
      const [sessionResult, raw, selectedCoach] = await Promise.all([
        supabase.auth.getSession().catch(() => null),
        AsyncStorage.getItem(PREVIEW_KEY).catch(() => null),
        getSelectedCoach().catch(() => ({ id: null, name: null })),
      ]);
      if (!mounted || initialVersion !== eventVersion) return;
      const next = sessionResult && !sessionResult.error ? sessionResult.data.session : null;
      const mode = restoredPreview(raw, next?.user.id);
      setPreview(mode);
      const restoring = entry.accept(next);
      if (next?.user) void registerForPushNotifications().catch(() => {});
      const restoredRole = await restoring;
      if (mounted && restoredRole === 'admin' && next?.user.id === entry.current().session?.user.id) {
        setSelectedCoachId(selectedCoach.id);
        setSelectedCoachName(selectedCoach.name);
      }
    })();

    return () => {
      mounted = false;
      entry.invalidate();
      sub.subscription.unsubscribe();
    };
  }, [entry]);

  const value = useMemo<AuthContextValue>(() => {
    return {
      session,
      user: session?.user ?? null,
      role,
      isCoachView: !!session && !loading && coachMode(role, previewCoachView, previewParentView, previewAthleteView),
      previewCoachView,
      setPreviewCoachView: (on: boolean) => changePreview('coach', on),
      previewParentView,
      setPreviewParentView: (on: boolean) => changePreview('parent', on),
      previewAthleteView,
      setPreviewAthleteView: (on: boolean) => changePreview('athlete', on),
      selectedCoachId,
      selectedCoachName,
      async selectCoach(id, name) {
        await saveSelectedCoach(id, name);
        setSelectedCoachId(id);
        setSelectedCoachName(name);
      },
      async clearCoachSelection() {
        await clearSelectedCoach();
        setSelectedCoachId(null);
        setSelectedCoachName(null);
      },
      loading,
      async signIn(email, password) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (!data.session) throw new Error('Sign in to continue.');
        clearPreview();
        void AsyncStorage.removeItem(PREVIEW_KEY).catch(() => {});
        void clearSelectedCoach().catch(() => {});
        const nextRole = await entry.accept(data.session, true);
        if (entry.current().session?.user.id !== data.session.user.id) throw new Error('Session changed. Sign in again.');
        // Notification permission or a token failure must not strand a successful login.
        return nextRole;
      },
      async signOut() {
        await unregisterPushToken();
        await clearSelectedCoach();
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        clearPreview();
        void AsyncStorage.removeItem(PREVIEW_KEY).catch(() => {});
        await entry.accept(null);
      },
    };
  }, [
    session,
    role,
    previewCoachView,
    previewParentView,
    previewAthleteView,
    selectedCoachId,
    selectedCoachName,
    loading,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
