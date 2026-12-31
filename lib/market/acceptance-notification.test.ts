import { expect, it, vi } from 'vitest';
import { createNotification } from '@/lib/notifications';
const { log, push } = vi.hoisted(() => ({ log:vi.fn(),push:vi.fn() }));
vi.mock('@/lib/message-log',()=>({ logMessage:log }));
vi.mock('@/lib/expo-push',()=>({ sendExpoPushToUser:push }));
it('cannot log a failed strict in-app notification as sent or push it', async () => {
  const db = { from:()=>({insert:async()=>({error:{message:'fixture failure'}})}) };
  await expect(createNotification(db as never,{user_id:'fixture',title:'Offer accepted',type:'market_offer_response',requireInsert:true})).rejects.toThrow('Notification insert failed');
  expect(log).not.toHaveBeenCalled(); expect(push).not.toHaveBeenCalled();
});
