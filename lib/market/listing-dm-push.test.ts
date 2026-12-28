import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { notifyGuildMessageRecipients } from '@/lib/guild-messaging';
import { createNotification } from '@/lib/notifications';
vi.mock('@/lib/notifications', () => ({createNotification: vi.fn()}));
vi.mock('@/lib/twilio', () => ({sendSms: vi.fn(), normalizePhone: vi.fn()}));

describe('listing DM notification preferences', () => {
  it.each([
    [null, {message:'read failed'}, true],
    [null, null, true],
    [{notification_preferences:{messaging_push:false}}, null, true],
    [{notification_preferences:{messaging_push:true}}, null, false],
  ] as const)('keeps the in-app notification and respects the push setting %j %j', async (data, error, skipPush) => {
    vi.clearAllMocks();
    const db = {from(table:string) {return {
      select(){return this}, eq(){return this},
      maybeSingle(){return table==='users'?{data,error}:{data:null,error:null}}
    }}} as unknown as SupabaseClient;
    await notifyGuildMessageRecipients(db,{threadId:'thread',threadType:'listing_dm',senderId:'buyer',
      participantIds:['buyer','seller'],body:'Private message'});
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledWith(db,expect.objectContaining({user_id:'seller',skipPush}));
  });
});
