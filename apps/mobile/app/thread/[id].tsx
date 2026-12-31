import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiFetch } from '@/lib/api';
import { hideThread, reportContent } from '@/lib/moderation';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { typography } from '@/lib/theme';
import { useAuth } from '@/lib/auth';
import { notifyInboxUnreadChanged } from '@/lib/use-inbox-unread-realtime';

import { shoeDetails, threadKind } from '@/lib/inbox-display';

type Message = {
  thread_id?: string;
  id: string;
  body?: string | null;
  content?: string | null;
  created_at: string;
  sender_id?: string;
  sender_name?: string;
  read_by?: string[];
};

type ThreadListing = {
  action?: string | null;
  size?: number | null;
  color?: string | null;
  id: string;
  title: string;
  image_url: string | null;
};

/** Session-offer messages carry a web booking link; open it natively instead. */
function sessionIdFromBody(body: string): string | null {
  const match = body.match(/\/sessions\/([0-9a-f]{8}-[0-9a-f-]{27,})/i);
  return match ? match[1] : null;
}

/** Parent session requests end with a [request:format:date:time] token (see request-session.tsx). */
function sessionRequestFromBody(body: string): { format: string; date: string; time: string } | null {
  const match = body.match(/\[request:(private|partner|small_group):(\d{4}-\d{2}-\d{2}):(\d{2}:\d{2})\]/);
  return match ? { format: match[1], date: match[2], time: match[3] } : null;
}

/** The token is machine-readable plumbing — keep it out of the bubble. */
function displayBody(body: string): string {
  return body.replace(/\n?\[request:[^\]]*\]/, '').trim();
}

export default function ThreadScreen() {
  const { id, draft, question } = useLocalSearchParams<{ id: string; draft?: string; question?: string }>();
  return <Conversation key={id} id={id} initialDraft={draft} questionId={question} />;
}

function Conversation({ id, initialDraft, questionId }: { id: string; initialDraft?: string; questionId?: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<string>();
  const [isSeller, setIsSeller] = useState(false);
  const [isGroup, setIsGroup] = useState(false);
  const isInquiry = kind === 'coach_inquiry';
  const isPublic = kind === 'listing_qa';
  const { user, role } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [listing, setListing] = useState<ThreadListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(() =>
    typeof initialDraft === 'string' ? initialDraft.slice(0, 1000) : '',
  );
  const [sending, setSending] = useState(false);
  const [publicComposer, setPublicComposer] = useState(false);
  const sendLock = useRef(false);
  const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  const markRead = useCallback(async () => {
    if (!id) return;
    try {
      await apiFetch(`/api/guild/messages/threads/${id}/read`, { method: 'POST' });
      notifyInboxUnreadChanged();
    } catch {
      // A read receipt should never prevent the conversation from opening.
    }
  }, [id]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{
        messages: Message[];
        thread_type?: string;
        is_public?: boolean;
        is_seller?: boolean;
        is_group?: boolean;
        unread?: number;
        listing?: ThreadListing | null;
      }>(`/api/guild/messages/threads/${id}`);
      const nextMessages = (res.messages ?? []).filter((m) => m.thread_id === id);
      setIsSeller(!!res.is_seller);
      setIsGroup(!!res.is_group);
      setKind(res.is_public ? 'listing_qa' : res.thread_type);
      setListing(res.listing ?? null);
      if ((res.unread ?? 0) > 0 && !firstUnreadId) {
        const firstUnread = nextMessages.find(
          (message) => message.sender_id !== user?.id && !(message.read_by ?? []).includes(user?.id ?? ''),
        );
        if (firstUnread) setFirstUnreadId(firstUnread.id);
      }
      setMessages(nextMessages);
      setError(null);
      void markRead();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load messages');
    } finally {
      setLoading(false);
    }
  }, [firstUnreadId, id, markRead, user?.id]);

  const otherSender = messages.find((m) => m.sender_id && m.sender_id !== user?.id)?.sender_id;
  async function moderateDM(block: boolean) {
    if (!otherSender || !user?.id) return;
    try {
      if (block) {
        await apiFetch('/api/guild/messages/blocks', {
          method: 'POST',
          body: JSON.stringify({ threadId: id, blockedUserId: otherSender }),
        });
        Alert.alert('Blocked', 'Direct messages between you have stopped. You can still report this chat.');
      } else {
        await apiFetch('/api/mobile/report', {
          method: 'POST',
          body: JSON.stringify({ listingDM: true, targetType: 'thread', targetId: id }),
        });
        Alert.alert('Report sent to Guild staff');
      }
    } catch {
      Alert.alert(block ? 'Could not block' : 'Could not send report', 'Please try again.');
    }
  }
  async function openDM(questionId?: string) {
    if (!listing) return;
    try {
      const chat = await apiFetch<{ id: string }>('/api/guild/messages/threads', {
        method: 'POST',
        body: JSON.stringify({ listingId: listing.id, questionId }),
      });
      router.push(`/thread/${chat.id}`);
    } catch {
      Alert.alert('DM unavailable', 'Nothing was posted.');
    }
  }

  const send = useCallback(async () => {
    const body = draft.trim();
    if (!kind || !id || !body || sendLock.current || (isPublic && !publicComposer)) return;
    sendLock.current = true;
    setSending(true);
    setError(null);
    try {
      await apiFetch(`/api/guild/messages/threads/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, deliveryChannel: 'in_app' }),
      });
      setDraft('');
      await load();
      notifyInboxUnreadChanged();
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send message');
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  }, [draft, id, kind, load, isPublic, publicComposer]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel(`thread:${id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'guild_messages',
          filter: `thread_id=eq.${id}`,
        },
        () => {
          void load();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, load]);

  if (loading && messages.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!kind) {
    return (
      <View style={styles.center}>
        <Text style={styles.meta}>Couldn’t open this conversation.</Text>
        <Pressable accessibilityRole="button" style={styles.offerRow} onPress={() => void load()}>
          <Text style={styles.offerRowText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={88}
    >
      {listing ? (
        <Pressable
          style={styles.listingCard}
          onPress={() => router.push(`/listing/${listing.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`View listing ${listing.title}`}
        >
          {listing.image_url ? (
            <Image source={{ uri: listing.image_url }} style={styles.listingImage} />
          ) : (
            <View style={[styles.listingImage, styles.listingImageEmpty]} />
          )}
          <View style={styles.listingCopy}>
            <Text style={styles.listingAbout}>
              {kind ? threadKind({ id, thread_type: kind }) : 'View listing'}
            </Text>
            <Text style={styles.listingTitle} numberOfLines={1}>
              {listing.title}
            </Text>
            {listing.size || listing.color ? (
              <Text style={styles.meta}>{shoeDetails(listing.size, listing.color)}</Text>
            ) : null}
          </View>
          <Text style={styles.listingChevron}>›</Text>
        </Pressable>
      ) : null}
      {kind === 'listing_dm' && listing?.action && !isSeller && (
        <Pressable
          accessibilityRole="button"
          style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44 }}
          onPress={() => router.push(('/make-offer/' + listing.id) as never)}
        >
          <Text style={styles.listingTitle}>{listing.action} →</Text>
        </Pressable>
      )}
      {kind === 'listing_dm' ? (
        otherSender && user?.id ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24 }}>
            <Pressable
              style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() =>
                Alert.alert('Report this chat to Guild staff?', undefined, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Report', onPress: () => void moderateDM(false) },
                ])
              }
            >
              <Text style={moderationStyles.reportText}>Report chat</Text>
            </Pressable>
            <Pressable
              style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() =>
                Alert.alert('Stop direct messages with this person?', undefined, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Block', onPress: () => void moderateDM(true) },
                ])
              }
            >
              <Text style={moderationStyles.reportText}>Block</Text>
            </Pressable>
          </View>
        ) : null
      ) : messages.length > 0 ? (
        // No report link on an empty thread — there is nothing to report yet,
        // and the bare link at the top invited accidental taps (a real Sep 11
        // "report" turned out to be a zero-message thread).
        <Pressable
          style={moderationStyles.reportRow}
          onPress={() =>
            reportContent('thread', id ?? '', {
              extraAction: {
                label: 'Block & report',
                run: async () => {
                  await hideThread(id ?? '');
                  router.back();
                },
              },
            })
          }
        >
          <Text style={moderationStyles.reportText}>Report or block this conversation</Text>
        </Pressable>
      ) : null}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => {
          const index = questionId ? messages.findIndex((m) => m.id === questionId) : -1;
          if (index >= 0) listRef.current?.scrollToIndex({ index, animated: false });
          else listRef.current?.scrollToEnd({ animated: false });
        }}
        onScrollToIndexFailed={({ averageItemLength, index }) => listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false })}
        ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : null}
        renderItem={({ item }) => {
          const own = item.sender_id === user?.id;
          const seen = own && (item.read_by ?? []).some((readerId) => readerId !== user?.id);
          const rawBody = item.body ?? item.content ?? '';
          const offerSessionId = isInquiry ? sessionIdFromBody(rawBody) : null;
          const sessionRequest = isInquiry ? sessionRequestFromBody(rawBody) : null;
          const canAcceptRequest = sessionRequest != null && !own && (role === 'coach' || role === 'admin');
          return (
            <>
              {item.id === firstUnreadId ? (
                <View style={styles.newDivider}>
                  <View style={styles.newLine} />
                  <Text style={styles.newText}>NEW MESSAGES</Text>
                  <View style={styles.newLine} />
                </View>
              ) : null}
              <View style={[styles.messageRow, own && styles.messageRowOwn, item.id === questionId && { borderWidth: 1, borderColor: colors.accent, borderRadius: 8, padding: 4 }]}>
                <Text style={[styles.sender, own && styles.senderOwn]}>
                  {own ? 'You' : (item.sender_name ?? 'Member')}
                </Text>
                <View style={[styles.bubble, own && styles.bubbleOwn]}>
                  <Text style={[styles.body, own && styles.bodyOwn]}>
                    {isInquiry ? displayBody(rawBody) : rawBody}
                  </Text>
                  {canAcceptRequest && sessionRequest ? (
                    <Pressable
                      style={styles.offerButton}
                      onPress={() =>
                        router.push(
                          `/offer-session?thread=${id}&format=${sessionRequest.format}&date=${sessionRequest.date}&time=${sessionRequest.time}`,
                        )
                      }
                    >
                      <Text style={styles.offerButtonText}>Accept — send booking link</Text>
                    </Pressable>
                  ) : null}
                  {sessionRequest && own ? (
                    <Text style={styles.requestPending}>Waiting on the coach — you'll get an alert.</Text>
                  ) : null}
                  {offerSessionId ? (
                    <Pressable
                      style={[styles.offerButton, own && styles.offerButtonOwn]}
                      onPress={() => router.push(`/session/${offerSessionId}`)}
                    >
                      <Text style={[styles.offerButtonText, own && styles.offerButtonTextOwn]}>
                        {own ? 'View session' : 'View & book'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {isPublic && isSeller && !own && listing && (
                  <Pressable onPress={() => void openDM(item.id)} style={styles.offerButton}>
                    <Text style={styles.offerButtonText}>Reply privately</Text>
                  </Pressable>
                )}
                <Text style={styles.meta}>
                  {new Date(item.created_at).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  {seen ? ' · Read' : ''}
                </Text>
              </View>
            </>
          );
        }}
        ListEmptyComponent={<Text style={styles.meta}>No messages in this thread.</Text>}
      />
      <View style={styles.composer}>
        {(role === 'coach' || role === 'admin') && isInquiry ? (
          <Pressable style={styles.offerRow} onPress={() => router.push(`/offer-session?thread=${id}`)}>
            <Text style={styles.offerRowText}>⚡ Offer a session</Text>
          </Pressable>
        ) : null}
        {isPublic && !isSeller && listing && (
          <Pressable onPress={() => void openDM()} style={styles.offerRow}>
            <Text style={styles.offerRowText}>Private DM to seller</Text>
          </Pressable>
        )}
        {isPublic && !publicComposer ? (
          <Pressable style={styles.offerRow} onPress={() => setPublicComposer(true)}>
            <Text style={styles.offerRowText}>Write a public reply</Text>
          </Pressable>
        ) : <>
        <Text style={styles.channelHint}>
          {isPublic
            ? 'Public on this listing. Keep contact details private.'
            : kind === 'listing_dm'
              ? 'Private DM · Off the listing. Guild staff can review reports.'
              : isGroup
                ? 'Everyone in this group can read your reply.'
                : 'Sent in The Guild.'}
        </Text>
        <View style={styles.inputRow}>
          <TextInput
            value={draft}
            onChangeText={(value) => setDraft(value.slice(0, 1000))}
            placeholder={
              isPublic ? 'Public reply…' : kind === 'listing_dm' ? 'Private DM…' : 'Write a message…'
            }
            placeholderTextColor={colors.textSecondary}
            multiline
            style={styles.input}
            editable={!sending}
          />
          <Pressable
            style={[styles.sendButton, (!draft.trim() || sending) && styles.sendButtonDisabled]}
            onPress={() => void send()}
            disabled={!draft.trim() || sending}
            accessibilityRole="button"
            accessibilityLabel={
              isPublic ? 'Post public reply' : kind === 'listing_dm' ? 'Send DM' : 'Send Guild message'
            }
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.background} />
            ) : (
              <Text style={styles.sendText}>
                {isPublic ? 'Post publicly' : kind === 'listing_dm' ? 'Send DM' : 'Send'}
              </Text>
            )}
          </Pressable>
        </View>
        {isPublic && <Pressable style={styles.offerRow} onPress={() => setPublicComposer(false)}><Text style={styles.offerRowText}>Close public reply</Text></Pressable>}
        </>}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 16, gap: 10, paddingBottom: 20 },
  messageRow: { alignItems: 'flex-start', marginBottom: 8 },
  messageRowOwn: { alignItems: 'flex-end' },
  newDivider: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 10 },
  newLine: { flex: 1, height: 1, backgroundColor: colors.accent },
  newText: { ...typography.bodyBold, color: colors.accent, fontSize: 9, letterSpacing: 1 },
  sender: { ...typography.bodySemi, color: colors.textMuted, fontSize: 11, marginBottom: 4 },
  senderOwn: { color: colors.accent },
  bubble: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    maxWidth: '82%',
  },
  bubbleOwn: { backgroundColor: colors.accent, borderColor: colors.accent },
  body: { ...typography.body, color: colors.text, fontSize: 15, lineHeight: 20 },
  bodyOwn: { color: colors.background },
  offerButton: {
    marginTop: 10,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  offerButtonOwn: { backgroundColor: colors.background },
  offerButtonText: { ...typography.bodyBold, color: colors.background, fontSize: 13 },
  offerButtonTextOwn: { color: colors.accent },
  offerRow: { alignSelf: 'flex-start', paddingVertical: 2 },
  offerRowText: { ...typography.bodySemi, color: colors.accent, fontSize: 13 },
  requestPending: { ...typography.body, color: colors.background, fontSize: 12, marginTop: 8, opacity: 0.8 },
  listingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 6,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  listingImage: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.background },
  listingImageEmpty: { borderWidth: 1, borderColor: colors.border },
  listingCopy: { flex: 1, minWidth: 0 },
  listingAbout: { ...typography.bodyBold, color: colors.accent, fontSize: 9, letterSpacing: 1 },
  listingTitle: { ...typography.bodySemi, color: colors.text, fontSize: 14, marginTop: 2 },
  listingChevron: { ...typography.bodySemi, color: colors.textMuted, fontSize: 20, paddingHorizontal: 4 },
  meta: { marginTop: 6, color: colors.textSecondary, fontSize: 12 },
  error: { color: colors.danger, marginBottom: 8 },
  composer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    padding: 12,
    gap: 8,
  },
  channelHint: { ...typography.body, color: colors.textMuted, fontSize: 11 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    ...typography.body,
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: colors.background,
  },
  sendButton: {
    minWidth: 64,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  sendButtonDisabled: { opacity: 0.45 },
  sendText: { ...typography.bodyBold, color: colors.background, fontSize: 13 },
});

const moderationStyles = StyleSheet.create({
  reportRow: { alignItems: 'center', paddingVertical: 6 },
  reportText: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 11,
    textDecorationLine: 'underline',
  },
});
