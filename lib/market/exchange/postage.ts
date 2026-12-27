import type { ShippingAddress } from '../shipping';
import type { ParcelScan } from './inspection';

type Parcel = { length: number; width: number; height: number; weight: number };
type Shipment = {
  id: string;
  mode: string;
  reference: string;
  rates: { id: string; currency: string; rate: string; carrier: string }[];
  postage_label?: { label_url: string };
  tracking_code?: string;
  tracker?: {
    shipment_id: string;
    tracking_code: string;
    status: string;
    tracking_details: { status: string; datetime: string }[];
  };
};
function address(a: ShippingAddress) {
  if (![a.name, a.line1, a.city, a.state, a.zip].every((v) => v?.trim())) throw Error('Incomplete address');
  return {
    name: a.name,
    street1: a.line1,
    street2: a.line2,
    city: a.city,
    state: a.state,
    zip: a.zip,
    country: 'US',
  };
}

// Test-only. No live key, personal address, or label URL belongs in logs.
export function testPostage(key: string, request: typeof fetch = fetch) {
  if (!key.startsWith('EZTK')) throw Error('EasyPost test key required');
  async function call(path: string, reference: string, body?: object): Promise<Shipment> {
    const response = await request('https://api.easypost.com/v2/shipments' + path, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'),
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Shipping request failed');
    const shipment = (await response.json()) as Shipment;
    if (
      shipment.mode !== 'test' ||
      shipment.reference !== reference ||
      !/^shp_\w+$/.test(shipment.id) ||
      (path && path.split('/')[1] !== shipment.id)
    )
      throw Error('Shipment mismatch');
    return shipment;
  }
  const path = (id: string) => {
    if (!/^shp_\w+$/.test(id)) throw Error('Invalid shipment');
    return '/' + id;
  };
  return {
    async quote(order: string, from: ShippingAddress, to: ShippingAddress, parcel: Parcel, budget: number) {
      if (
        !order ||
        !Number.isSafeInteger(budget) ||
        budget < 1 ||
        ![parcel.length, parcel.width, parcel.height, parcel.weight].every((n) => Number.isFinite(n) && n > 0)
      )
        throw Error('Check shipping budget and parcel');
      const s = await call('', order, {
        shipment: { reference: order, from_address: address(from), to_address: address(to), parcel },
      });
      const rate = s.rates
        .filter(
          (r) =>
            r.currency === 'USD' &&
            ['USPS', 'UPS', 'FedEx'].includes(r.carrier) &&
            /^\d+(\.\d{1,2})?$/.test(r.rate) &&
            Number(r.rate) > 0,
        )
        .sort((a, b) => Number(a.rate) - Number(b.rate))[0];
      if (!rate || Math.round(Number(rate.rate) * 100) !== budget)
        throw Error('Requote shipping before charging the buyer');
      return { shipment: s.id, rate: rate.id, cents: budget, order };
    },
    // Persist the quote first. After a timeout always retrieve this same shipment.
    async label(quote: { order: string; shipment: string; rate: string; cents: number }) {
      const url = path(quote.shipment);
      let s = await call(url, quote.order);
      if (!s.postage_label) {
        const rate = s.rates.find((r) => r.id === quote.rate);
        if (!rate || rate.currency !== 'USD' || Math.round(Number(rate.rate) * 100) !== quote.cents)
          throw Error('Shipping quote changed');
        s = await call(url + '/buy', quote.order, { rate: { id: quote.rate } });
      }
      if (!s.tracking_code || !s.postage_label?.label_url?.startsWith('https://'))
        throw Error('Label not ready');
      return { tracking: s.tracking_code, url: s.postage_label.label_url };
    },
    async scan(order: string, shipment: string): Promise<ParcelScan> {
      const s = await call(path(shipment), order);
      const t = s.tracker;
      if (!t || t.shipment_id !== shipment || !s.tracking_code || t.tracking_code !== s.tracking_code)
        throw Error('Unverified tracker');
      const status = t.status;
      const delivery = t.tracking_details
        .filter((x) => x.status === 'delivered')
        .map((x) => Date.parse(x.datetime));
      const moved = t.tracking_details.some((x) => !['pre_transit', 'unknown'].includes(x.status));
      return {
        shipment,
        tracking: t.tracking_code,
        status:
          status === 'delivered' ||
          status === 'in_transit' ||
          status === 'out_for_delivery' ||
          (status === 'pre_transit' && !moved)
            ? status
            : 'unknown',
        deliveredAt: delivery.length ? Math.min(...delivery) : undefined,
      };
    },
  };
}
