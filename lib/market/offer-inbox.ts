import { quoteRequired } from '@/apps/mobile/lib/separate-shipping';
import { dollars, shoeName, sizeLabel, wearLabel, type StoryShoe } from '@/apps/mobile/lib/market-stories';
import { calcVersionedMarketFees, calcMarketTradeFees, type SaleFeeVersion, NEW_SALE_FEE_VERSION } from './fees';

export type Direction = 'received' | 'sent';
export type InboxTab = Direction | 'history';
export type Pair = Pick<
  StoryShoe,
  'id' | 'price_cents' | 'size' | 'brand' | 'model' | 'wear_state' | 'condition' | 'status'
> & {
  image: string | null;
  shipping_cents: number;
};
export type Offer = {
  id: string;
  direction: Direction;
  pair: Pair;
  trade: Pair | null;
  type: 'trade' | 'cash' | 'cash_and_trade';
  amount: number | null;
  message: string | null;
  manualJourney?: boolean;
  quoteRequired?: boolean;
  feeVersion?: SaleFeeVersion;
  thread: string | null;
  buyer: string | null;
  status: string;
  created: string;
  expires: string;
  order: { id: string; status: string } | null;
  deal: { id: string; status: string } | null;
  proposals?: { id: string; price: string; sentAt: string; repliedAt: string | null }[];
  proposalsUnavailable?: boolean;
};
export { dollars, shoeName, sizeLabel, wearLabel };
export function offerStatus(o: Offer, now: number) {
  if (o.status !== 'pending' && !o.quoteRequired && !quoteRequired(o.status,o.message)) return o.status;
  if (o.status!=='pending' && o.status!=='countered') return o.status;
  return Date.parse(o.expires) > now ? 'pending' : 'expired';
}
export function remaining(expires: string, now: number) {
  const mins = Math.ceil((Date.parse(expires) - now) / 60000);
  if (!(mins > 0)) return 'Expired';
  return (mins >= 60 ? Math.floor(mins / 60) + 'h ' : '') + (mins % 60) + 'm left';
}
export function needsFollowup(o: Offer) {
  return (
    o.status === 'accepted' &&
    (o.order?.status === 'pending_payment' ||
      ['receiver_accepted', 'fees_pending', 'shipping', 'disputed'].includes(o.deal?.status ?? ''))
  );
}
export function inboxSections(offers: Offer[], now: number) {
  const sections: Record<InboxTab, Offer[]> = { received: [], sent: [], history: [] };
  for (const offer of offers) {
    const live = offerStatus(offer, now) === 'pending';
    if (live || needsFollowup(offer)) sections[offer.direction].push(offer);
    if (!live) sections.history.push(offer);
  }
  for (const key of ['received', 'sent'] as const) {
    sections[key].sort(
      (a, b) =>
        Number(needsFollowup(b)) - Number(needsFollowup(a)) || Date.parse(a.expires) - Date.parse(b.expires),
    );
  }
  sections.history.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  return sections;
}
export function canAccept(o: Offer, now: number) {
  return (
    !o.quoteRequired && !quoteRequired(o.status,o.message) &&
    o.direction === 'received' &&
    offerStatus(o, now) === 'pending' &&
    o.pair.status === 'active' &&
    (o.type === 'cash' || o.trade?.status === 'active') &&
    (o.type === 'trade' || (o.amount ?? 0) >= 100)
  );
}
export function terms(o: Offer) {
  const cash = o.type === 'trade' ? 0 : (o.amount ?? 0);
  const { feeCents, payoutCents, rate } = calcVersionedMarketFees(cash,o.type==='cash'&&o.feeVersion===NEW_SALE_FEE_VERSION?NEW_SALE_FEE_VERSION:'legacy-tier');
  const tradeFee =
    o.type === 'cash'
      ? 0
      : calcMarketTradeFees({
          bootAmountCents: cash,
          paysBootFee: o.direction === 'sent',
        }).totalFeeCents;
  return { cash, feeCents, payoutCents, rate, tradeFee, net: payoutCents - tradeFee };
}
export function counterDraft(o: Offer, cents: number | null) {
  if (o.type === 'trade') return 'Would you trade a different pair for my ' + shoeName(o.pair) + '?';
  if (!cents || cents < 100) return '';
  const amount = dollars(cents);
  return o.type === 'cash'
    ? 'Would you do ' + amount + ' for my ' + shoeName(o.pair) + '?'
    : 'Would you trade your ' +
        (o.trade ? shoeName(o.trade) : 'pair') +
        ' plus ' +
        amount +
        ' for my ' +
        shoeName(o.pair) +
        '?';
}
