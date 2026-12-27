'use client';

import { orderAmountLabel } from '@/lib/market/checkout-state';
import { useState } from 'react';
import Link from 'next/link';
import { formatEST } from '@/lib/format-date';
import { MarketSubNav } from '@/components/market/market-sub-nav';
import { cn } from '@/lib/utils';

export type MarketOrderRow = {
  id: string;
  order_ref: string;
  status: string;
  amount_cents: number;
  shipping_cents: number;
  seller_payout_cents: number | null;
  created_at: string;
  listing_id: string;
  listing_title: string;
  listing_image_url: string | null;
  is_buyer: boolean;
  can_add_tracking: boolean;
  can_confirm_delivery: boolean;
};

function statusChip(status: string): { label: string; className: string } {
  switch (status) {
    case 'pending_payment':
      return { label: 'Awaiting payment', className: 'text-muted-foreground border-border' };
    case 'paid':
      return { label: 'Paid', className: 'text-amber-400 border-amber-500/40' };
    case 'shipped':
      return { label: 'Shipped', className: 'text-blue-400 border-blue-500/40' };
    case 'completed':
      return { label: 'Complete', className: 'text-emerald-400 border-emerald-500/40' };
    case 'cancelled':
      return { label: 'Cancelled', className: 'text-muted-foreground border-border' };
    case 'disputed':
      return { label: 'Disputed', className: 'text-red-400 border-red-500/40' };
    default:
      return { label: status.replace(/_/g, ' '), className: 'text-muted-foreground border-border' };
  }
}

function OrderRow({ order }: { order: MarketOrderRow }) {
  const totalPaid = order.amount_cents + order.shipping_cents;
  const chip = statusChip(order.status);
  return (
    <div className="bg-card rounded-xl p-3 flex gap-3 border border-border">
      <Link href={`/market/orders/${order.id}`} className="flex gap-3 flex-1 min-w-0">
        <div className="w-12 h-12 rounded-lg bg-muted shrink-0 overflow-hidden">
          {order.listing_image_url ? (
            <img src={order.listing_image_url} alt="" className="w-full h-full object-cover" />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-mono break-all text-xs text-muted-foreground">{order.order_ref}</p>
          <p className="text-sm font-medium text-foreground truncate">{order.listing_title}</p>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span className={cn('text-xs border rounded-full px-2 py-0.5', chip.className)}>
              {chip.label}
            </span>
            <span className="text-xs text-muted-foreground">
              {formatEST(new Date(order.created_at), 'MMM d, yyyy')}
            </span>
          </div>
          <p className="text-sm text-accent mt-1">
            {!order.is_buyer && order.seller_payout_cents == null ? 'Payout under review' : orderAmountLabel(
              order.status,
              order.is_buyer ? totalPaid : order.seller_payout_cents!,
              order.is_buyer
            )}
          </p>
        </div>
      </Link>
      <div className="shrink-0 flex flex-col gap-2">
        {order.status === 'pending_payment' && order.is_buyer && (
          <Link className="market-action" href={'/market/orders/' + order.id}>
            Review
          </Link>
        )}
        {(order.can_add_tracking || order.can_confirm_delivery) && (
          <Link className="market-action" href={'/market/orders/' + order.id}>
            {order.can_add_tracking ? 'Ship' : 'Review'}
          </Link>
        )}
      </div>
    </div>
  );
}

export function MarketOrdersClient({
  orders,
  showSuccess,
  pendingOffers,
}: {
  orders: MarketOrderRow[];
  showSuccess: boolean;
  pendingOffers: number;
}) {
  const [tab, setTab] = useState<'buying' | 'selling'>('buying');

  const buying = orders.filter((o) => o.is_buyer);
  const selling = orders.filter((o) => !o.is_buyer);
  const visible = tab === 'buying' ? buying : selling;

  return (
    <div className="min-h-screen pb-24 bg-background">
      <div className="max-w-lg mx-auto px-4 pt-6 space-y-4">
        <h1 className="text-2xl font-bold text-foreground">Orders</h1>
        <MarketSubNav pendingOffers={pendingOffers} />

        {showSuccess ? (
          <p className="text-sm text-accent bg-accent/10 border border-accent/30 rounded-lg p-3">
            Check the payment status on your order.
          </p>
        ) : null}

        <div className="flex gap-2">
          {(['buying', 'selling'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                'min-h-11 rounded-full px-4 py-1.5 text-sm font-medium',
                tab === t ? 'bg-accent text-accent-foreground' : 'border border-border text-muted-foreground'
              )}
            >
              {t === 'buying' ? 'Buying' : 'Selling'}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8">No orders in this tab yet.</p>
        ) : (
          <div className="space-y-2 pb-4">
            {visible.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
