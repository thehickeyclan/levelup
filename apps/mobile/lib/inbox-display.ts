/** Shared presentation only. A shoe can have several independent conversations. */
type Row = {
  id: string;
  thread_type?: string;
  category?: string;
  market_role?: 'buying' | 'selling' | null;
  has_messages?: boolean;
  preview?: string | null;
  listing_size?: number | null;
  listing_color?: string | null;
  is_group?: boolean;
};

export function shoeDetails(size?: number | null, color?: string | null) {
  const n = Number(size);
  return [n > 0 && Number.isFinite(n) ? `${n}M / ${n + 1.5}W` : '', color?.trim().replace(/^./, (c) => c.toUpperCase())]
    .filter(Boolean).join(' · ');
}

export function threadKind(row: Row) {
  const side = row.market_role === 'selling' ? 'Selling' : row.market_role === 'buying' ? 'Buying' : '';
  const ref = row.id.slice(0, 6).toUpperCase();
  switch (row.thread_type) {
    case 'listing_dm': return `Private DM · Chat ${ref}`;
    case 'listing_qa': return 'Public Q&A';
    case 'offer': return [side, `Offer · Chat ${ref}`].filter(Boolean).join(' · ');
    case 'order': return side || 'Order';
    case 'trade': return `Trade · Chat ${ref}`;
    case 'dispute': return 'Order issue';
    case 'session': return row.is_group ? 'Group session' : 'Session chat';
    case 'group_session': return 'Group session';
    case 'session_change': return 'Schedule change';
    case 'coach_inquiry': return row.is_group ? 'Family group' : 'Coach chat';
    default: return 'Conversation';
  }
}

const marketTypes = new Set(['trade', 'order', 'dispute', 'offer', 'listing_qa', 'listing_dm']);

export function isMarketThread(row: Row) {
  return row.category ? row.category === 'marketplace' : marketTypes.has(row.thread_type ?? '');
}

export function inboxSections<T extends Row>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = row.has_messages === false ? 'No messages yet'
      : row.thread_type === 'listing_qa' ? 'Public questions'
      : isMarketThread(row) ? 'Market'
      : 'Training';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(row);
  }
  // Keep live conversations in recency order ahead of empty transactions.
  return Array.from(groups, ([title, data]) => ({ title, data }))
    .sort((a, b) => Number(a.title === 'No messages yet') - Number(b.title === 'No messages yet'));
}
