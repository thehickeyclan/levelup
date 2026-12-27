import { describe, it, expect } from 'vitest';
import { canShip, trackingUrl, trackingId, pirateShipUrl, SHIPPING_CARRIERS } from './shipping';

describe('Seller postage', () => {
  it('offers the external service separately from carriers without sending order details', () => {
    expect(pirateShipUrl).toBe('https://www.pirateship.com/');
    expect(SHIPPING_CARRIERS.map((c) => c.value)).toEqual(['usps', 'ups', 'fedex', 'other']);
  });
  it('only allows a paid seller with tracking enabled', () => {
    const seller = { role: 'seller', status: 'paid', can_add_tracking: true };
    expect(canShip(seller)).toBe(true);
    for (const change of [
      { role: 'buyer' },
      { status: 'pending_payment' },
      { status: 'shipped' },
      { status: 'disputed' },
      { can_add_tracking: false },
    ])
      expect(canShip({ ...seller, ...change })).toBe(false);
  });
  it('makes links for the carrier on the label', () => {
    expect(trackingUrl('ups', '1Z 123-456')).toBe('https://www.ups.com/track?tracknum=1Z123456');
    expect(trackingUrl('usps', '9400 1234')).toBe(
      'https://tools.usps.com/go/TrackConfirmAction?tLabels=94001234',
    );
    expect(trackingUrl('fedex', '012345678901')).toBe(
      'https://www.fedex.com/fedextrack/?trknbr=012345678901',
    );
    expect(trackingUrl('other', '123456789')).toBeNull();
    expect(trackingId(' 001-234 567 ')).toBe('001234567');
    for (const invalid of [null, {}, 'https://example.com/123456', '12345', 'any text', '9'.repeat(41)])
      expect(trackingId(invalid)).toBeNull();
  });
});
