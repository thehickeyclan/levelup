import { VaultSharePanel } from '@/components/vault-share-panel';
import { saleCents, availabilityPatch, saleSettings } from '@/lib/vault';
import { earnings } from '@/lib/market-guide';
import { useEffect, useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiFetch } from '@/lib/api';
import { useMarketAttention } from '@/lib/use-market-attention';
import { marketColors as colors, typography } from '@/lib/theme';
import { shoeName, sizeLabel, pairLabel, type StoryShoe } from '@/lib/market-stories';
import { vaultMode, vaultLabel, vaultPatch, verifyVaultSave, type VaultMode } from '@/lib/vault';
import { VaultChoices } from '@/components/vault-choices';

type Pair = StoryShoe & {
  shipping_cents?: number;
  condition_label?: string;
  pending_offer_count?: number;
  can_change_mode?: boolean;
  mode_blocked_reason?: string | null;
};
type Payload = {
  groups: { pairs: Pair[]; drafts: Pair[]; archived: Pair[]; soldTraded: Pair[] };
  watching: Pair[];
};
const tabs = [
  ['all', 'All'],
  ['sell', 'For sale'],
  ['trade', 'Trades'],
  ['offers', 'Open to offers'],
  ['vault', 'Vault'],
  ['watching', 'Favorites'],
  ['drafts', 'Drafts'],
  ['soldTraded', 'Sold & traded'],
  ['archived', 'Hidden'],
] as const;
type Tab = (typeof tabs)[number][0];
type Panel = { type: 'add' } | { type: 'share' | 'change'; pair: Pair };

function ChangePanel({ pair, done, close }: { pair: Pair; done: () => void; close: () => void }) {
  const router = useRouter();
  const initial = saleSettings(pair);
  const [buy, setBuy] = useState(initial.buy);
  const [visible, setVisible] = useState(pair.status !== 'archived');
  const [floor, setFloor] = useState<string>();
  useEffect(() => {
    let live = true;
    apiFetch<{ enabled: boolean; cents: number | null }>('/api/market/listings/' + pair.id + '/minimum')
      .then((d) => {
        if (live && d.enabled) setFloor(d.cents ? String(d.cents / 100) : '');
      })
      .catch(() => {
        if (live) setError('Private minimum unavailable.');
      });
    return () => {
      live = false;
    };
  }, [pair.id]);
  const [price, setPrice] = useState(pair.price_cents ? String(pair.price_cents / 100) : '');
  const [offers, accept] = useState(initial.cash);
  const [trades, trade] = useState(initial.trade);
  const [busy, saving] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    if (floor === undefined) return setError('Wait for your settings to load or reopen this pair.');
    if (busy || (!pair.can_change_mode && pair.status !== 'archived')) return;
    saving(true);
    try {
      const patch = availabilityPatch(pair, buy, price, offers, trades, visible, floor);
      const { listing } = await apiFetch<{ listing: Pair }>('/api/market/listings/' + pair.id, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      verifyVaultSave(listing, patch);
      if (listing.status !== patch.status) throw Error('Check visibility in My Vault.');
      done();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      saving(false);
    }
  }
  return (
    <>
      <Text style={s.title}>{shoeName(pair)}</Text>
      {!pair.can_change_mode && pair.status !== 'archived' ? (
        <>
          <Text style={s.meta}>{pair.mode_blocked_reason || 'This pair is reserved.'}</Text>
          <Pressable
            style={s.primary}
            onPress={() => {
              close();
              router.push('/market-activity');
            }}
          >
            <Text style={s.dark}>Review activity</Text>
          </Pressable>
        </>
      ) : (
        <>
          <View style={s.row}>
            <Text style={s.name}>Buy Now</Text>
            <Switch accessibilityLabel="Buy Now" value={buy} onValueChange={setBuy} />
          </View>
          {buy && (
            <>
              <TextInput
                accessibilityLabel="Price in dollars"
                placeholder="Price ($)"
                placeholderTextColor={colors.textMuted}
                style={s.price}
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
              />
              {saleCents(price) && (
                <Text style={s.meta}>
                  {earnings(
                    saleCents(price)!,
                    pair.listing_type === 'sell' ? (pair.shipping_cents ?? 0) : 1000,
                  )}
                </Text>
              )}
            </>
          )}
          <View style={s.row}>
            <Text style={s.name}>Accept cash offers</Text>
            <Switch accessibilityLabel="Accept cash offers" value={offers} onValueChange={accept} />
          </View>
          {offers && floor !== undefined && (
            <TextInput
              style={s.price}
              keyboardType="decimal-pad"
              value={floor}
              onChangeText={setFloor}
              accessibilityLabel="Private minimum in dollars"
              placeholder="Private minimum ($) · optional"
              placeholderTextColor={colors.textMuted}
            />
          )}
          <View style={s.row}>
            <Text style={s.name}>Accept trades</Text>
            <Switch accessibilityLabel="Accept trades" value={trades} onValueChange={trade} />
          </View>
          <View style={s.row}>
            <Text style={s.name}>Public on Guild Market</Text>
            <Switch accessibilityLabel="Public on Guild Market" value={visible} onValueChange={setVisible} />
          </View>
          {!visible && (
            <Text style={s.meta}>Hidden from Market. Previously shared photo links can still work.</Text>
          )}
          {error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          <Pressable style={s.primary} disabled={busy} onPress={save}>
            <Text style={s.dark}>{busy ? 'Saving…' : 'Save changes'}</Text>
          </Pressable>
        </>
      )}
      <Pressable
        style={s.secondary}
        disabled={busy}
        onPress={() => {
          close();
          router.push(`/manage-listing/${pair.id}`);
        }}
      >
        <Text style={s.name}>Edit photos and details</Text>
      </Pressable>
    </>
  );
}

export default function MyMarketScreen() {
  const router = useRouter();
  const [data, setData] = useState<Payload>();
  const [panel, show] = useState<Panel>();
  const [tab, select] = useState<Tab>('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { attention, refresh: refreshAttention } = useMarketAttention();
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await apiFetch<Payload>('/api/market/my'));
    } catch {
      setError('Could not refresh your vault. Pull down to retry.');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      void refreshAttention();
    }, [load, refreshAttention]),
  );
  function rows(key: Tab): Pair[] {
    if (!data) return [];
    if (key === 'watching') return data.watching;
    if (key === 'all') return data.groups.pairs;
    if (key === 'drafts' || key === 'archived' || key === 'soldTraded') return data.groups[key];
    return data.groups.pairs.filter((pair) => pair.status === 'active' && vaultMode(pair) === key);
  }
  const close = () => show(undefined);
  return (
    <View style={s.screen}>
      <FlatList
        data={rows(tab)}
        numColumns={2}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={s.columns}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={gold} />}
        contentContainerStyle={s.content}
        ListHeaderComponent={
          <View style={s.head}>
            <Pressable style={s.secondary} onPress={() => router.push('/collect')}>
              <Text style={s.name}>Private Vault &amp; Wanted →</Text>
            </Pressable>
            <View style={s.row}>
              <Pressable style={s.secondary} onPress={() => router.push('/market-activity')}>
                <Text style={s.name}>Activity{attention.total ? ' · ' + attention.total : ''}</Text>
              </Pressable>
              <Pressable style={s.primary} onPress={() => show({ type: 'add' })}>
                <Text style={s.dark}>＋ Add pair</Text>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {tabs.map(([id, label]) => {
                const count = rows(id).length;
                if (!count && id !== tab && id !== 'all' && id !== 'watching') return null;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: id === tab }}
                    style={id === tab ? s.primary : s.secondary}
                    onPress={() => select(id)}
                  >
                    <Text style={id === tab ? s.dark : s.name}>
                      {label} {count}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {error ? (
              <Text style={s.error}>{error}</Text>
            ) : (
              tab !== 'watching' && (
                <Text style={s.meta}>Tap a status to change it. Active pairs are public.</Text>
              )
            )}
          </View>
        }
        ListEmptyComponent={
          !loading && !error ? (
            <Text style={s.meta}>
              {tab === 'watching' ? 'Save a pair in Market to see it here.' : 'No pairs here yet.'}
            </Text>
          ) : null
        }
        renderItem={({ item }) => {
          const active = item.status === 'active' && tab !== 'watching';
          const edit = tab === 'archived' || tab === 'drafts';
          const open = () =>
            edit ? router.push(`/manage-listing/${item.id}`) : router.push(`/listing/${item.id}`);
          return (
            <View style={s.card}>
              <View style={s.photo}>
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={open}
                  accessibilityLabel={'Open ' + shoeName(item)}
                >
                  {item.primary_image_url && (
                    <Image style={StyleSheet.absoluteFill} source={{ uri: item.primary_image_url }} />
                  )}
                </Pressable>
                {active && (
                  <Pressable
                    accessibilityLabel={'Share ' + shoeName(item)}
                    style={s.share}
                    onPress={() => show({ type: 'share', pair: item })}
                  >
                    <Ionicons name="share-outline" size={20} color="white" />
                  </Pressable>
                )}
                {!!item.pending_offer_count && active && (
                  <Pressable style={s.offer} onPress={() => router.push('/market-activity')}>
                    <Text style={s.dark}>
                      {item.pending_offer_count} {item.pending_offer_count === 1 ? 'offer' : 'offers'} ↗
                    </Text>
                  </Pressable>
                )}
              </View>
              <Text numberOfLines={2} style={s.name}>
                {shoeName(item)}
              </Text>
              <Text style={s.meta}>
                {[sizeLabel(item), item.condition_label].filter(Boolean).join(' · ')}
              </Text>
              <Pressable
                style={s.status}
                onPress={() => (active || tab === 'archived' ? show({ type: 'change', pair: item }) : open())}
              >
                <Text style={s.statusText}>
                  {active
                    ? vaultLabel(item) + ' ⌄'
                    : tab === 'archived'
                      ? 'Hidden ⌄'
                      : edit
                        ? 'Edit pair'
                        : tab === 'watching'
                          ? pairLabel(item)
                          : item.status === 'pending_sale'
                            ? 'Sale pending'
                            : item.status}
                </Text>
              </Pressable>
            </View>
          );
        }}
      />
      <Modal visible={!!panel} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.screen}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.panel}>
            <View style={s.row}>
              <Text style={s.statusText}>GUILD MARKET</Text>
              <Pressable accessibilityLabel="Close" style={s.secondary} onPress={close}>
                <Ionicons name="close" size={24} color="white" />
              </Pressable>
            </View>
            {panel?.type === 'share' && <VaultSharePanel id={panel.pair.id} />}
            {panel?.type === 'change' && (
              <ChangePanel
                pair={panel.pair}
                close={close}
                done={() => {
                  close();
                  select('all');
                  void load();
                }}
              />
            )}
            {panel?.type === 'add' && (
              <>
                <Text style={s.title}>Add a pair</Text>
                <VaultChoices
                  choose={(mode) => {
                    close();
                    router.push({ pathname: '/add-shoe', params: { mode } });
                  }}
                />
                <Text style={s.meta}>
                  Public photos can appear in shoe stories. Keep faces, addresses and phone numbers out of
                  your photos.
                </Text>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
const gold = '#dfbb78';
const control = {
  minHeight: 46,
  paddingHorizontal: 13,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  borderRadius: 14,
};
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 15, paddingBottom: 90 },
  columns: { justifyContent: 'space-between' },
  panel: { padding: 20, gap: 16, paddingBottom: 60 },
  head: { gap: 14, marginVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  card: { width: '48.3%', gap: 6, marginBottom: 22 },
  photo: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#252525',
    borderRadius: 16,
    overflow: 'hidden',
  },
  share: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111d',
  },
  offer: { ...control, position: 'absolute', bottom: 8, left: 8, backgroundColor: gold },
  name: { ...typography.bodyBold, color: 'white', fontSize: 15 },
  dark: { ...typography.bodyBold, color: '#111', fontSize: 15 },
  title: { ...typography.bodyBold, color: 'white', fontSize: 27, letterSpacing: -1 },
  meta: { ...typography.body, color: '#bdbdbd', fontSize: 13, lineHeight: 18 },
  primary: { ...control, backgroundColor: gold },
  secondary: { ...control, backgroundColor: colors.surfaceRaised },
  status: { ...control, backgroundColor: '#302718', marginTop: 'auto', paddingHorizontal: 6 },
  statusText: { ...typography.bodyBold, color: gold, fontSize: 13 },
  error: { ...typography.body, color: '#ff9898' },
  price: {
    ...typography.body,
    color: 'white',
    fontSize: 18,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
  },
});
