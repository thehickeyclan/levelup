import { sizeSuffix } from '@/lib/market-intent';
import { useState } from 'react';
import {
  Alert,
  Share,
  Modal,
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  PanResponder,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { reportContent } from '@/lib/moderation';
import { promptSignIn } from '@/lib/guest';
import {
  type Reel,
  photos,
  shoeName,
  canBuy,
  offerLabel,
  wearLabel,
  sizeLabel,
  pairLabel,
  step,
  start,
} from '@/lib/market-stories';

export function MarketStory({
  preferredSize,
  reel,
  close,
  loggedIn,
  toggle,
  saved,
}: {
  preferredSize?: number | null;
  reel: Reel;
  close: () => void;
  loggedIn: boolean;
  toggle: (id: string) => void;
  saved: Set<string>;
}) {
  const [cursor, set] = useState(start);
  const router = useRouter();
  const item = reel.pairs[cursor.pair],
    images = photos(item);
  const go = (direction: -1 | 1, skip = false) => {
    const next = step(reel.pairs, cursor, direction, skip);
    if (next) set(next);
    else close();
  };
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 || Math.abs(g.dy) > 15,
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 48 && Math.abs(g.dx) > Math.abs(g.dy)) go(g.dx < 0 ? 1 : -1, true);
      else if (g.dy > 84) close();
    },
  });
  const [broken, setBroken] = useState('');
  const url = images[cursor.photo];
  return (
    <Modal animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
      <SafeAreaView style={s.screen}>
        <View style={s.bar}>
          <Text style={s.header}>{reel.label}</Text>
          <Text style={s.copy}>
            {cursor.pair + 1} / {reel.pairs.length}
          </Text>
          <Pressable
            accessibilityLabel="Close story"
            accessibilityRole="button"
            style={s.icon}
            onPress={close}
          >
            <Ionicons name="close" color="white" size={26} />
          </Pressable>
        </View>
        <View style={s.track}>
          {reel.pairs.map((p, i) => (
            <View key={p.id} style={[s.segment, i <= cursor.pair && s.gold]} />
          ))}
        </View>
        <View style={s.stage} {...swipe.panHandlers}>
          {broken === url ? (
            <Text style={s.copy}>Photo unavailable</Text>
          ) : (
            <Image
              source={{ uri: url }}
              resizeMode="contain"
              style={StyleSheet.absoluteFill}
              accessibilityLabel={shoeName(item)}
              onError={() => setBroken(url)}
            />
          )}
          {([-1, 1] as const).map((d) => (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={d === 1 ? 'Next photo or pair' : 'Previous photo or pair'}
              style={[s.tap, d === 1 ? s.right : s.left]}
              onPress={() => go(d)}
            >
              <Ionicons
                style={s.badge}
                name={d === 1 ? 'chevron-forward' : 'chevron-back'}
                color="white"
                size={22}
              />
            </Pressable>
          ))}
        </View>
        <ScrollView style={s.bottom} contentContainerStyle={s.details}>
          {cursor.pair === 0 && cursor.photo === 0 && reel.pairs.length > 1 && (
            <Text style={s.copy}>Tap for photos · Swipe for the next pair</Text>
          )}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {images.map((photo, i) => (
              <Pressable
                key={photo}
                accessibilityRole="button"
                accessibilityLabel={'View photo ' + (i + 1)}
                accessibilityState={{ selected: i === cursor.photo }}
                onPress={() => set({ ...cursor, photo: i })}
              >
                <Image source={{ uri: photo }} style={[s.thumb, cursor.photo === i && s.selected]} />
              </Pressable>
            ))}
          </ScrollView>
          <View style={s.row}>
            <Text numberOfLines={2} style={s.header}>
              {shoeName(item)}
            </Text>
            {canBuy(item) && <Text style={s.price}>{pairLabel(item)}</Text>}
          </View>
          <Text style={s.copy}>
            {sizeLabel(item)} · {wearLabel(item)} · {offerLabel(item)}
          </Text>
          <View style={s.row}>
            <Pressable
              accessibilityRole="button"
              style={[s.button, s.gold]}
              onPress={() => {
                close();
                router.push(`/listing/${item.id}${sizeSuffix(preferredSize)}`);
              }}
            >
              <Text style={s.buttonLabel}>View listing →</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved.has(item.id) ? 'Unsave pair' : 'Save pair'}
              style={s.icon}
              onPress={() => {
                if (!loggedIn) close();
                toggle(item.id);
              }}
            >
              <Ionicons name={saved.has(item.id) ? 'heart' : 'heart-outline'} color="#eac779" size={25} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share pair"
              style={s.icon}
              onPress={() => {
                const url = 'https://www.wrestlingguild.com/share/listing/' + encodeURIComponent(item.id);
                void Share.share({ title: shoeName(item), message: shoeName(item) + '\n' + url }).catch(() =>
                  Alert.alert('Could not share this pair.'),
                );
              }}
            >
              <Ionicons name="share-outline" size={21} color="white" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Report pair"
              style={s.icon}
              onPress={() => {
                if (loggedIn) return reportContent('listing', item.id);
                close();
                promptSignIn(router, 'report this pair', { listing: item.id, size: preferredSize?.toString() });
              }}
            >
              <Ionicons name="flag-outline" size={20} color="white" />
            </Pressable>
          </View>
          <View style={s.row}>
            <Pressable
              disabled={!cursor.pair}
              accessibilityRole="button"
              style={s.icon}
              onPress={() => go(-1, true)}
            >
              <Text style={[s.copy, !cursor.pair && { opacity: 0.4 }]}>Previous pair</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={s.icon} onPress={() => go(1, true)}>
              <Text style={s.copy}>{cursor.pair + 1 === reel.pairs.length ? 'Done' : 'Next pair →'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111' },
  bar: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
  header: { flex: 1, color: 'white', fontFamily: 'Inter_700Bold', fontSize: 19 },
  price: { color: '#eac779', fontFamily: 'Inter_700Bold', fontSize: 17 },
  copy: { fontSize: 14, color: '#ddd', fontFamily: 'Inter_500Medium' },
  track: { flexDirection: 'row', gap: 4, paddingHorizontal: 14, marginBottom: 10 },
  segment: { flex: 1, height: 3, borderRadius: 10, backgroundColor: '#484848' },
  gold: { backgroundColor: '#ecc97d' },
  stage: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#080808' },
  tap: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 10 },
  left: { left: 0, width: '40%', alignItems: 'flex-start' },
  right: { right: 0, width: '60%', alignItems: 'flex-end' },
  badge: { backgroundColor: '#0008', borderRadius: 24, padding: 5, overflow: 'hidden' },
  bottom: { maxHeight: '48%', flexGrow: 0 },
  details: { paddingTop: 12, paddingHorizontal: 18, gap: 8 },
  thumb: { width: 48, height: 48, borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  selected: { borderColor: '#ecc97d' },
  icon: { minHeight: 46, minWidth: 46, justifyContent: 'center', alignItems: 'center' },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 26, minHeight: 48 },
  buttonLabel: { fontSize: 16, fontFamily: 'Inter_700Bold', color: '#111' },
});
