import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/market/offers/[id]/respond/route';

const f = vi.hoisted(() => ({
  buyer: 'synthetic-buyer', seller: 'synthetic-seller', listing: '00000000-0000-4000-8000-000000000002', order: '00000000-0000-4000-8000-000000000001',
  status: 'pending', viewer: 'synthetic-seller', verified: true, phoneVerified: true, authPhone: '+15550100000', expiresAt: '', email: vi.fn(), sms: vi.fn(), notify: vi.fn(), reserve: vi.fn(),
}));
vi.mock('@/lib/market/auth', () => ({ requireMarketUser: async () => ({ tenant: { slug: 'guild' }, user: { id: f.viewer } }) }));
vi.mock('@/lib/market/reservation', () => ({ reserveOrder: f.reserve, cancelPending: vi.fn(), inventory: vi.fn(), release: vi.fn() }));
vi.mock('@/lib/market/seller', () => ({ eligibleTradePair: vi.fn() }));
vi.mock('@/lib/guild-messaging', () => ({ findOrCreateThread: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ createNotification: f.notify }));
vi.mock('@/lib/twilio', () => ({ normalizePhone: (phone: string | null) => phone || null, sendSms: f.sms }));
vi.mock('@/lib/email/send-transactional', () => ({ sendTransactionalEmail: f.email }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: 'buyer@example.test', email_confirmed_at: f.verified ? '2026-01-01' : null, phone:f.authPhone, phone_confirmed_at: f.phoneVerified ? '2026-01-01' : null } } }) } },
  from(table: string) {
    let patch: Record<string, unknown> | undefined;
    const q = {
      select: () => q, eq: () => q, gt: () => q, neq: () => q, update: (p: Record<string, unknown>) => { patch = p; return q; },
      async maybeSingle() {
        if (table === 'users') return { data: { first_name: 'Fixture', phone: '+15550100000' } };
        if (patch) {
          if (f.status !== 'pending') return { data: null };
          f.status = String(patch.status);
          return { data: { id:'offer' } };
        }
        return { data: { id:'offer', buyer_id:f.buyer, listing_id:f.listing, status:f.status, offer_type:'cash', amount_cents:10000, expires_at:f.expiresAt,
          market_listings:{ id:f.listing, seller_id:f.seller, title:'Fixture', status:'active', shipping_cents:0, locked_buyer_id:null } } };
      },
    };
    return q;
  },
}) }));
const req = () => POST(new NextRequest('https://example.test', { method:'POST', body:JSON.stringify({ action:'accept' }) }), { params:Promise.resolve({ id:'offer' }) });
beforeEach(() => {
  vi.stubEnv('STRIPE_CHECKOUT_ENABLED','true');
  f.status='pending'; f.viewer=f.seller; f.verified=true; f.phoneVerified=true; f.authPhone='+15550100000'; f.expiresAt=new Date(Date.now()+60000).toISOString();
  f.reserve.mockReset().mockResolvedValue({ id:f.order, listing_id:f.listing, buyer_id:f.buyer, amount_cents:10000, shipping_cents:0, created_at:new Date().toISOString(), status:'pending_payment' });
  f.notify.mockReset().mockResolvedValue(undefined); f.sms.mockReset().mockResolvedValue(true); f.email.mockReset().mockResolvedValue({ok:true});
});
afterEach(() => vi.unstubAllEnvs());
describe('winning acceptance handler only, mocked outbound channels', () => {
  it('sends each channel once and does not repeat on retry', async () => {
    expect((await req()).status).toBe(200);
    expect(f.notify).toHaveBeenCalledTimes(1); expect(f.sms).toHaveBeenCalledTimes(1); expect(f.email).toHaveBeenCalledTimes(1);
    const data=f.notify.mock.calls[0][1].data;
    expect(data.order_id).toBe(f.order); expect(data.action).toBe('Complete purchase');
    expect(f.sms.mock.calls[0][1]).toContain('https://www.wrestlingguild.com'+data.link);
    expect(f.email.mock.calls[0][0]).toMatchObject({to:'buyer@example.test',idempotencyKey:'guild-market-acceptance-'+f.order});
    expect(f.email.mock.calls[0][0].html).toContain('https://www.wrestlingguild.com'+data.link);
    expect((await req()).status).toBe(400); expect(f.email).toHaveBeenCalledTimes(1); expect(f.sms).toHaveBeenCalledTimes(1);
  });
  it('rejects another seller, no messages',async()=> {
    f.viewer='stranger'; expect((await req()).status).toBe(403);
    expect(f.notify).not.toHaveBeenCalled(); expect(f.email).not.toHaveBeenCalled(); expect(f.sms).not.toHaveBeenCalled();
  });
  it('skips unverified email, preserves normal in-app and SMS',async()=>{
    f.verified=false; expect((await req()).status).toBe(200);
    expect(f.email).not.toHaveBeenCalled(); expect(f.notify).toHaveBeenCalledTimes(1); expect(f.sms).toHaveBeenCalledTimes(1);
  });
  it('does not reveal the reserved total or order link to an unverified phone', async()=> {
    f.phoneVerified=false; expect((await req()).status).toBe(200);
    expect(f.sms.mock.calls[0][1]).not.toContain(f.order);
    expect(f.sms.mock.calls[0][1]).not.toContain('$100');
    expect(f.email).toHaveBeenCalledTimes(1);
  });
  it('does not expose order information to a different profile phone even when the auth phone is confirmed', async()=> {
    f.authPhone='+15550100001'; expect((await req()).status).toBe(200);
    expect(f.sms.mock.calls[0][1]).not.toContain(f.order);
    expect(f.sms.mock.calls[0][1]).not.toContain('$100');
  });
  it('a provider failure never unwinds acceptance or causes resend',async()=>{
    f.email.mockRejectedValue(Error('fixture error'));
    expect((await req()).status).toBe(200); expect(f.status).toBe('accepted');
    expect((await req()).status).toBe(400); expect(f.email).toHaveBeenCalledTimes(1);
  });
});
