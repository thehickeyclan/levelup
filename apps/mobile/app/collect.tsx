import { useState, useCallback } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  View,
  Text,
  TextInput,
  Share,
  StyleSheet,
  Switch,
  Image,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { WEB_ORIGIN } from '@/lib/config';
import { apiFetch } from '@/lib/api';
import { favoritePhotos, favoriteLabel, type FavoritePair, shareText, type Cabinet, type Entry } from '@/lib/collector';
import { shoeName, sizeLabel, pairLabel, type StoryShoe } from '@/lib/market-stories';
import { marketColors as c } from '@/lib/theme';
import { useAuth } from '@/lib/auth';
export default function Collect() {
  const { session } = useAuth();
  return session?.user.id ? (
    <SignedIn key={session.user.id} />
  ) : (
    <Text style={{ color: c.text, padding: 24 }}>Sign in to open Saved.</Text>
  );
}
function SignedIn() {
  const args = useLocalSearchParams<{ brand?: string; model?: string; mode?: string }>(),
    router = useRouter();
  const [data, set] = useState<Cabinet>(),
    [pairs, list] = useState<StoryShoe[]>([]),
    [favorites, fav] = useState<FavoritePair[]>([]),
    [mode, pick] = useState(args.mode || 'saved'),
    [brand, b] = useState(args.brand || ''),
    [model, m] = useState(args.model || ''),
    [size, s] = useState(''),
    [budget, price] = useState(''),
    [trade, swap] = useState(false),
    [err, fail] = useState(''),
    [busy, wait] = useState(false);
  async function refresh() {
    const result = await apiFetch<Cabinet>('/api/market/collector');
    set(result);
    s((v) => v || String(result.entries.find((x) => x.kind === 'size')?.details.size || ''));
  }
  useFocusEffect(
    useCallback(() => {
      set(undefined);
      list([]);
      fav([]);
      fail('');
      void refresh().catch((e) => fail(e.message));
      void apiFetch<{ groups: { pairs: StoryShoe[] }; watching: FavoritePair[] }>('/api/market/my')
        .then((d) => {
          list(d.groups.pairs);
          fav(d.watching);
        })
        .catch(() => fail('Favorites unavailable.'));
    }, []),
  );
  async function save(body: object) {
    wait(true);
    fail('');
    try {
      await apiFetch('/api/market/collector', { method: 'POST', body: JSON.stringify(body) });
      await refresh();
      b('');
      m('');
      price('');
      swap(false);
      pick('saved');
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function shareStory() {
    wait(true);
    fail('');
    const file = new File(Paths.cache, 'guild-wanted-' + Date.now() + '.png');
    try {
      const { png } = await apiFetch<{ png: string }>('/api/market/collector/story', {
        method: 'POST',
        body: JSON.stringify({ ids: wanted.slice(0, 5).map((w) => w.id) }),
      });
      file.create();
      file.write(png, { encoding: 'base64' });
      await Share.share({ url: file.uri });
    } catch {
      fail('Could not share the Story. Try sharing the list instead.');
    } finally {
      if (file.exists) file.delete();
      wait(false);
    }
  }
  function button(label: string, action: () => void, primary = false) {
    return (
      <Pressable
        disabled={busy}
        accessibilityRole="button"
        style={[t.button, primary && { backgroundColor: c.accent }]}
        onPress={action}
      >
        <Text style={[t.text, primary && { color: c.black }]}>{label}</Text>
      </Pressable>
    );
  }
  function shop(q: string, sizeValue: string) {
    router.push({ pathname: '/(tabs)/market', params: { q, size: sizeValue } });
  }
  function row(e: Entry) {
    return (
      <View style={t.row} key={e.id}>
        <Pressable
          disabled={e.kind === 'private'}
          style={{ flex: 1 }}
          onPress={() => shop(e.details.brand + ' ' + e.details.model, String(e.details.size))}
        >
          <Text style={t.text}>
            {e.details.brand} {e.details.model}
          </Text>
          <Text style={{ color: c.textMuted }}>
            US M {e.details.size}
            {e.details.budget ? ' · Up to $' + e.details.budget : ''}
            {e.details.trade ? ' · Trades' : ''}
          </Text>
        </Pressable>
        {button('Remove', () =>
          Alert.alert('Remove pair?', undefined, [
            { text: 'Cancel' },
            { text: 'Remove', onPress: () => void save({ kind: e.kind, remove: e.id }) },
          ]),
        )}
      </View>
    );
  }
  const wanted = data?.entries.filter((e) => e.kind === 'want') || [];
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ padding: 18, paddingBottom: 110, gap: 16 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {!!err && (
        <Text accessibilityRole="alert" style={t.text}>
          {err}
        </Text>
      )}
      {mode === 'saved' ? (
        <>
          <View style={t.row}>
            {button('+ Wanted', () => pick('want'), true)}
            {button('Scan', () => router.push('/shoe-scan'))}
            {button('My size', () => pick('size'))}
          </View>
          {!!size && button('Shop US men’s ' + size, () => shop('', size))}
          {data?.matches.map((p) => (
            <Pressable key={p.id} style={t.row} onPress={() => router.push(('/listing/' + p.id) as never)}>
              {p.primary_image_url && (
                <Image
                  source={{ uri: p.primary_image_url }}
                  style={{ width: 64, height: 64, borderRadius: 12 }}
                />
              )}
              <View style={{ flex: 1 }}>
                <Text style={t.text}>
                  {shoeName(p)} · US M {p.size}
                </Text>
                <Text style={{ color: c.accent }}>
                  {p.exchange
                    ? 'Trade match · Offer your ' + (pairs.find((x) => x.id === p.exchange)?.model || 'pair')
                    : 'Wanted match · ' + pairLabel(p)}{' '}
                  →
                </Text>
              </View>
            </Pressable>
          ))}
          <Text style={t.h}>Wanted</Text>
          <Text style={{ color: c.textMuted }}>Tap a pair to search. Your budget stays private.</Text>
          {wanted.map(row)}
          {data?.limited && (
            <Text style={{ color: c.textMuted }}>Showing recent matches. Tap a pair for full search.</Text>
          )}
          {!!wanted.length && (
            <Text style={{ color: c.textMuted }}>
              Share up to five pairs. Only the shoe names and sizes appear.
            </Text>
          )}
          {!!wanted.length &&
            Platform.OS === 'ios' &&
            button('Share Story image', () => void shareStory(), true)}
          {!!wanted.length &&
            button(
              'Share Wanted',
              () =>
                void Share.share({
                  message: shareText(
                    wanted.slice(0, 5).map((e) => e.details),
                    WEB_ORIGIN + '/market',
                  ),
                }).catch(() => fail('Sharing unavailable.')),
            )}
          <Text style={t.h}>Private Vault</Text>
          <Text style={{ color: c.textMuted }}>Just for you. No offers or matches.</Text>
          {data?.entries.filter((e) => e.kind === 'private').map(row)}
          {button('Add a private pair', () => pick('private'))}
          {data && button('My storefront', () => router.push(('/seller/' + data.store) as never))}
          {!!favorites.length && <Text style={t.h}>Favorites</Text>}
          {favorites.map((p) => (
            <FavoriteRow key={p.id} pair={p} />
          ))}
        </>
      ) : (
        <>
          <Text style={t.h}>
            {mode === 'private' ? 'Private Vault' : mode === 'size' ? 'My size' : 'Add to Wanted'}
          </Text>
          {mode !== 'size' && (
            <>
              <TextInput
                style={t.input}
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Brand"
                placeholder="Brand"
                value={brand}
                onChangeText={b}
              />
              <TextInput
                style={t.input}
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Model"
                placeholder="Model"
                value={model}
                onChangeText={m}
              />
            </>
          )}
          <Text style={t.text}>US men’s size</Text>
          <TextInput
            style={t.input}
            value={size}
            keyboardType="decimal-pad"
            onChangeText={s}
            placeholderTextColor={c.textMuted}
            placeholder="9.5"
          />
          {mode === 'want' && (
            <>
              <TextInput
                style={t.input}
                value={budget}
                keyboardType="number-pad"
                onChangeText={price}
                placeholderTextColor={c.textMuted}
                placeholder="Max price in dollars (optional, private)"
              />
              <View style={t.row}>
                <Text style={[t.text, { flex: 1 }]}>Find mutual matches for pairs I offer for trade</Text>
                <Switch value={trade} onValueChange={swap} />
              </View>
            </>
          )}
          {button(
            busy ? 'Saving…' : mode === 'private' ? 'Save privately' : 'Save',
            () => void save({ brand, model, size: Number(size), kind: mode, budget: Number(budget), trade }),
            true,
          )}
          {button('Back to Saved', () => pick('saved'))}
        </>
      )}
    </ScrollView>
  );
}
function FavoriteRow({ pair }: { pair: FavoritePair }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const photo = favoritePhotos(pair)[index];
  return (
    <Pressable
      accessibilityRole="link"
      style={t.favorite}
      onPress={() => router.push(('/listing/' + pair.id) as never)}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          resizeMode="contain"
          style={t.cover}
          onError={() => setIndex(index + 1)}
        />
      ) : (
        <View style={[t.cover, { justifyContent: 'center', backgroundColor: c.surface }]}>
          <Text style={{ color: c.textMuted, textAlign: 'center' }}>No photo</Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={t.text}>{shoeName(pair)}</Text>
        <Text style={{ color: c.textMuted }}>{sizeLabel(pair)}</Text>
        <Text style={{ color: c.accent, fontWeight: '600' }}>{favoriteLabel(pair)}</Text>
      </View>
      <Text accessible={false} style={{ color: c.textMuted, fontSize: 22 }}>›</Text>
    </Pressable>
  );
}

const t = StyleSheet.create({
  favorite: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, backgroundColor: c.surface },
  cover: { width: 80, height: 80, borderRadius: 8, backgroundColor: '#fff' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  h: { color: c.text, fontSize: 22, fontWeight: '700' },
  text: { fontSize: 15, fontWeight: '600', color: c.text },
  input: { color: c.text, fontSize: 17, borderRadius: 12, padding: 14, backgroundColor: c.surface },
  button: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: c.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
