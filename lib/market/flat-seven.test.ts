import {expect,it} from 'vitest';
import {calcNewMarketSaleFees,calcVersionedMarketFees,calcMarketFees,calcMarketTradeFees,NEW_SALE_FEE_VERSION,newSaleListingMinimumError,historicalOrderFee,marketSellerPayout} from './fees';
import {quoteNote,quoteRequired,displayQuoteNote,offerFeeVersion,flatSevenQuoteMarker,activeNegotiationFilter} from '@/apps/mobile/lib/separate-shipping';
import {terms,type Offer} from './offer-inbox';
it.each([[2500,175],[5000,350],[10000,700],[15000,1050],[30000,2100],[40000,2800],[70000,4900],[2550,179]])('new sale %s exact rounding, fee %s', (item,fee)=>{
 expect(calcNewMarketSaleFees(item)).toEqual({rate:.07,feeCents:fee,payoutCents:item-fee});
});
it('rejects invalid or low new sale without changing legacy rates',()=>{
 for(const value of [2499,0,-1,NaN,2500.5,2147483648])expect(()=>calcNewMarketSaleFees(value)).toThrow();
 expect([9999,10000,20000,40000].map(p=>calcMarketFees(p).rate)).toEqual([.1,.08,.07,.06]);
 expect(calcMarketTradeFees({paysBootFee:true,bootAmountCents:40000}).totalFeeCents).toBe(1699);
});
it('version lives on original private record and survives terminal status; legacy note cannot upgrade when enveloped',()=>{
 const oldNote=quoteNote('authentic note '+flatSevenQuoteMarker);
 const modern=quoteNote('authentic note',NEW_SALE_FEE_VERSION);
 for(const status of ['countered','declined','expired','withdrawn']){
   expect(offerFeeVersion(status,modern,'cash')).toBe(NEW_SALE_FEE_VERSION);
   expect(offerFeeVersion(status,oldNote,'cash')).toBe('legacy-tier');
   expect(offerFeeVersion(status,modern,'cash_and_trade')).toBe('legacy-tier');
 }
 expect(offerFeeVersion('pending',modern,'cash')).toBe('legacy-tier');
 expect(quoteRequired('countered',modern)).toBe(true);
 expect(displayQuoteNote(modern)).toBe('authentic note');
 expect(activeNegotiationFilter).toContain(flatSevenQuoteMarker);
 expect(calcVersionedMarketFees(40000,offerFeeVersion('countered',modern,'cash')).payoutCents).toBe(37200);
 expect(calcVersionedMarketFees(40000,offerFeeVersion('countered',oldNote,'cash')).payoutCents).toBe(37600);
});
it('seller projections are versioned, mixed trade fee unchanged, old order remains frozen',()=>{
 const o={type:'cash',amount:40000,direction:'received',feeVersion:NEW_SALE_FEE_VERSION} as Offer;
 expect(terms(o)).toMatchObject({feeCents:2800,payoutCents:37200,rate:.07});
 expect(terms({...o,feeVersion:'legacy-tier'})).toMatchObject({feeCents:2400,payoutCents:37600,rate:.06});
 expect(terms({...o,type:'cash_and_trade'})).toMatchObject({feeCents:2400,payoutCents:37600,tradeFee:499});
 const order={amount_cents:40000,shipping_cents:1000,platform_fee_cents:2400,seller_payout_cents:38600};
 expect(marketSellerPayout(order)).toBe(38600);
 expect(historicalOrderFee(order)).toEqual({cents:2400,rate:.06});
 expect(historicalOrderFee({...order,platform_fee_cents:1234})).toEqual({cents:1234,rate:null});
});
it('new publish and edited sale require minimum, unchanged low-price legacy and other tenants remain intact',()=>{
 const old={status:'active',listing_type:'sell',price_cents:1000}, below={...old,price_cents:2499};
 expect(newSaleListingMinimumError('guild',old,old)).toBeNull();
 expect(newSaleListingMinimumError('guild',old,below)).toContain('$25');
 expect(newSaleListingMinimumError('guild',{...old,status:'draft'},old)).toContain('$25');
 expect(newSaleListingMinimumError('other',old,below)).toBeNull();
 expect(newSaleListingMinimumError('guild',old,{...below,listing_type:'trade'})).toBeNull();
 expect(newSaleListingMinimumError('guild',old,{...below,price_cents:2500})).toBeNull();
});
