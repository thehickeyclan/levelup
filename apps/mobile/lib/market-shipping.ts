export type MarketShippingCarrier = 'usps' | 'ups' | 'fedex' | 'other';

export const SHIPPING_CARRIERS: readonly { value: MarketShippingCarrier; label: string }[] = [
  { value: 'usps', label: 'USPS' },
  { value: 'ups', label: 'UPS' },
  { value: 'fedex', label: 'FedEx' },
  { value: 'other', label: 'Other' },
];

export function normalizeCarrier(raw: string | null | undefined): MarketShippingCarrier {
  const s = (raw ?? '').toLowerCase().trim();
  if (s === 'usps' || s.includes('postal') || s.includes('post office')) return 'usps';
  if (s === 'ups') return 'ups';
  if (s === 'fedex' || s.includes('federal express')) return 'fedex';
  return 'other';
}

/** Strip spaces/dashes for carrier lookup URLs where needed. */
export function cleanTrackingNumber(raw: string): string {
  return raw.replace(/[\s-]+/g, '');
}

export function trackingUrl(carrier: MarketShippingCarrier, trackingNumber: string): string | null {
  const n = cleanTrackingNumber(trackingNumber);
  if (!n) return null;
  switch (carrier) {
    case 'usps':
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}`;
    case 'ups':
      return `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}`;
    case 'fedex':
      return `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}`;
    default:
      return null;
  }
}

export const pirateShipUrl = 'https://www.pirateship.com/';
export const labelGuide =
  'Buy a label through Pirate Ship or another service. Already have one? Use the carrier printed on it.';
export const handoffGuide =
  'Only mark shipped after you give the package to the carrier. This sends tracking to the buyer.';

export function canShip(order: { role: string; status: string; can_add_tracking?: boolean }) {
  return order.role === 'seller' && order.status === 'paid' && order.can_add_tracking === true;
}

// Carriers use overlapping formats. Validate the entry without guessing a carrier.
export function trackingId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = cleanTrackingNumber(raw);
  return /^[a-z0-9]{6,40}$/i.test(id) && /[0-9]/.test(id) ? id : null;
}
