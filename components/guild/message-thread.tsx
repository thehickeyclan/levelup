'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { readCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ListingDMButton } from '@/components/market/listing-dm-button';
import { ProfileImage } from '@/components/profile-image';
import { useGuildThreadMessages } from '@/lib/hooks/use-guild-thread-messages';
import { cn } from '@/lib/utils';

export type MessageThreadProps = {
  threadId: string;
  currentUserId: string;
  isPublic?: boolean;
  privateListing?: boolean;
  replyListingId?: string;
  placeholder?: string;
  maxHeight?: string;
  showSenderName?: boolean;
  readOnly?: boolean;
  /** Scroll the thread panel when messages load (default true). Disable on listing Q&A so the product page stays at the top. */
  scrollOnLoad?: boolean;
  onMessageSent?: () => void;
  initialDraft?: string;
  focusMessageId?: string | null;
  marketInbox?: boolean;
  publicReplyOptIn?: boolean;
  counterProposals?: boolean;
};

function formatMessageTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function SenderAvatar({
  name,
  photoUrl,
  className,
}: {
  name: string;
  photoUrl?: string | null;
  className?: string;
}) {
  const initial = (name.replace(/^@/, '') || 'M').charAt(0).toUpperCase();
  if (photoUrl) {
    return (
      <ProfileImage
        src={photoUrl}
        alt={name}
        className={cn('w-8 h-8 shrink-0 border border-border/60', className)}
        fallbackIconClassName="h-4 w-4 text-muted-foreground"
      />
    );
  }
  return (
    <div
      className={cn(
        'w-8 h-8 rounded-full text-xs font-semibold flex items-center justify-center shrink-0',
        className
      )}
    >
      {initial}
    </div>
  );
}

// Remount all composer, request and subscription state when the destination changes.
export function MessageThread(props: MessageThreadProps) {
  return <ThreadBody key={props.threadId} {...props} />;
}

function ThreadBody({
  isPublic = false,
  privateListing,
  replyListingId,
  threadId,
  currentUserId,
  placeholder = 'Write a message…',
  maxHeight = '320px',
  showSenderName = false,
  readOnly = false,
  scrollOnLoad = true,
  onMessageSent,
  initialDraft = '',
  focusMessageId,
  marketInbox = false,
  publicReplyOptIn = false,
  counterProposals = false,
}: MessageThreadProps) {
  const { messages, loading, error, refresh } = useGuildThreadMessages(threadId, currentUserId);
  const [publicComposer, setPublicComposer] = useState(false);
  const [draft, setDraft] = useState(initialDraft);
  const [sending, setSending] = useState(false);
  const [safetyNotice, setSafetyNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sendLock = useRef(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const focused = useRef<string | null>(null);
  const hasLoadedMessagesRef = useRef(false);

  useEffect(() => {
    const el = listRef.current;
    if (!el || loading) return;

    if (focusMessageId && focused.current !== focusMessageId) {
      const target = Array.from(el.querySelectorAll<HTMLElement>('[data-message-id]')).find((node) => node.dataset.messageId === focusMessageId);
      if (target) {
        focused.current = focusMessageId;
        el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top;
        hasLoadedMessagesRef.current = true;
        return;
      }
    }
    const isFirstLoad = !hasLoadedMessagesRef.current;
    if (isFirstLoad) {
      hasLoadedMessagesRef.current = true;
      if (!scrollOnLoad) return;
    }

    el.scrollTo({ top: el.scrollHeight, behavior: isFirstLoad ? 'auto' : 'smooth' });
  }, [messages.length, loading, scrollOnLoad, focusMessageId]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sendLock.current || readOnly || (isPublic && publicReplyOptIn && !publicComposer)) return;
    sendLock.current = true;
    setSendError(null);
    setSending(true);
    try {
      const res = await fetch(`/api/guild/messages/threads/${threadId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, deliveryChannel: 'in_app' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send');
      setDraft('');
      await refresh();
      onMessageSent?.();
    } catch (e) {
      setSendError(e instanceof Error ? e.message : 'Failed to send');
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !initialDraft && !isPublic && !privateListing && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const reportMessage = async (messageId: string) => {
    const details = window.prompt('Briefly describe the concern. This is sent privately to Guild staff.');
    if (details === null) return;
    const res = await fetch(privateListing ? '/api/mobile/report' : '/api/guild/messages/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(privateListing ? {
        listingDM: true, targetType: 'message', targetId: messageId, reason: details,
      } : {
        threadId,
        messageId,
        reason: 'other',
        details,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Could not submit report');
      return;
    }
    setSafetyNotice('Report submitted privately to Guild staff.');
  };

  const blockSender = async (blockedUserId: string) => {
    if (!window.confirm('Block this person? Direct messages between you will stop.')) return;
    const res = await fetch('/api/guild/messages/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blockedUserId, threadId }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Could not block this person');
      return;
    }
    setSafetyNotice('User blocked. You can still report individual messages to Guild staff.');
  };

  return (
    <div className="rounded-xl border border-border overflow-hidden bg-card flex flex-col">
      <div
        ref={listRef}
        className="overflow-y-auto p-3 space-y-4"
        style={{ maxHeight }}
      >
        {loading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Loading messages…</p>
        ) : error ? (
          <div role="alert" className="text-sm text-center">
            <p>Couldn’t load this conversation.</p>
            <Button variant="link" onClick={() => void refresh()}>Try again</Button>
          </div>
        ) : messages.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">No messages yet.</p>
        ) : (
          messages.map((m) => {
            const own = m.sender_id === currentUserId;
            const proposal = counterProposals && !isPublic ? readCounterProposal(m.body) : null;
            const seen = own && m.read_by.some((readerId) => readerId !== currentUserId);
            const displayName = own ? 'You' : (m.sender_name || 'Member');
            return (
              <div
                key={m.id}
                data-message-id={m.id}
                className={cn('flex gap-2.5 items-end rounded-lg', own ? 'flex-row-reverse' : 'flex-row', focusMessageId === m.id && 'ring-2 ring-accent ring-offset-2 ring-offset-background')}
              >
                {showSenderName ? (
                  <SenderAvatar
                    name={displayName}
                    photoUrl={m.sender_photo_url}
                    className={
                      own
                        ? 'bg-accent/25 text-accent ring-1 ring-accent/40'
                        : 'bg-slate-600/50 text-slate-200 ring-1 ring-slate-500/50'
                    }
                  />
                ) : null}
                <div
                  className={cn(
                    'flex flex-col max-w-[78%] min-w-0',
                    own ? 'items-end' : 'items-start'
                  )}
                >
                  {showSenderName ? (
                    <p
                      className={cn(
                        'text-[11px] font-medium mb-1 px-0.5',
                        marketInbox ? 'text-foreground' : own ? 'text-accent' : 'text-slate-300'
                      )}
                    >
                      {displayName}
                    </p>
                  ) : null}
                  <div
                    className={cn(
                      'px-3 py-2 text-sm break-words shadow-sm',
                      own
                        ? 'bg-accent text-black rounded-2xl rounded-br-sm'
                        : 'bg-slate-700/90 text-slate-50 border border-slate-500/40 rounded-2xl rounded-bl-sm'
                    )}
                  >
                    {proposal ? <div className="space-y-2">
                      <p className="font-semibold">Counter proposal · item price</p>
                      <p className="text-xl font-bold">{proposal.price}</p>
                      {proposal.note && <p className="whitespace-pre-wrap">{proposal.note}</p>}
                      <p className="text-xs">Buyer-paid shipping and applicable tax must be confirmed before acceptance. No payment or reservation.</p>
                    </div> : m.body}
                  </div>
                  <p className={cn('text-[10px] text-muted-foreground mt-1 px-0.5', own && 'text-right')}>
                    {formatMessageTime(m.created_at)}{seen ? ' · Read' : ''}
                  </p>
                  {!own && isPublic && replyListingId && (
                    <ListingDMButton compact listingId={replyListingId} questionId={m.id} />
                  )}
                  {!own ? (
                    <div className="flex gap-2 mt-1 px-0.5">
                      <button
                        type="button"
                        className="text-[10px] text-muted-foreground hover:text-destructive"
                        onClick={() => void reportMessage(m.id)}
                      >
                        Report
                      </button>
                      <button
                        type="button"
                        className="text-[10px] text-muted-foreground hover:text-destructive"
                        onClick={() => void blockSender(m.sender_id)}
                      >
                        Block
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {!readOnly && isPublic && publicReplyOptIn && !publicComposer ? (
        <button type="button" className="min-h-11 border-t border-border text-sm font-medium text-foreground" onClick={() => setPublicComposer(true)}>Write a public reply</button>
      ) : !readOnly ? (
        <div className="border-t border-border p-2 bg-background space-y-2">
          <p className="text-[11px] text-muted-foreground">
            {isPublic ? 'Public on this listing. Keep contact details private.' : privateListing ? 'Private DM · Off the listing. Guild staff can review reports.' : 'Sent in The Guild.'}
          </p>
          <div className={cn("flex gap-2 items-end", marketInbox && "flex-col items-stretch")}>
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, 1000))}
              onKeyDown={onKeyDown}
              placeholder={isPublic ? 'Public reply…' : privateListing ? 'Private DM…' : placeholder}
              aria-label={isPublic ? 'Public reply' : privateListing ? 'Private DM' : 'Message'}
              disabled={loading || !!error || sending}
              rows={1}
              className={cn("min-h-[44px] min-w-0 max-h-[88px] resize-none text-base", marketInbox && "min-h-[72px] w-full")}
            />
            <Button
              type="button"
              size={isPublic || privateListing ? 'sm' : 'icon'}
              className={cn("shrink-0 bg-accent text-black", marketInbox && "w-full min-h-11")}
              disabled={loading || !!error || !draft.trim() || sending}
              onClick={() => void send()}
              aria-label={isPublic ? 'Post public reply' : privateListing ? 'Send DM' : 'Send Guild message'}
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : isPublic ? 'Post publicly' : privateListing ? 'Send DM' : <Send className="h-4 w-4" />}
            </Button>
          </div>
          {isPublic && publicReplyOptIn && <button type="button" className="min-h-11 text-sm text-foreground" onClick={() => setPublicComposer(false)}>Close public reply</button>}
          {sendError && <p role="alert" className="text-sm text-foreground break-words">Message not confirmed. {sendError} Check the conversation before retrying. Your draft is kept.</p>}
        </div>
      ) : null}
      {!readOnly && draft.length > 800 ? (
        <p className="text-[10px] text-muted-foreground px-3 pb-2">{draft.length}/1000</p>
      ) : null}
      {safetyNotice ? (
        <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
          {safetyNotice}
        </p>
      ) : null}
    </div>
  );
}
