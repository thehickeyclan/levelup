import {expect,it} from 'vitest';
import {dealOptions} from '../../apps/mobile/lib/market-guide';
import {shippingAvailabilityCopy,shippingQuoteUnavailable} from '../../apps/mobile/lib/separate-shipping';
const jb1={id:'synthetic-jb1',listing_type:'sell',price_cents:18000,accepts_offers:false};
it('fixed-price opt-out shows shipping status without advertising an unavailable offer',()=>{
 const choices=dealOptions(jb1);
 expect(choices).toMatchObject({buy:true,cash:false,action:null});
 expect(shippingAvailabilityCopy(choices.cash)).not.toMatch(/make an offer/i);
 expect(shippingQuoteUnavailable).not.toMatch(/make an offer/i);
});
it('eligible cash offer retains the truthful message; trade-only is not cash offer',()=>{
 const cash=dealOptions({...jb1,accepts_offers:true});
 expect(cash.action).toBe('Make Offer');
 expect(shippingAvailabilityCopy(cash.cash)).toMatch(/make an offer/i);
 const trade=dealOptions({...jb1,open_to_trade:true});
 expect(trade.action).toBe('Trade');
 expect(shippingAvailabilityCopy(trade.cash)).not.toMatch(/make an offer/i);
});
