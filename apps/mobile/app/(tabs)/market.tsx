import { searchSize, sizeSuffix } from '@/lib/market-intent';
import { dealGuide } from '@/lib/market-terms';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useStock } from '@/lib/use-stock';
import { useEffect } from 'react';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { latestPairs, marketStockType } from '@/lib/market-home';
import { Ionicons } from '@expo/vector-icons';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { promptSignIn } from '@/lib/guest';
import { useMarketOfferCount } from '@/lib/use-market-offer-count';
import { marketColors as colors, typography } from '@/lib/theme';
import { matchesStock, validSize } from '@/lib/collector';
import { brandChoices, matchesBrand } from '@/lib/market-brand-filter';
import { MarketStory } from '@/components/market-story';
import {
  photos,
  canBuy,
  canTrade,
  takesOffers,
  isCollection,
  isRare,
  cardCover,
  storyReels,
  shoeName,
  sizeLabel,
  pairLabel,
  wearLabel,
  offerLabel,
  safetyTip,
  photoTip,
  type Reel,
  type StoryShoe,
} from '@/lib/market-stories';

type Listing = StoryShoe & { title: string };
const filters = [
  ['all', 'Shop'],
  ['sell', 'Buy now'],
  ['trade', 'Trade'],
  ['offer', 'Offers'],
  ['grails', 'Rare'],
  ['collection', 'Showcase'],
] as const;
type MarketFilter = (typeof filters)[number][0];

export default function MarketScreen() {
  const router = useRouter();
  const { session, isCoachView } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [heartedIds, setHeartedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [brand, setBrand] = useState('');
  const [brands, setBrands] = useState<string[]>([]);
  const [brandPicker, setBrandPicker] = useState(false);
  const loadVersion = useRef(0);
  const lastFeed = useRef(0);
  const [atLimit, setAtLimit] = useState(false);
  const serverBrand = atLimit ? brand : '';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MarketFilter>('all');
  const { count: responseCount, refresh: refreshAttention } = useMarketOfferCount();

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setError(null);
    try {
      const res = await apiFetch<{ listings: Listing[]; brands?: string[] }>(
        '/api/market/listings?limit=150',
      );
      const feed = res.listings ?? [];
      // Keep all the choices when a brand is selected. Fetch older pairs only
      // when the latest feed hit the server's limit.
      const extra =
        serverBrand && feed.length === 150
          ? await apiFetch<{ listings: Listing[] }>(
              '/api/market/listings?limit=150&brand=' + encodeURIComponent(serverBrand),
            )
          : null;
      if (version !== loadVersion.current) return;
      const names = brandChoices(res.brands ?? [], [...feed, ...(extra?.listings ?? [])]);
      lastFeed.current = Date.now();
      setAtLimit(feed.length === 150);
      setBrands([...names, 'Other']);
      setListings(extra?.listings ?? feed);
      if (session) {
        // One-tap hearts on cards need the user's current follows.
        const mine = await apiFetch<{ watching?: { id: string }[] }>('/api/market/my').catch(() => ({
          watching: [],
        }));
        if (version !== loadVersion.current) return;
        setHeartedIds(new Set((mine.watching ?? []).map((w) => w.id)));
      }
    } catch (e) {
      if (version === loadVersion.current) setError(e instanceof Error ? e.message : 'Could not load market');
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [session, serverBrand]);

  const [reel, open] = useState<Reel | null>(null);
  const [post, setPost] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [size, setSize] = useState('');
  const preferredSize = searchSize(query, size);
  const args = useLocalSearchParams<{ q?: string; size?: string }>();
  useEffect(() => {
    if (args.q != null || args.size != null) {
      setQuery(args.q || '');
      setSize(args.size || '');
      setBrand('');
      setSavedOnly(false);
      setFilter('all');
    }
  }, [args.q, args.size]);
  const stock = useStock<Listing>(
    savedOnly
      ? ''
      : new URLSearchParams({ brand, size, q: query, type: marketStockType(filter) }).toString(),
    (path) => apiFetch(path),
  );
  const busy = useRef(new Set<string>());
  function create(mode: 'sell' | 'trade' | 'offers' | 'vault') {
    setPost(false);
    if (!session) return promptSignIn(router, 'post a pair');
    router.push({ pathname: '/add-shoe', params: { mode } });
  }
  async function toggle(id: string) {
    if (!session) return promptSignIn(router, 'save your favorite shoes', { listing: id, size: preferredSize?.toString() });
    if (busy.current.has(id)) return;
    busy.current.add(id);
    const old = heartedIds.has(id);
    const update = (yes: boolean) =>
      setHeartedIds((prev) => {
        const next = new Set(prev);
        if (yes) next.add(id);
        else next.delete(id);
        return next;
      });
    update(!old);
    try {
      await apiFetch('/api/market/listings/' + id + '/follow', { method: old ? 'DELETE' : 'POST' });
    } catch {
      update(old);
      Alert.alert('Could not update saved pairs', 'Try again.');
    } finally {
      busy.current.delete(id);
    }
  }
  useFocusEffect(
    useCallback(() => {
      if (!session) {
        setHeartedIds(new Set());
        setSavedOnly(false);
      }
      setLoading(true);
      void load();
      if (session) void refreshAttention();
    }, [load, refreshAttention, session]),
  );
  const sizes = useMemo(
    () => {
      const pairs = [...listings, ...(stock.rows || [])];
      const values = pairs.flatMap((p) => p.available_sizes ?? [Number(p.size)]);
      return [...new Set([...values, Number(size)].filter(validSize))].sort((a, b) => a - b);
    },
    [listings, stock.rows, size],
  );
  const filtered = useMemo(() => {
    const matches = {
      all: (p: Listing) => savedOnly || canBuy(p) || canTrade(p) || takesOffers(p),
      sell: canBuy,
      trade: canTrade,
      offer: takesOffers,
      grails: isRare,
      collection: isCollection,
    }[filter];
    // The general listings fallback may include reserved pairs. Fresh drops
    // must use the availability-filtered stock endpoint, never that fallback.
    const matchesFeed = (stock.rows || (filter === 'all' && !savedOnly ? [] : listings))
      .filter((p) => {
        if (!matchesBrand(p.brand, brand)) return false;
        if (!matches(p) || (savedOnly && !heartedIds.has(p.id))) return false;
        return !!stock.rows || matchesStock(p, query, size);
      });
    return filter === 'all' ? latestPairs(matchesFeed) : matchesFeed;
  }, [stock.rows, listings, filter, brand, size, savedOnly, heartedIds, query]);
  const reels = useMemo(() => storyReels(filtered), [filtered]);
  function show(p: Listing) {
    const index = filtered.findIndex((row) => row.id === p.id);
    const pairs = filtered
      .slice(index)
      .filter((row) => photos(row).length)
      .slice(0, 12);
    if (!photos(p).length || !pairs.length) return router.push(`/listing/${p.id}${sizeSuffix(preferredSize)}`);
    open({ key: 'feed', label: 'Shoe stories', pairs });
  }
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        ListFooterComponent={
          stock.failed || stock.more ? (
            <Pressable
              disabled={stock.busy}
              style={{ alignItems: 'center', padding: 18, minHeight: 48 }}
              onPress={stock.next}
            >
              <Text style={styles.chosen}>{stock.failed ? 'Some pairs may be missing · Retry search' : 'Load more pairs'}</Text>
            </Pressable>
          ) : null
        }
        data={filtered}
        keyExtractor={(p) => p.id}
        numColumns={2}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}
        columnWrapperStyle={styles.columns}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => { setLoading(true); void load(); stock.refresh(); }} tintColor={colors.accent} />
        }
        ListHeaderComponent={
          <View>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} accessibilityRole="header">Guild Market</Text>
              </View>
              <Pressable style={styles.sell} accessibilityRole="button" accessibilityLabel="Add a pair" onPress={() => setPost(true)}>
                <Text style={styles.onGold}>+ Add</Text>
              </Pressable>
            </View>
            <View style={styles.search}>
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput
                accessibilityLabel="Search wrestling shoes"
                placeholder="Search shoes, brands or sizes"
                style={styles.input}
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                clearButtonMode="while-editing"
                value={query}
                onChangeText={setQuery}
              />
              <Pressable
                accessibilityLabel="Find by photo"
                style={styles.icon}
                onPress={() => (session ? router.push('/shoe-scan') : promptSignIn(router, 'scan a shoe'))}
              >
                <Ionicons name="camera-outline" size={23} color={colors.accent} />
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.pills}
              keyboardShouldPersistTaps="handled"
            >
              {filters.map(([id, label]) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filter === id }}
                  style={[styles.pill, filter === id && styles.active]}
                  onPress={() => setFilter(id)}
                >
                  <Text style={filter === id ? styles.onGold : styles.short}>{label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.filterRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={brand ? 'Filter by brand, ' + brand : 'Filter by brand'}
                onPress={() => {
                  setBrandPicker(true);
                  if (Date.now() - lastFeed.current >= 30000) void load();
                }}
                style={styles.brandButton}
              >
                <Text numberOfLines={1} style={[styles.short, { flexShrink: 1 }, !!brand && styles.chosen]}>
                  {brand || 'Brand'}
                </Text>
                <Ionicons name="chevron-down" size={14} color={brand ? colors.accent : colors.text} />
              </Pressable>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sizes}
              >
                {['', ...sizes.map(String)].map((n) => (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    accessibilityState={{ selected: size === n }}
                    onPress={() => setSize(n === size ? '' : n)}
                    style={styles.icon}
                  >
                    <Text style={[styles.short, n === size && styles.chosen]}>
                      {n ? n + 'M' : 'All sizes'}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
            <View style={styles.homeActions}>
              {session && (
                <Pressable accessibilityRole="button" accessibilityLabel={'Offers, ' + (responseCount == null ? 'count unavailable' : responseCount + ' awaiting your response')}
                  onPress={() => router.push('/market-offers')} style={[styles.homeAction, {borderColor: colors.accent}]}>
                  <Ionicons name="pricetag-outline" size={18} color={colors.accent} />
                  <Text style={[styles.short, {color: colors.accent}]}>Offers · {responseCount ?? '—'}</Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" style={styles.homeAction}
                onPress={() => session ? router.push('/my-market') : promptSignIn(router, 'open your Vault')}>
                <Ionicons name="grid-outline" size={18} color={colors.accent} />
                <Text style={styles.short}>My Vault</Text>
              </Pressable>
              {session && (
                <Pressable accessibilityRole="button" style={styles.homeAction} onPress={() => router.push('/collect')}>
                  <Ionicons name="heart-outline" size={18} color={colors.accent} />
                  <Text style={styles.short}>Saved</Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" style={styles.homeAction}
                onPress={() => router.push(session && isCoachView ? '/(tabs)' : '/(tabs)/find')}>
                <Ionicons name={session && isCoachView ? 'home-outline' : 'barbell-outline'} size={18} color={colors.accent} />
                <Text style={styles.short}>{session && isCoachView ? 'Home' : 'Training'}</Text>
              </Pressable>
            </View>
            <View style={styles.utilityRow}>
              {session && (
                <>
                  <Pressable accessibilityRole="button" onPress={() => router.push('/market-activity')} style={styles.icon}>
                    <Text style={styles.short}>Orders &amp; activity</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/inbox?filter=market')} style={styles.icon}>
                    <Text style={styles.short}>Inbox</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Show only favorite pairs"
                    accessibilityState={{ selected: savedOnly }} onPress={() => setSavedOnly(!savedOnly)} style={styles.icon}>
                    <Ionicons name={savedOnly ? 'heart' : 'heart-outline'} size={20} color={savedOnly ? '#bb2946' : colors.text} />
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/bookings')} style={styles.icon}>
                    <Text style={styles.short}>Sessions</Text>
                  </Pressable>
                </>
              )}
              <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel="Safer shopping"
                onPress={() => Alert.alert('Before you deal', safetyTip + '\n\n' + dealGuide)}>
                <Ionicons name="shield-checkmark-outline" size={21} color={colors.text} />
              </Pressable>
            </View>
            {(query || brand || size || filter !== 'all' || savedOnly) ? (
              <Pressable style={styles.clear} accessibilityRole="button"
                onPress={() => { setFilter('all'); setBrand(''); setSize(''); setQuery(''); setSavedOnly(false); }}>
                <Text style={styles.chosen}>Clear filters</Text>
              </Pressable>
            ) : null}
            {reels.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.stories}
              >
                {reels.map((r) => (
                  <Pressable
                    key={r.key}
                    style={styles.circle}
                    accessibilityRole="button"
                    accessibilityLabel={'Watch ' + r.label + ' stories'}
                    onPress={() => open(r)}
                  >
                    <View style={styles.ring}>
                      {r.cover ? <Image style={styles.round} source={{ uri: r.cover }} /> : <Ionicons name="play" size={22} color="#111" />}
                    </View>
                    <Text style={styles.caption}>{r.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <View style={styles.row}>
              <Text style={styles.heading}>
                {savedOnly ? 'Saved pairs' : filter === 'collection' ? 'Showcase' : filter === 'all' && !query.trim() && !brand && !size ? 'Fresh drops' : filters.find((t) => t[0] === filter)?.[1] + ' pairs'} ·{' '}
                {filtered.length}{stock.more ? ' shown' : ''}
              </Text>
              {reels[0] && (
                <Pressable style={styles.icon} accessibilityRole="button" onPress={() => open(reels[0])}>
                  <Text style={styles.chosen}>Watch stories →</Text>
                </Pressable>
              )}
            </View>
            {error && (
              <Pressable onPress={() => void load()}>
                <Text style={styles.error}>{error} · Retry</Text>
              </Pressable>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cover}>
              <Pressable
                style={styles.fill}
                accessibilityRole="button"
                accessibilityLabel={'View ' + shoeName(item)}
                onPress={() => router.push(`/listing/${item.id}${sizeSuffix(preferredSize)}`)}
              >
                {photos(item).length ? (
                  <Image style={[StyleSheet.absoluteFill, { backgroundColor: 'white' }]} resizeMode="contain" source={{ uri: cardCover(item) }} />
                ) : (
                  <Text style={styles.short}>View pair</Text>
                )}
              </Pressable>
              {photos(item).length > 0 && (
                <Pressable style={styles.storyButton} accessibilityRole="button"
                  accessibilityLabel={'Watch ' + shoeName(item) + ' story'} onPress={() => show(item)}>
                  <Text style={styles.play}>▶ Story</Text>
                </Pressable>
              )}
              <Pressable
                style={styles.heart}
                accessibilityRole="button"
                accessibilityLabel={heartedIds.has(item.id) ? 'Unsave pair' : 'Save pair'}
                onPress={() => void toggle(item.id)}
              >
                <Ionicons
                  name={heartedIds.has(item.id) ? 'heart' : 'heart-outline'}
                  size={20}
                  color={heartedIds.has(item.id) ? '#bb2946' : '#171717'}
                />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/listing/${item.id}${sizeSuffix(preferredSize)}`)}
              style={styles.info}
            >
              <Text numberOfLines={1} style={styles.name}>
                {shoeName(item)}
              </Text>
              <Text style={styles.meta}>
                {sizeLabel(item)} · {wearLabel(item)}
              </Text>
              <View style={styles.price}>
                <Text style={styles.name}>{pairLabel(item)}</Text>
                {canBuy(item) && <Text style={styles.mode}>{offerLabel(item)}</Text>}
              </View>
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          !loading && !error && !stock.failed && !stock.busy && !stock.more ? (
            <Pressable
              style={styles.empty}
              onPress={() => {
                setFilter('all');
                setBrand('');
                setSize('');
                setQuery('');
                setSavedOnly(false);
              }}
            >
              <Text style={styles.short}>No matching pairs. Clear filters →</Text>
            </Pressable>
          ) : null
        }
      />
      {reel && (
        <MarketStory
          preferredSize={preferredSize}
          reel={reel}
          close={() => open(null)}
          loggedIn={!!session}
          toggle={toggle}
          saved={heartedIds}
        />
      )}
      <Modal
        visible={brandPicker}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setBrandPicker(false)}
      >
        <ScrollView style={styles.screen} contentContainerStyle={styles.brandSheet}>
          <View style={styles.row}>
            <Text style={styles.title}>Brand</Text>
            <Pressable accessibilityRole="button" style={styles.icon} onPress={() => setBrandPicker(false)}>
              <Text style={styles.chosen}>Close</Text>
            </Pressable>
          </View>
          {['', ...brands].map((name) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: brand === name }}
              style={styles.row}
              onPress={() => {
                setBrand(name);
                setBrandPicker(false);
              }}
            >
              <Text style={[styles.short, brand === name && styles.chosen, styles.brandName]}>
                {name || 'All brands'}
              </Text>
              {brand === name && <Ionicons name="checkmark" color={colors.accent} size={20} />}
            </Pressable>
          ))}
        </ScrollView>
      </Modal>
      <Modal
        visible={post}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPost(false)}
      >
        <ScrollView style={styles.screen} contentContainerStyle={styles.sheet}>
          <View style={styles.row}>
            <Text style={styles.title}>Add to Guild</Text>
            <Pressable style={styles.icon} accessibilityLabel="Close" onPress={() => setPost(false)}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>
          {['Scan a shoe', 'Private Vault', 'Add to Wanted'].map((label, i) => (
            <Pressable
              key={label}
              style={styles.option}
              onPress={() => {
                setPost(false);
                if (!session) return promptSignIn(router, 'save a pair');
                router.push(['/shoe-scan', '/collect?mode=private', '/collect?mode=want'][i] as never);
              }}
            >
              <Text style={styles.heading}>{label} →</Text>
            </Pressable>
          ))}
          {(
            [
              ['sell', 'Sell', 'Set a price and choose whether to take offers.'],
              ['trade', 'Trade', 'Tell other wrestlers what you want in return.'],
              ['offers', 'Accept offers', 'Get bids without setting a price.'],
              ['vault', 'Showcase', 'Show your pair publicly with offers off.'],
            ] as const
          ).map(([id, title, copy]) => (
            <Pressable accessibilityRole="button" key={id} onPress={() => create(id)} style={styles.option}>
              <Text style={styles.heading}>{title} →</Text>
              <Text style={styles.short}>{copy}</Text>
            </Pressable>
          ))}
          <Text style={styles.tip}>{photoTip}</Text>
        </ScrollView>
      </Modal>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { paddingHorizontal: 15, paddingTop: 12, paddingBottom: 90 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 50 },
  columns: { gap: 12 },
  homeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 8 },
  homeAction: { flexGrow: 1, flexBasis: 86, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8, gap: 5 },
  utilityRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  clear: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  kicker: { ...typography.bodyBold, fontSize: 12, letterSpacing: 1.6, color: colors.accentLight },
  title: { fontSize: 25, fontFamily: 'Inter_700Bold', letterSpacing: -1.2, color: colors.text },
  icon: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  sell: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 25,
    backgroundColor: '#dbb570',
  },
  short: { ...typography.bodySemi, fontSize: 13, color: colors.text },
  onGold: { ...typography.bodyBold, color: colors.black, fontSize: 13 },
  stories: { gap: 12, paddingVertical: 8 },
  circle: { alignItems: 'center', gap: 5 },
  ring: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: '#dbb570',
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: { width: '100%', height: '100%', borderRadius: 34, backgroundColor: 'white' },
  caption: { ...typography.bodySemi, color: colors.text, fontSize: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, minHeight: 48, fontSize: 16, color: colors.text },
  pills: { gap: 7, paddingTop: 12 },
  pill: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 24,
    paddingHorizontal: 15,
    justifyContent: 'center',
    minHeight: 44,
  },
  active: { backgroundColor: '#dbb570' },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '42%',
    minHeight: 44,
    paddingHorizontal: 10,
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
  },
  brandSheet: { padding: 22, paddingBottom: 60 },
  brandName: { flexShrink: 1, fontSize: 16 },
  sizes: { gap: 10 },
  chosen: { ...typography.bodyBold, fontSize: 13, color: '#e4c386' },
  heading: { ...typography.bodyBold, fontSize: 19, letterSpacing: -0.5, color: colors.text },
  card: { flex: 1, maxWidth: '48.5%', minWidth: 0, marginBottom: 17 },
  cover: { borderRadius: 15, overflow: 'hidden', aspectRatio: 0.95, backgroundColor: colors.surfaceRaised },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heart: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: '#fffffff2',
  },
  storyButton: { position: 'absolute', bottom: 0, left: 0, padding: 8, minHeight: 44, justifyContent: 'center' },
  play: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: '#151515ce',
    color: 'white',
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  info: { paddingTop: 9, gap: 3 },
  name: { ...typography.bodyBold, fontSize: 15, color: colors.text },
  meta: { ...typography.body, color: colors.textMuted, fontSize: 12 },
  price: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 3,
  },
  mode: {
    ...typography.bodySemi,
    fontSize: 12,
    color: '#eed294',
    backgroundColor: '#302819',
    padding: 4,
    borderRadius: 6,
  },
  error: { padding: 12, color: colors.danger },
  empty: { padding: 24, alignItems: 'center' },
  sheet: { paddingHorizontal: 22, paddingVertical: 30, gap: 18 },
  option: {
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    gap: 5,
    backgroundColor: colors.surface,
  },
  tip: {
    ...typography.body,
    fontSize: 14,
    color: '#eed294',
    backgroundColor: '#302819',
    padding: 16,
    borderRadius: 14,
  },
});
