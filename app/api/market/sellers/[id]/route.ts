import { handleDb, handlesEnabled, editorState } from '@/lib/market/storefront-handles';
import { NextRequest, NextResponse } from 'next/server';
import { memberBadge } from '@/apps/mobile/lib/collector';
import { optionalMarketUser, marketServer } from '@/lib/market/auth';
import { getSellerProfile } from '@/lib/market/seller';
import { fetchMarketSellerSoldHistory, type MarketSellerStats } from '@/lib/market/seller-reputation';
import { fetchSellerActiveInventory } from '@/lib/market/seller-inventory';
import { fetchCollectionValuation } from '@/lib/market/collection-valuation';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Seller profiles are public browse data (guests can already see every
  // listing); following and own-profile extras still require sign-in.
  const ctx = await optionalMarketUser();
  if ('error' in ctx && ctx.error) return ctx.error;
  const { db: supabase, tenant, user } = ctx;
  const { id: sellerId } = await params;

  const handles = handleDb(tenant.slug);
  const seller = await getSellerProfile(tenant.slug, sellerId, handles);

  const isOwnProfile = user?.id === sellerId;

  const db = marketServer(tenant.slug);
  const [sales, history, feedback, inventory, followerCountRes, followingRes, collectionValuation] =
    await Promise.all([
      db
        .from('market_orders')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_slug', tenant.slug)
        .eq('seller_id', sellerId)
        .eq('status', 'completed'),
      fetchMarketSellerSoldHistory(supabase, sellerId),
      db
        .from('market_seller_reviews')
        .select('id,rating,created_at,market_orders!inner(tenant_slug,seller_id,status)', { count: 'exact' })
        .eq('seller_id', sellerId)
        .eq('market_orders.seller_id', sellerId)
        .eq('market_orders.tenant_slug', tenant.slug)
        .eq('market_orders.status', 'completed')
        .order('created_at', { ascending: false })
        .order('id')
        .limit(250),
      fetchSellerActiveInventory(supabase, sellerId, tenant.slug),
      supabase
        .from('market_seller_follows')
        .select('id', { count: 'exact', head: true })
        .eq('seller_id', sellerId),
      user && !isOwnProfile
        ? supabase
            .from('market_seller_follows')
            .select('id')
            .eq('follower_id', user.id)
            .eq('seller_id', sellerId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      isOwnProfile ? fetchCollectionValuation(supabase, sellerId, tenant.slug) : Promise.resolve(null),
    ]);

  const soldIds = history.length
    ? await db
        .from('market_listings')
        .select('id')
        .eq('tenant_slug', tenant.slug)
        .eq('seller_id', sellerId)
        .in(
          'id',
          history.map((p) => p.listingId),
        )
    : null;
  const soldHistory = history.filter((p) => soldIds?.data?.some((l) => l.id === p.listingId));
  const ratings = feedback.data || [],
    total = feedback.count ?? 0;
  const reviews = ratings
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      rating: r.rating,
      createdAt: r.created_at,
      comment: null,
      tags: [],
      buyerLabel: 'Buyer',
    }));
  const stats: MarketSellerStats = {
    salesCount: sales.count ?? 0,
    reviewCount: total,
    memberSince: null,
    averageRating:
      total && total === ratings.length ? ratings.reduce((n, r) => n + r.rating, 0) / total : null,
    positivePercent:
      total && total === ratings.length
        ? Math.round((100 * ratings.filter((r) => r.rating >= 4).length) / total)
        : null,
  };
  const { data: pinRows } = await marketServer(tenant.slug)
    .from('market_collector')
    .select('details,key')
    .eq('tenant_slug', tenant.slug)
    .eq('owner_id', sellerId)
    .eq('kind', 'pin')
    .order('key')
    .limit(3);
  const live = new Set(
    [...inventory.forSale, ...inventory.trading, ...inventory.collection].map((p) => p.id),
  );
  const pins = [...new Set((pinRows ?? []).map((p) => p.details.listing).filter((id) => live.has(id)))];
  const editor = isOwnProfile && handles && handlesEnabled()
    ? await editorState(handles, tenant.slug, sellerId, live.size > 0).catch(() => undefined)
    : undefined;
  return NextResponse.json({
    editor,
    pins,
    slots: isOwnProfile
      ? Object.fromEntries(
          (pinRows ?? [])
            .filter((p) => live.has(p.details.listing))
            .map((p) => [p.details.listing, Number(p.key)]),
        )
      : undefined,
    founding: live.size > 0 && memberBadge(process.env.GUILD_FOUNDING_COLLECTORS, sellerId),
    seller,
    stats,
    soldHistory,
    reviews,
    inventory,
    followerCount: followerCountRes.count ?? 0,
    following: isOwnProfile ? false : Boolean(followingRes.data),
    viewer: { isOwnProfile },
    collectionValuation,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
