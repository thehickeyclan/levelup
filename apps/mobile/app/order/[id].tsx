import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  canShip,
  handoffGuide,
  labelGuide,
  pirateShipUrl,
  trackingId,
  SHIPPING_CARRIERS,
  type MarketShippingCarrier,
} from '@/lib/market-shipping';
import { apiFetch } from '@/lib/api';
import { payable, zonedDeadline } from '@/lib/market-order-presentation';
import { marketColors as colors, typography } from '@/lib/theme';

type OrderDetail = {
  trade_id?: string | null;
  fee_trade?: string | null;
  deadline?: string | null;
  size_us?: number | null;
  id: string;
  order_ref?: string | null;
  status: string;
  status_label: string;
  amount_cents: number;
  shipping_cents?: number | null;
  created_at?: string | null;
  shipped_at?: string | null;
  delivered_at?: string | null;
  listing_id: string;
  listing_title: string;
  listing_image?: string | null;
  role: 'buyer' | 'seller';
  shipping_carrier?: string | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
  shipping_address_formatted?: string | null;
  can_add_tracking?: boolean;
  can_mark_received?: boolean;
  can_review_counterparty?: boolean;
  thread_id?: string | null;
  payout_cents?: number | null;
  payout_paid_at?: string | null;
  payout_method?: string | null;
  payout_status?: 'paid' | 'ready' | 'pending' | 'na' | null;
};

function payoutStatusLine(order: OrderDetail): string {
  if (order.payout_status === 'paid') {
    const when = order.payout_paid_at
      ? new Date(order.payout_paid_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : '';
    const method =
      order.payout_method && order.payout_method !== 'other' ? ` via ${order.payout_method}` : '';
    return `Sent${method}${when ? ` · ${when}` : ''}`;
  }
  if (order.payout_status === 'ready')
    return 'Delivery confirmed. Guild checks payment, trade receipts and open issues before payout.';
  return 'Waiting for delivery confirmation. If the buyer is unresponsive, contact info@wrestlingguild.com with the order number.';
}

type ReviewState = {
  canReviewCounterparty: boolean;
  direction: 'buyer' | 'seller';
  review: {
    id: string;
    rating: number;
    comment?: string | null;
    tags?: string[] | null;
    created_at: string;
  } | null;
  tagOptions: string[];
};

function formatMoney(cents: number | null | undefined) {
  if (cents == null) return '$0';
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(value?: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

export default function OrderDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [tracking, setTracking] = useState('');
  const [carrier, setCarrier] = useState<MarketShippingCarrier | ''>('');
  useEffect(() => {
    setCarrier('');
    setTracking('');
  }, [id]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const [orderRes, reviewRes] = await Promise.all([
        apiFetch<{ order: OrderDetail }>(`/api/market/orders/${id}`),
        apiFetch<ReviewState>(`/api/market/orders/${id}/review`).catch(() => null),
      ]);
      setOrder(orderRes.order);
      setReview(reviewRes);
      setComment(reviewRes?.review?.comment ?? '');
      setSelectedTags(reviewRes?.review?.tags ?? []);
      if (reviewRes?.review?.rating) setRating(reviewRes.review.rating);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load order');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  async function saveTracking() {
    if (!id || !order || order.id !== id || !canShip(order) || !carrier || !trackingId(tracking) || saving)
      return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: OrderDetail }>(`/api/market/orders/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tracking_number: tracking.trim(), carrier }),
      });
      setOrder(res.order);
      Alert.alert('Order updated', 'Tracking was saved and the buyer was notified.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save tracking');
    } finally {
      setSaving(false);
    }
  }

  const [problem, setProblem] = useState('');
  async function fileIssue() {
    if (!order || !problem.trim() || saving) return;
    setSaving(true);
    try {
      await apiFetch('/api/market/orders/' + order.id + '/dispute', {
        method: 'POST',
        body: JSON.stringify({ details: problem.trim() }),
      });
      setProblem('');
      await load();
      Alert.alert('Report sent', 'Guild staff can review your order.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      setSaving(false);
    }
  }
  async function pay() {
    if (!order || saving || order.role !== 'buyer' || order.status !== 'pending_payment' || !payable(order.deadline, Date.now())) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ checkoutUrl?: string }>('/api/market/checkout', {
        method: 'POST',
        body: JSON.stringify({
          listingId: order.listing_id,
          orderId: id,
          totalCents: order.amount_cents + (order.shipping_cents ?? 0),
        }),
      });
      if (!res.checkoutUrl) throw Error('Check Orders before trying again.');
      await WebBrowser.openBrowserAsync(res.checkoutUrl);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start payment.');
    } finally {
      setSaving(false);
    }
  }
  async function markReceived() {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: OrderDetail }>(`/api/market/orders/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'received' }),
      });
      setOrder(res.order);
      await load();
      Alert.alert('Order complete', 'Thanks — the seller can now be paid per Guild Market policy.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete order');
    } finally {
      setSaving(false);
    }
  }

  async function submitReview() {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ review: ReviewState['review'] }>(`/api/market/orders/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment, tags: selectedTags }),
      });
      setReview((current) =>
        current ? { ...current, review: res.review, canReviewCounterparty: false } : current,
      );
      Alert.alert('Feedback saved', 'Your review was added to the marketplace history.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save review');
    } finally {
      setSaving(false);
    }
  }

  function toggleTag(tag: string) {
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag].slice(0, 4),
    );
  }

  if (loading && !order) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error ?? 'Order not found'}</Text>
      </View>
    );
  }

  const shipment = order.tracking_number ? (
    <>
      <Text selectable style={styles.line}>
        Tracking · {order.tracking_number}
      </Text>
      {order.tracking_url && (
        <Pressable
          accessibilityRole="link"
          style={styles.secondaryButton}
          onPress={() =>
            order.tracking_url &&
            Linking.openURL(order.tracking_url).catch(() =>
              Alert.alert('Copy …10322 tokens truncated…ed recipient, unknown role or failed lookup as ineligible.

### Trade receipts

Payment callbacks verify both fee sessions against the tenant, trade, payer, amount and charge. A cash order with a reversed fee keeps its payment intent under dispute. Only the winning fees_pending to shipping transition emits a payment update. The installed guild_sync_swap trigger handles inventory and linked order status. The participant endpoint uses revision checks and opposite-side receipts. A provider outage blocks advancement while issue reporting stays available. The legacy completion status alone cannot authorize settlement. No new delivery addresses are exposed. Support must confirm unresolved shipping details outside chat.

### Subscription recovery in the sandbox

Only a matching, paid, non-refunded direct booking created after explicit agreement can claim a start. The claim records the original terms, customer, merchant and booking. On retry, reconcile all provider subscription statuses for that customer first. Only retry an unchanged claim using the original idempotency key within an hour. After that, reconcile only. A competing write cannot erase a recorded result. A subscription ID alone never grants access.

Live billing remains disabled. The tests use an in-memory versioned store and a simulated provider. Before live activation require a durable atomic journal, signed event routing, explicit terms, entitlement and cancellation reconciliation, payment failure recovery, grandfathering checks, and test-mode provider validation. Pending, canceled and incomplete invoices cannot silently enroll an existing customer.

## Market indexing

Start with the tenant-scoped market_stock view, limited to active unlocked inventory with stock. Read only product facts for search. Published offers in market_listings are separate from private pairs in market_collector. The latter is never a source. No seller accounts, conversations, free-form descriptions, youth details or payment data in the search projection. Only fixed-price sales with positive integer cents, a model, available size and HTTPS photo get Product and Offer. Recheck listing state before loading photos. Keep checkout authority in the existing transaction code.

Brand and model guides require three pairs and two sizes. A model group identical to the whole brand is suppressed. Filters share the Market canonical. Each pair uses its own canonical regardless of preselected size. The search directory is bounded at 500 listings. Split into stable sitemap pages before that threshold. Verify private routes using existing auth tests. Robots directives are crawl hints only.

### Native entry candidate

Root entry waits for restored authentication; ordinary login uses the same role-aware destination. Explicit listing/size and coach booking/request intents take priority. No foreground reset, new authorization, association changes, or data migration. Market uses the existing discover endpoint's date-ordered branch and eligible product records; pull-to-refresh resets the discover page without changing listing data. Native splash color and real Guild mark come from existing assets; fade respects reduced motion and hides when fonts/navigation are ready. The existing coach/family Home, deep-link handler, cart, alerts and alert links remain intact.

### Owner Market cockpit (release candidate)
`/admin/market?view=overview&period=day` and the `/admin/market/overview` entry require the existing authenticated Guild admin role and exact server-only `GUILD_MARKET_OWNER_ID`. Missing configuration denies access. The dynamic server page reuses the existing admin client after authorization; no new endpoints or grants. Bounded queries use exact counts and explicit Guild scope; failed or truncated results are unavailable. ET calendar windows compare equal elapsed time (week starts Monday). Orders/offers are creation cohorts with current status, not historical status transitions. Live listing/follow snapshots are explicitly separate from period history. Recorded fee totals are not reconciled revenue or contribution. Geographic unique visitors and period listing traffic require a verified supported analytics integration; link to existing Vercel project instead. No analytics tracking, database change or payment changes.

Owner traffic follow-up: server-only adapter at `lib/market/owner-traffic.ts`, called after the existing exact owner/admin gate. Fixed project/team scope; existing secret-backed credential; GET only, no-store and bounded request timeout. No API route, migration, service-role grant, telemetry, or native change. Vercel Pro project already has analytics enabled; no plan upgrade required for the documented endpoints. No provider payload or secret is rendered. See METRICS for range/overflow behavior.

### Accepted cash offer communication candidate

Only the winning status transition invokes the normal acceptance traffic. The persisted order supplies item amount, postage, creation time and route IDs. The CTA is deliberately “Complete purchase” so no final tax or postage change can be silently promised. Order-specific details go only to a confirmed auth email and matching confirmed phone; the link itself never authenticates. Buyer-only checkout retains login intent and checks the order deadline and state. Provider acceptance does not prove delivery. No global retry/backfill; provider idempotency protects the email attempt. Existing checkout, payout and trade mechanics are unchanged.
