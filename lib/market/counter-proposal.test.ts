import { describe, expect, it } from 'vitest';
import { encodeCounterProposal,readCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
describe('nonbinding counter proposal card',()=>{
  it('keeps the amount and note together, without a shipping amount or payment action',()=>{
    const body=encodeCounterProposal(21500,'Thank you');
    expect(readCounterProposal(body)).toEqual({price:'$215.00',note:'Thank you'});
    expect(body).toContain('Buyer-paid tracked shipping');
    expect(readCounterProposal(encodeCounterProposal(10000,''))).toEqual({price:'$100.00',note:''});
  });
  it('identifies the cash adjustment on a mixed proposal without changing the trade pair',()=>{
    const body=encodeCounterProposal(21500,'Thank you',true);
    expect(body).toContain('Cash adjustment for the same offered pair');
    expect(readCounterProposal(body)).toEqual({price:'$215.00',note:'Thank you'});
  });
  it('never treats arbitrary chat as an accepted counter',()=>{
    expect(readCounterProposal('Would you do $215?')).toBeNull();
    expect(readCounterProposal('Counter proposal: $215.00\nFree shipping')).toBeNull();
    for(const amount of [null,NaN,0,99,100.5,2147483648]) expect(()=>encodeCounterProposal(amount,'')).toThrow();
    expect(()=>encodeCounterProposal(10000,'call 123-456-7890')).toThrow();
    expect(()=>encodeCounterProposal(10000,'x'.repeat(501))).toThrow();
  });
});
