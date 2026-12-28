'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronRight, MessageCircle, Plus, Search, ShoppingBag } from 'lucide-react';
import { BackLink } from '@/components/back-link';
import { ListingDMButton } from '@/components/market/listing-dm-button';
import { MessageThread } from '@/components/guild/message-thread';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { inboxSections, shoeDetails, threadKind } from '@/apps/mobile/lib/inbox-display';
import { CoachSessionMessagePanel } from '@/components/guild/coach-session-message-panel';

type InboxRow = {
  id: string;
  thread_type: string;
  label: string;
  preview: string;
  last_at: string;
  unread: number;
  href: string;
  category?: 'marketplace' | 'direct' | 'training';
  title?: string;
  listing_action?: string | null;
  listing_id?: string | null;
  listing_image_url?: string | null;
  listing_size?: number | null;
  listing_color?: string | null;
  market_role?: 'buying' | 'selling' | null;
  has_messages?: boolean;
  is_group?: boolean;
  is_public?: boolean;
};

type FilterTab = 'all' | 'unread' | 'coaching' | 'market';

function formatInboxTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  const days = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'short' });
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Preview({ row }: { row: InboxRow }) {
  const market = row.category === 'marketplace';
  const Icon = market ? ShoppingBag : MessageCircle;
  return row.listing_image_url ? (
    <img
      src={row.listing_image_url}
      alt=""
      className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain"
    />
  ) : (
    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
      <Icon aria-hidden className="h-5 w-5" />
    </span>
  );
}

function openThread(id: string) {
  window.history.pushState(
    { fromInbox: true },
    '',
    '/messages?thread=' +
      encodeURIComponent(id) +
      (new URLSearchParams(window.location.search).get('filter') === 'market' ? '&filter=market' : ''),
  );
}

function closeThread() {
  if (window.history.state?.fromInbox) window.history.back();
  else
    window.history.replaceState(
      null,
      '',
      new URLSearchParams(window.location.search).get('filter') === 'market'
        ? '/messages?filter=market'
        : '/messages',
    );
}

export function InboxConversation({ row, currentUserId }: { row: InboxRow; currentUserId: string }) {
  const details = shoeDetails(row.listing_size, row.listing_color);
  const listing = row.listing_id ? '/market/listing/' + row.listing_id : null;
  const context = !row.href.startsWith('/messages?') && row.href !== listing ? row.href : null;
  const title = (
    <>
      <Preview row={row} />
      <div className="min-w-0 flex-1">
        <h1 className="text-lg font-semibold leading-tight break-words">{row.title || row.label}</h1>
        {details && <p className="text-sm text-muted-foreground">{details}</p>}
        <p className="text-xs font-semibold text-accent">{threadKind(row)}</p>
      </div>
    </>
  );
  return (
    <>
      {listing ? (
        <Link href={listing} className="flex items-center gap-3 py-2">
          {title}
          <span className="text-xs text-accent">View listing</span>
        </Link>
      ) : (
        <div className="flex items-center gap-3 py-2">{title}</div>
      )}
      {listing && row.thread_type === 'listing_dm' && row.listing_action && (
        <Link
          className="inline-flex min-h-11 mb-2 px-4 items-center rounded-full text-sm font-bold bg-accent text-black"
          href={listing + '/offer'}
        >
          {row.listing_action}
        </Link>
      )}
      {context && (
        <Link href={context} className="inline-flex min-h-11 items-center text-sm text-accent">
          {row.thread_type === 'offer'
            ? 'View offers'
            : row.thread_type === 'order'
              ? 'View order'
              : row.thread_type === 'trade'
                ? 'View trade'
                : 'View session'}
        </Link>
      )}
      {row.thread_type === 'listing_qa' && row.listing_id && row.market_role === 'buying' && (
        <ListingDMButton compact listingId={row.listing_id} />
      )}
      <MessageThread
        replyListingId={
          row.market_role === 'selling' && row.thread_type === 'listing_qa'
            ? (row.listing_id ?? undefined)
            : undefined
        }
        privateListing={row.thread_type === 'listing_dm'}
        threadId={row.id}
        currentUserId={currentUserId}
        isPublic={row.is_public || row.thread_type === 'listing_qa'}
        showSenderName
        maxHeight="clamp(120px, 100dvh - 400px, 620px)"
      />
    </>
  );
}

export function MessagesInboxClient({
  currentUserId,
  showNewMessage,
  userRole = 'parent',
  showCoachSessionHub = false,
}: {
  currentUserId: string;
  showNewMessage?: boolean;
  userRole?: string;
  showCoachSessionHub?: boolean;
}) {
  const isCoach = userRole === 'coach' || showCoachSessionHub;
  const params = useSearchParams();
  const fromMarket = params.get('filter') === 'market';
  const threadId = params.get('thread')?.trim() || null;
  const [threads, setThreads] = useState<InboxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState<FilterTab>(fromMarket ? 'market' : 'all');
  useEffect(() => {
    if (fromMarket) setFilter('market');
  }, [fromMarket]);
  const [query, setQuery] = useState('');
  const active = threads.find((row) => row.id === threadId);
  const search = query.trim();

  useEffect(() => {
    if (threadId) window.scrollTo(0, 0);
  }, [threadId]);

  useEffect(() => {
    // A tap can open a known row immediately. Cold links use the same scoped
    // inbox lookup. Refresh after returning, including under the Unread filter.
    if (threadId && active) return;
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setLoading(true);
    const timer = window.setTimeout(
      async () => {
        const params = threadId
          ? '?thread=' + encodeURIComponent(threadId)
          : search
            ? '?q=' + encodeURIComponent(search)
            : '';
        try {
          const res = await fetch('/api/guild/messages/inbox' + params, { signal });
          if (!res.ok) throw new Error();
          const data = await res.json();
          if (!Array.isArray(data.threads)) throw new Error();
          if (!signal.aborted) setThreads(data.threads);
        } catch {
          if (!signal.aborted) setFailed(true);
        } finally {
          if (!signal.aborted) setLoading(false);
        }
      },
      search && !threadId ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, threadId, active, retry]);

  const error = (
    <div role="alert" className="py-8 text-center">
      <p>Couldn’t load messages.</p>
      <Button variant="link" onClick={() => setRetry((n) => n + 1)}>
        Try again
      </Button>
    </div>
  );
  const pending = (
    <p role="status" className="py-8 text-sm text-muted-foreground">
      Loading messages…
    </p>
  );
  if (threadId) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-1 pb-24">
        <button
          type="button"
          onClick={closeThread}
          className="inline-flex min-h-11 items-center gap-2 text-sm text-accent"
        >
          <ArrowLeft className="h-4 w-4" /> Inbox
        </button>
        {active &&
        (!isCoach ||
          active.thread_type === 'listing_dm' ||
          active.category === 'training' ||
          active.category === 'direct') ? (
          <InboxConversation row={active} currentUserId={currentUserId} />
        ) : failed ? (
          error
        ) : loading ? (
          pending
        ) : (
          <p role="alert">This conversation is unavailable.</p>
        )}
      </div>
    );
  }

  const tabs: { id: FilterTab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread' },
    { id: 'market', label: 'Market' },
    { id: 'coaching', label: 'Training' },
  ];
  const sections = inboxSections(
    threads.filter((row) => {
      if (isCoach && row.category === 'marketplace' && row.thread_type !== 'listing_dm') return false;
      if (filter === 'unread') return row.unread > 0;
      if (filter === 'market') return row.category === 'marketplace';
      if (filter === 'coaching') return row.category === 'training' || row.category === 'direct';
      return true;
    }),
  );

  return (
    <div className="mx-auto max-w-xl px-4 pt-3 pb-24 space-y-3">
      <div className="flex items-center gap-3">
        {fromMarket ? (
          <Link href="/market" className="inline-flex min-h-11 items-center gap-1 text-sm text-accent">
            <ArrowLeft size={16} /> Market
          </Link>
        ) : (
          <BackLink
            fallbackHref={isCoach ? '/athlete-dashboard' : '/dashboard'}
            label="Back"
            className="min-h-11"
          />
        )}
        <h1 className="flex-1 text-xl font-bold">Messages</h1>
        {showNewMessage && (
          <Link
            href="/inbox/new"
            aria-label="New message"
            className="grid h-11 w-11 place-items-center rounded-full bg-accent text-black"
          >
            <Plus className="h-5 w-5" />
          </Link>
        )}
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search messages"
          className="pl-9"
          aria-label="Search messages"
        />
      </div>
      {(!isCoach || threads.some((row) => row.thread_type === 'listing_dm') || filter !== 'all') && (
        <div className="flex border-b border-border">
          {tabs.map(({ id, label }) => (
            <button
              type="button"
              key={id}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={cn(
                'min-h-11 flex-1 text-sm font-medium border-b-2',
                filter === id ? 'border-accent text-accent' : 'border-transparent text-muted-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {failed ? (
        error
      ) : loading ? (
        pending
      ) : !sections.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {search
            ? 'No matching conversations.'
            : filter === 'unread'
              ? 'No unread messages.'
              : 'No conversations yet.'}
        </p>
      ) : (
        sections.map(({ title, data }) => (
          <section key={title}>
            <h2 className="pt-2 pb-1 text-xs font-semibold text-accent">{title}</h2>
            <div className="divide-y divide-border">
              {data.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => openThread(row.id)}
                  className="flex w-full items-center gap-3 py-3 text-left hover:bg-accent/5"
                >
                  <Preview row={row} />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex items-center gap-2">
                      <span className="flex-1 truncate text-sm font-semibold">{row.title || row.label}</span>
                      <span className="text-xs text-muted-foreground">{formatInboxTime(row.last_at)}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {[shoeDetails(row.listing_size, row.listing_color), threadKind(row)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {row.has_messages !== false && (
                      <span
                        className={cn(
                          'block truncate text-sm',
                          row.unread ? 'text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {row.preview}
                      </span>
                    )}
                  </span>
                  {row.unread > 0 ? (
                    <span className="rounded-full bg-accent px-1.5 text-xs font-bold leading-5 text-black">
                      {row.unread}
                      <span className="sr-only"> unread</span>
                    </span>
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                </button>
              ))}
            </div>
          </section>
        ))
      )}
      {showCoachSessionHub && <CoachSessionMessagePanel />}
    </div>
  );
}
