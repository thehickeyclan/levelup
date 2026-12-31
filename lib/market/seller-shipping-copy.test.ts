import {describe,expect,it} from 'vitest';
import {privateProposalNotice,sellerShippingNotice,legacyOfferShippingNotice} from '../../apps/mobile/lib/separate-shipping';
import {calcNewMarketSaleFees} from '../../apps/mobile/lib/market-fees';
import {readFileSync} from 'node:fs';
describe('shipping copy by transaction role',()=>{
 it('shows truthful seller availability and buyer payment context separately',()=>{
   expect(privateProposalNotice('seller')).toContain('paid by the buyer');
   expect(privateProposalNotice('seller')).toContain('aren’t available yet');
   expect(privateProposalNotice('seller')).not.toContain('before you can pay');
   expect(privateProposalNotice('buyer')).toContain('before you can pay');
   expect(sellerShippingNotice).not.toContain('you pay');
   expect(legacyOfferShippingNotice).toContain('original postage terms');
 });
 it('retains $35 item proceeds at the approved new fee',()=>{
   expect(calcNewMarketSaleFees(3500)).toMatchObject({feeCents:245,payoutCents:3255});
 });
 it('connects by direction in both web and API activity; leaves expired proposals without live payment instruction',()=>{
   const inbox=readFileSync('app/(market)/market/offers/offers-inbox-client.tsx','utf8');
   const activity=readFileSync('app/api/market/activity/route.ts','utf8');
   expect(inbox).toContain("o.quoteRequired && pending && <p>{privateProposalNotice(incoming?'seller':'buyer')}");
   expect(activity).toContain("privateProposalNotice('seller')");
   expect(activity).toContain("privateProposalNotice('buyer')");
   expect(inbox).toContain('{legacyOfferShippingNotice}');
 });
});
