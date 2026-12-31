import { expect,it } from 'vitest';
import { sellerFees,sellerSteps,tradeFees } from '../../apps/mobile/lib/market-terms';
import { marketHelp } from '../../apps/mobile/lib/market-guide';
import { calcMarketFees } from './fees';
it('documents actual fee tiers and unchanged trade pricing',()=>{expect([9999,10000,19999,20000,39999,40000].map(n=>calcMarketFees(n).rate)).toEqual([.1,.08,.08,.07,.07,.06]);expect(sellerFees).toContain('Unlimited free listings');expect(sellerFees).toContain('no separate card processing fee');expect(sellerFees).not.toMatch(/9%|25%|eBay|first sale/i);expect(tradeFees).toContain('$4.99 per person');expect(tradeFees).toContain('3%');});
it('discloses current seller-paid postage, manual payout and old orders',()=>{expect(sellerSteps).toContain('automatic direct Stripe payouts are not active');expect(marketHelp.find(row=>row[0]==='shipping')?.[2]).toContain('not automatically quoted');expect(marketHelp.find(row=>row[0]==='payouts')?.[2]).toContain('Existing accepted orders keep their original amounts');});
