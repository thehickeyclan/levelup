import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { inboxSections, threadKind, shoeDetails } from '@/apps/mobile/lib/inbox-display';
import { ensureCoachInquiryThread } from '@/lib/guild-coach-inquiry';
import { InboxConversation } from '@/components/guild/messages-inbox-client';
import { MessageThread } from '@/components/guild/message-thread';

vi.mock('@/lib/guild-messaging', () => ({}));
vi.mock('@/components/guild/coach-session-message-panel', () => ({ CoachSessionMessagePanel: () => null }));
vi.mock('@/lib/hooks/use-guild-thread-messages', () => ({
  useGuildThreadMessages: () => ({ messages: [], loading: false, error: null }),
}));
beforeAll(() => vi.stubGlobal('React', React));
afterAll(() => vi.unstubAllGlobals());

const pair = {
  id: '123456-a', thread_type: 'offer', category: 'marketplace' as const, listing_id: 'shoe',
  title: 'Test pair', listing_size: 10, listing_color: 'blue', listing_image_url: '/pair.jpg',
  href: '/market/offers', label: 'Offer', preview: 'Hello', last_at: '2026-12-01', unread: 1,
};
const question = { ...pair, id: 'question', thread_type: 'listing_qa', href: '/market/listing/shoe' };

it('keeps same-shoe offers distinct, public questions separate and empty offers last', () => {
  const second = { ...pair, id: 'abcdef-b' };
  const sections = inboxSections([{ ...pair, has_messages: false, id: 'empty' }, question, pair, second,
    { ...pair, category: 'direct', thread_type: 'coach_inquiry', id: 'coach' }]);
  expect(sections.map(s => s.title)).toEqual(['Public questions', 'Market', 'Training', 'No messages yet']);
  expect(sections[1].data).toEqual([pair, second]);
  expect(threadKind(pair)).not.toBe(threadKind(second));
  expect(threadKind(pair)).toContain('Chat 123456');
  expect(threadKind({id:'group', thread_type:'coach_inquiry', is_group:true})).toBe('Family group');
  expect(shoeDetails(null, null)).toBe('');
});
it('opens a single shoe conversation with its own photo, size, color and listing link', () => {
  const html = renderToStaticMarkup(React.createElement(InboxConversation, { row: pair, currentUserId: 'seller' }));
  for (const part of ['Test pair', '/market/listing/shoe', '/pair.jpg', '10M / 11.5W · Blue', 'View offers', 'Send Guild message']) {
    expect(html).toContain(part);
  }
  expect(html).not.toContain('Public Q');
});
it('marks listing replies public before composing and shows only one listing link', () => {
  const html = renderToStaticMarkup(React.createElement(InboxConversation, { row: question, currentUserId: 'seller' }));
  expect(html).toContain('Write a public reply');
  expect(html).not.toContain('Post public reply');
  expect(html.match(/href="\/market\/listing\/shoe"/g)).toHaveLength(1);
});
it('resets draft, messages and subscriptions when the destination changes', () => {
  const key = (threadId: string) => MessageThread({ threadId, currentUserId: 'me' }).key;
  expect(key('one')).not.toEqual(key('two'));
});

const direct = { id: 'parent-chat', inquiry_parent_id: 'parent', inquiry_coach_id: 'coach',
  tenant_slug: 'guild', thread_type: 'coach_inquiry', is_public: false, participant_ids: ['parent', 'coach'] };
const family = { ...direct, id: 'family-chat', inquiry_parent_id: 'kid', participant_ids: ['kid', 'coach', 'parent'] };
function dbWith(rows: object[]) {
  return { from(table: string) {
    let results: any[] = table === 'users' ? [{id:'parent',role:'parent'}] : rows;
    return {
      select() { return this; }, limit() { return this; },
      eq(k:string, v:string) { results = results.filter(r => r[k] === v); return this; },
      is(k:string, v:null) { results = results.filter(r => r[k] === v); return this; },
      contains(k:string, v:string[]) { results = results.filter(r => v.every(id => r[k].includes(id))); return this; },
      containedBy(k:string, v:string[]) { results = results.filter(r => r[k].every((id:string) => v.includes(id))); return this; },
      maybeSingle() { return results.length > 1 ? {error:{message:'ambiguous'}} : {data:results[0]}; },
    };
  }} as unknown as Parameters<typeof ensureCoachInquiryThread>[0];
}
const lookup = (rows: object[]) => ensureCoachInquiryThread(dbWith(rows), 'guild', 'parent', 'coach');
it('never takes the first shared family chat for a parent-to-coach inquiry', async () => {
  expect(await lookup([family, {...direct,tenant_slug:'elsewhere'}, direct])).toBe('parent-chat');
});
it('uses only an unambiguous legacy pair with exactly the two participants', async () => {
  const legacy = { ...direct, inquiry_parent_id: null, inquiry_coach_id: null };
  expect(await lookup([{...legacy,participant_ids:family.participant_ids, id:'group'},legacy])).toBe('parent-chat');
  await expect(lookup([legacy, legacy])).rejects.toThrow('ambiguous');
});
it('rejects a public, mismatched or unrelated conversation even when pair metadata matches', async () => {
  for (const row of [{ ...direct, is_public:true }, { ...direct, participant_ids: ['coach'] },
    { ...direct, participant_ids: family.participant_ids }]) {
    await expect(lookup([row])).rejects.toThrow('conversation members');
  }
});

it('keeps the audience visible on both send buttons and never shares a draft between them', () => {
  const dm = { ...pair, id: 'private', thread_type: 'listing_dm', href: '/messages?thread=private' };
  const render = (row: typeof pair) => renderToStaticMarkup(React.createElement(InboxConversation, { row, currentUserId: 'seller' }));
  expect(render(dm)).toContain('Send DM');
  expect(render(dm)).toContain('Private DM');
  expect(render(dm)).not.toContain('Post publicly');
  expect(render(question)).toContain('Write a public reply');
  expect(render(question)).not.toContain('Send DM');
  expect(MessageThread({threadId: dm.id, currentUserId: 'buyer', privateListing: true}).key)
    .not.toBe(MessageThread({threadId: question.id, currentUserId: 'buyer', isPublic: true}).key);
});

it('leads a private listing conversation with public alias, separate shoe context, and private audience', () => {
  const dm = { ...pair, thread_type: 'listing_dm', public_alias: '@IronFalcon12345', href: '/messages?thread=private' };
  const html = renderToStaticMarkup(React.createElement(InboxConversation, { row: dm, currentUserId: 'seller' }));
  expect(html.indexOf('@IronFalcon12345')).toBeLessThan(html.indexOf('Test pair'));
  expect(html).toContain('Private DM');
  expect(html).not.toContain('Write a public reply');
});
