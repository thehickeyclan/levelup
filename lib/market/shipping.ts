export * from '../../apps/mobile/lib/market-shipping';

export function orderStatusLabel(status: string): string {
  switch (status) {
    case 'pending_payment':
      return 'Awaiting payment';
    case 'paid':
      return 'Paid — ship soon';
    case 'shipped':
      return 'Tracking added · Check the carrier for scans';
    case 'delivered':
      return 'Delivered';
    case 'completed':
      return 'Completed';
    case 'disputed':
      return 'Disputed';
    case 'refunded':
      return 'Refunded';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status.replace(/_/g, ' ');
  }
}

export type ShippingAddress = {
  name?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zip?: string;
};

export function formatShippingAddress(addr: ShippingAddress | null | undefined): string {
  if (!addr) return 'No address on file';
  const lines = [
    addr.name,
    addr.line1,
    addr.line2,
    [addr.city, addr.state, addr.zip].filter(Boolean).join(', '),
  ].filter(Boolean);
  return lines.join('\n');
}
