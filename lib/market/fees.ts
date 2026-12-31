import { calcMarketFees } from '../../apps/mobile/lib/market-fees';
export * from '../../apps/mobile/lib/market-fees';

// The seller buys postage. Only the pair is commissionable. Legacy reservations
// stored just the item proceeds. Normalize unpaid rows once, preserving history.
export function marketSellerPayout(order: Record<string, unknown>): number | null {
  const { amount_cents: price, shipping_cents: shipping, seller_payout_cents: stored } = order;
  if (typeof stored !== 'number' || !Number.isSafeInteger(stored) || stored < 0) return null;
  if (order.seller_paid_at) return stored;
  if (
    typeof price !== 'number' ||
    !Number.isSafeInteger(price) ||
    price < 100 ||
    typeof shipping !== 'number' ||
    !Number.isSafeInteger(shipping) ||
    shipping < 0 ||
    !Number.isSafeInteger(price + shipping)
  )
    return null;
  const { feeCents, payoutCents } = calcMarketFees(price);
  if (feeCents !== order.platform_fee_cents) return null;
  const due = payoutCents + shipping;
  return stored === payoutCents || stored === due ? due : null;
}

// Display only persisted order economics. No recomputation or write to an existing order.
export function historicalOrderFee(order:Record<string,unknown>) {
 const fee=order.platform_fee_cents,price=order.amount_cents;
 if(typeof fee!=='number'||!Number.isSafeInteger(fee)||fee<0||typeof price!=='number'||!Number.isSafeInteger(price)||price<100||fee>price)return null;
 const legacy=calcMarketFees(price);
 return {cents:fee,rate:legacy.feeCents===fee?legacy.rate:null};
}
