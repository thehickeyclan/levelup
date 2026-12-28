import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validListingDMIdentity, isListingDM, openListingDM, verifyListingDM } from './listing-dm';
import { threadKind } from '@/apps/mobile/lib/inbox-display';

const listing = '12345678-0000-4000-9000-000000000001';
const listing2 = '12345678-0000-4000-9000-000000000002';
const question = 'fedcba98-0000-4000-9000-000000000003';
const tenant = 'guild';

function fixture() {
  const rows: Record<string, Record<string, any>[]> = {
    market_listings: [listing, listing2].map((id) => ({
      id,
      tenant_slug: tenant,
      status: 'active',
      seller_id: 'seller',
    })),
    users: ['seller', 'a', 'b'].map((id) => ({ id, role: id === 'a' ? 'youth_wrestler' : 'parent' })),
    guild_threads: [
      {
        id: 'public',
        thread_type: 'listing_qa',
        is_public: true,
        listing_id: listing,
        participant_ids: ['seller', 'a', 'b'],
        tenant_slug: tenant,
      },
    ],
    guild_messages: [{ id: question, thread_id: 'public', sender_id: 'a' }],
    guild_message_blocks: [],
  };
  const db = {
    from(name: string) {
      let data = rows[name];
      return {
        select() {
          return this;
        },
        eq(key: string, v: unknown) {
          data = data.filter((row) => row[key] === v);
          return this;
        },
        in(key: string, values: string[]) {
          data = data.filter((row) => values.includes(row[key]));
          return this;
        },
        limit(n: number) {
          return { data: data.slice(0, n) };
        },
        maybeSingle() {
          return { data: data[0] };
        },
        insert(row: Record<string, unknown>) {
          if (name !== 'guild_threads') throw new Error('Unexpected write');
          if (data.some((r) => r.id === row.id)) return { error: { code: '23505' } };
          data.push(row);
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;
  const open = (actor: string, id = listing, q?: string) => openListingDM(db, tenant, actor, id, q);
  return { db, rows, open };
}

describe('private messages about a pair', () => {
  it('keeps every listing, buyer, public question and offer separate and sends nothing on open', async () => {
    const { rows, open } = fixture();
    const [a, b, c, d] = await Promise.all([open('a'), open('b'), open('a', listing2), open('a')]);
    expect(new Set([a, b, c]).size).toBe(3);
    expect(d).toBe(a);
    expect(await open('seller', listing, question)).toBe(a);
    const chat = rows.guild_threads.find((t) => t.id === a)!;
    expect(chat.participant_ids).toEqual(['a', 'seller']);
    expect(chat.is_public).toBe(false);
    expect(chat.offer_id).toBeNull();
    expect(isListingDM({ ...chat, offer_id: 'actual-offer' } as any)).toBe(false);
    expect(threadKind({ id: a, thread_type: 'listing_dm' })).toContain('Private DM');
    expect(rows.guild_threads).toHaveLength(4);
    expect(rows.guild_threads[0].participant_ids).toEqual(['seller', 'a', 'b']);
    expect(rows.guild_messages).toHaveLength(1);
  });
  it('cannot redirect a seller reply to a different shoe, private thread or supplied buyer', async () => {
    const { open, rows } = fixture();
    await expect(open('seller', listing2, question)).rejects.toThrow();
    await expect(open('b', listing, question)).rejects.toThrow();
    await expect(open('seller')).rejects.toThrow();
    rows.guild_threads[0].is_public = false;
    await expect(open('seller', listing, question)).rejects.toThrow();
  });
  it('rejects a wrong audience on reopen or send', async () => {
    const { open, rows, db } = fixture();
    await open('a');
    const chat = rows.guild_threads[1] as Parameters<typeof verifyListingDM>[1];
    await verifyListingDM(db, chat, 'seller');
    expect(await validListingDMIdentity(chat, 'seller')).toBe(true);
    expect(await validListingDMIdentity(chat, 'b')).toBe(false);
    expect(await validListingDMIdentity({ ...chat, is_public: true }, 'seller')).toBe(false);
    expect(await validListingDMIdentity({ ...chat, thread_type: 'offer' }, 'seller')).toBe(false);
    expect(await validListingDMIdentity({ ...chat, listing_id: listing2 }, 'seller')).toBe(false);
    await expect(verifyListingDM(db, chat, 'b')).rejects.toThrow();
    chat.participant_ids.push('b');
    await expect(open('a')).rejects.toThrow();
    await expect(verifyListingDM(db, chat, 'seller')).rejects.toThrow();
  });
  it.each([
    ['seller', 'a'],
    ['a', 'seller'],
  ])('checks blocks again at send time (%s blocks %s)', async (blocker_id, blocked_id) => {
    const { open, rows, db } = fixture();
    await open('a');
    rows.guild_message_blocks.push({ blocker_id, blocked_id });
    await expect(open('a')).rejects.toThrow();
    await expect(
      verifyListingDM(db, rows.guild_threads[1] as Parameters<typeof verifyListingDM>[1], 'a'),
    ).rejects.toThrow();
  });
  it('respects the active listing, collection opt-out, account and tenant', async () => {
    const { open, rows, db } = fixture();
    await expect(open('unknown')).rejects.toThrow();
    await expect(openListingDM(db, 'elsewhere', 'a', listing)).rejects.toThrow();
    rows.market_listings[0].status = 'sold';
    await expect(open('a')).rejects.toThrow();
    Object.assign(rows.market_listings[0], {
      status: 'active',
      listing_type: 'collection',
      accepts_offers: false,
    });
    await expect(open('a')).rejects.toThrow();
  });
});
