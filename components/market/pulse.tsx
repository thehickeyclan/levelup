import type { SupabaseClient } from '@supabase/supabase-js';
import { founderIds, inventorySplit } from '@/lib/market/pulse';
export async function MarketPulse({ db, tenant }: { db: SupabaseClient; tenant: string }) {
  const ids = founderIds(process.env.GUILD_MARKET_FOUNDER_IDS);
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const count = (table: string) =>
    db.from(table).select('id', { count: 'exact', head: true }).eq('tenant_slug', tenant);
  const events = (kind: string) => count('market_collector').eq('kind', kind);
  const [pairs, wants, activity, misses, offers, dms, orders, trades, issues, privatePairs] =
    await Promise.all([
      db
        .from('market_listings')
        .select('id,seller_id,listing_type,open_to_trade,price_cents,locked_buyer_id', { count: 'exact' })
        .eq('tenant_slug', tenant)
        .eq('status', 'active')
        .order('id')
        .limit(500),
      events('want'),
      db
        .from('market_collector')
        .select('owner_id', { count: 'exact' })
        .eq('tenant_slug', tenant)
        .eq('kind', 'active')
        .gte('created_at', since)
        .order('id')
        .limit(900),
      events('miss').gte('created_at', since),
      count('market_offers').gte('created_at', since),
      db
        .from('guild_threads')
        .select('id,guild_messages!inner(id)', { count: 'exact', head: true })
        .eq('tenant_slug', tenant)
        .eq('thread_type', 'listing_dm')
        .gte('created_at', since),
      count('market_orders').eq('status', 'completed').gte('delivered_at', since),
      count('market_trades').eq('status', 'completed').gt('revision', 0).gte('updated_at', since),
      db
        .from('market_trades')
        .select('id,fulfillment')
        .eq('tenant_slug', tenant)
        .eq('status', 'disputed')
        .order('id')
        .limit(50),
      events('private'),
    ]);
  const listings = pairs.data && pairs.count === pairs.data.length ? inventorySplit(pairs.data, ids) : null;
  const active =
    activity.data && activity.data.length === activity.count
      ? new Set(activity.data.map((e) => e.owner_id)).size
      : null;
  const metrics = [
    ['Public listings', pairs.count],
    ['Founder listings', listings?.founder],
    ['Other listings', listings?.other],
    ['Other sellers', listings?.sellers],
    ['Buy now', listings?.buy],
    ['Trade enabled', listings?.trade],
    ['Wanted', wants.count],
    ['Private records', privatePairs.count],
    ['Collectors editing lists · 7d', active],
    ['Empty search hours · 7d', misses.count],
    ['DMs started · 7d', dms.count],
    ['Offers made · 7d', offers.count],
    ['Orders confirmed · 7d', orders.count],
    ['Trades received · 7d', trades.count],
  ];
  return (
    <section className="my-5 space-y-3">
      <h2 className="text-xl font-bold">Market activity</h2>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-7">
        {metrics.map(([name, n]) => (
          <div key={name} className="rounded-xl border p-3">
            <strong className="block text-2xl">{n ?? '—'}</strong>
            <span className="text-xs">{name}</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {!ids.length ? 'Founder inventory unclassified. Configure Guild founder account IDs. ' : ''}Dashes
        mean unavailable. Buy and trade counts can overlap. Empty searches count once per signed-in shopper
        per hour. No search text is stored. Cash trades may also have an order.
      </p>
      {issues.error && <p>Trade issues unavailable. Check the database connection.</p>}
      {issues.data?.map((t) => (
        <p className="rounded-xl border border-amber-500 p-3 break-all" key={t.id}>
          Paused trade {t.id} · {t.fulfillment?.issue?.reason} · {t.fulfillment?.issue?.opened}
        </p>
      ))}
    </section>
  );
}
