import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/mobile/report/route';

const mocks = vi.hoisted(() => ({
  queue: vi.fn(), block: vi.fn(), alert: vi.fn(), lookup: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: () => ({}) }));
vi.mock('@/config/tenants', () => ({ getTenantFromRequestHeaders: () => ({ slug: 'guild' }) }));
vi.mock('@/lib/notifications', () => ({ createNotification: mocks.alert }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from(name: string) {
    if (name !== 'content_reports') throw Error('Unexpected admin lookup');
    return { insert: mocks.queue };
  }}),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({
    auth: { getUser: () => ({ data: { user: { id: 'buyer', email: 'private@example.org' } } }) },
    from(name: string) {
      return {
        select() { return this; }, eq() { return this; }, upsert: mocks.block,
        maybeSingle: () => name === 'guild_messages' ? { data: { thread_id: 'thread' } } : mocks.lookup(),
      };
    },
  }),
}));

const report = (targetType: string, reason: string) => POST(new NextRequest('https://example.org/api/mobile/report', {
  method: 'POST', body: JSON.stringify({ targetType, targetId: targetType, reason }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lookup.mockReturnValue({ data: { thread_type: 'listing_dm', is_public: false, participant_ids: ['buyer','seller'] } });
  mocks.block.mockResolvedValue({ error: null });
  mocks.queue.mockResolvedValue({ error: null });
});

it.each(['thread', 'message'])('keeps older %s reports in the staff queue without email or alerts', async type => {
  expect((await report(type, 'Spam')).status).toBe(200);
  expect(mocks.queue).toHaveBeenCalledWith(expect.objectContaining({ target_type: type, reporter_email: '', reported_by: 'buyer' }));
  expect(mocks.alert).not.toHaveBeenCalled();
});
it('enforces a legacy iPhone block on the server', async () => {
  expect((await report('thread', 'Blocked by user')).status).toBe(200);
  expect(mocks.block).toHaveBeenCalledWith({ blocker_id: 'buyer', blocked_id: 'seller' }, { ignoreDuplicates: true });
});
it('rejects a nonparticipant before queuing', async () => {
  mocks.lookup.mockReturnValue({ data: { thread_type: 'listing_dm', participant_ids: ['other','seller'] } });
  expect((await report('thread','Spam')).status).toBe(403);
  expect(mocks.queue).not.toHaveBeenCalled();
});
it('does not acknowledge a failed staff queue write', async () => {
  mocks.queue.mockResolvedValue({ error: {} });
  expect((await report('message','Spam')).status).toBe(500);
  expect(mocks.alert).not.toHaveBeenCalled();
});
