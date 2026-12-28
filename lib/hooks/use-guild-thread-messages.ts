'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useTenant } from '@/components/theme-provider';
import { safeRealtimeSubscribe } from '@/lib/supabase/realtime-safe';
import type { GuildMessageRow } from '@/lib/guild-messaging';

export function useGuildThreadMessages(threadId: string, currentUserId: string) {
  const tenant = useTenant();
  const supabase = useMemo(() => createClient(tenant.slug), [tenant.slug]);
  const [deal, setDeal] = useState<import('@/apps/mobile/lib/negotiation').Deal | null>(null);
  const [messages, setMessages] = useState<GuildMessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const markRead = useCallback(async () => {
    if (!threadId || !currentUserId) return;
    try {
      await fetch(`/api/guild/messages/threads/${threadId}/read`, { method: 'POST' });
    } catch {
      /* ignore */
    }
  }, [threadId, currentUserId]);

  const fetchMessages = useCallback(async () => {
    if (!threadId) return;
    setError(null);
    try {
      const res = await fetch(`/api/guild/messages/threads/${threadId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load messages');
      setDeal(data.deal ?? null);
      setMessages((data.messages ?? []).filter((m: GuildMessageRow) => m.thread_id === threadId));
      void markRead();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load messages');
      setDeal(null);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [threadId, markRead]);

  useEffect(() => {
    if (!threadId) return;
    setLoading(true);
    void fetchMessages();
  }, [threadId, fetchMessages]);

  useEffect(() => {
    if (!threadId) return;

    const channel = safeRealtimeSubscribe(supabase, `guild_thread_${threadId}`, (ch) =>
      ch.on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'guild_messages',
          filter: `thread_id=eq.${threadId}`,
        },
        async (payload) => {
          const row = payload.new as GuildMessageRow;
          if (row.thread_id !== threadId) return;
          const createdAt =
            typeof row.created_at === 'string' && row.created_at ? row.created_at : new Date().toISOString();
          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            return [
              ...prev,
              {
                id: row.id,
                thread_id: row.thread_id,
                sender_id: row.sender_id,
                body: row.body,
                read_by: row.read_by ?? [],
                created_at: createdAt,
                sender_name: row.sender_id === currentUserId ? 'You' : 'Member',
              },
            ];
          });
          void fetch(`/api/guild/messages/threads/${threadId}`)
            .then((r) => r.json())
            .then((d) => {
              if (d.messages)
                setMessages(d.messages.filter((m: GuildMessageRow) => m.thread_id === threadId));
            })
            .catch(() => {});
          void markRead();
        },
      ),
    );

    return () => {
      if (channel) void supabase.removeChannel(channel);
    };
  }, [threadId, supabase, currentUserId, markRead]);

  return { deal, messages, loading, error, refresh: fetchMessages, markRead };
}
