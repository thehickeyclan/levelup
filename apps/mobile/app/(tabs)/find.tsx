import { directoryResults, sessionsPath, type Directory, type SortBy } from '@/lib/training-directory';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  fetchActiveCoaches,
  fetchFamilyBookings,
  fetchOpenSmallGroupSessions,
  sessionTypeLabel,
  type MobileBooking,
  type OpenSmallGroupSession,
} from '@/lib/parent-data';
import MapView, { Marker } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api';
import { colors, typography } from '@/lib/theme';
import { useAuth } from '@/lib/auth';
import { promptSignIn } from '@/lib/guest';

type CoachMapPin = {
  pinKey: string;
  coachId: string;
  firstName: string;
  lastName: string;
  facilityName: string;
  latitude: number;
  longitude: number;
  hasOpenSession: boolean;
};

const NC_REGION = {
  latitude: 35.5,
  longitude: -79.4,
  latitudeDelta: 4.4,
  longitudeDelta: 5.6,
};
import { statusLabel } from '@/components/session-detail-view';
import { useMobileCart } from '@/lib/mobile-cart';
import { MIN_TOUCH_TARGET } from '@/lib/accessibility';

type Tab = 'available' | 'request' | 'mine';

function parseTab(raw: string | string[] | undefined): Tab {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === 'groups' || v === 'available') return 'available';
  if (v === 'mine' || v === 'bookings') return 'mine';
  if (v === 'request' || v === 'coaches') return 'request';
  return 'available';
}

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPrice(session: OpenSmallGroupSession) {
  const cents =
    session.price_per_participant != null
      ? Math.round(Number(session.price_per_participant) * 100)
      : session.total_price != null
        ? Math.round(Number(session.total_price) * 100)
        : null;
  if (cents == null) return null;
  return `$${(cents / 100).toFixed(0)}/athlete`;
}

export default function FindScreen() {
  const router = useRouter();
  const { user, role, previewAthleteView } = useAuth();
  const isAthlete = role === 'youth_wrestler' || previewAthleteView;
  const { addSession, sessionLineCount } = useMobileCart();
  const params = useLocalSearchParams<{ tab?: string; coachId?: string; coachName?: string }>();
  const [tab, setTab] = useState<Tab>(() => parseTab(params.tab));
  const [sessions, setSessions] = useState<OpenSmallGroupSession[]>([]);
  const [directory, setDirectory] = useState<Directory>({ coaches: [], scheduleKnown: true, locationsKnown: true });
  const { coaches } = directory;
  const [search, setSearch] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortBy>('soonest');
  const [pins, setPins] = useState<CoachMapPin[]>([]);
  const [coachView, setCoachView] = useState<'list' | 'map'>('list');
  const [bookings, setBookings] = useState<MobileBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingMessageId, setOpeningMessageId] = useState<string | null>(null);
  const [addingSessionId, setAddingSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [groupList, coachList, bookingList, mapData] = await Promise.all([
        fetchOpenSmallGroupSessions().catch(() => { setError('Could not load open groups. Pull down to retry.'); return []; }),
        apiFetch<Directory>('/api/mobile/open-sessions?view=directory').then(data => {
          if (!Array.isArray(data.coaches)) throw new Error('Directory unavailable');
          return data;
        }).catch(async () => ({
          coaches: (await fetchActiveCoaches()).map(c => ({ ...c, venues: [], next: null })),
          scheduleKnown: false, locationsKnown: false,
        })),
        user ? fetchFamilyBookings(user.id) : Promise.resolve([]),
        user ? apiFetch<{ pins: CoachMapPin[] }>('/api/map/coach-pins').catch(() => ({ pins: [] })) : Promise.resolve({ pins: [] }),
      ]);
      setSessions(groupList);
      setDirectory(coachList);
      setBookings(bookingList);
      setPins(mapData.pins ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load training');
    } finally {
      setLoading(false);
    }
  }, [user]);

  const upcomingBookings = useMemo(
    () =>
      bookings
        .filter(
          (booking) =>
            !['completed', 'cancelled', 'no-show'].includes(booking.status) &&
            new Date(booking.scheduled_datetime).getTime() >= Date.now()
        )
        .sort(
          (a, b) =>
            new Date(a.scheduled_datetime).getTime() - new Date(b.scheduled_datetime).getTime()
        ),
    [bookings]
  );
  const scopedCoachId = Array.isArray(params.coachId) ? params.coachId[0] : params.coachId;
  const scopedCoachName = Array.isArray(params.coachName) ? params.coachName[0] : params.coachName;
  const visibleSessions = useMemo(
    () => (scopedCoachId ? sessions.filter((session) => session.athlete_id === scopedCoachId) : sessions),
    [sessions, scopedCoachId]
  );
  const visibleCoaches = useMemo(
    () => directoryResults(coaches, search, '', onlyOpen, sortBy),
    [coaches, search, onlyOpen, sortBy]
  );

  useFocusEffect(
    useCallback(() => {
      if (params.tab) setTab(parseTab(params.tab));
      setLoading(true);
      void load();
    }, [params.tab, load])
  );

  const messageCoach = async (coachId: string) => {
    if (!user) return promptSignIn(router, 'message a coach');
    if (openingMessageId) return;
    setOpeningMessageId(coachId);
    setError(null);
    try {
      const data = await apiFetch<{ threadId: string }>('/api/guild/messages/coach-inquiry', {
        method: 'POST',
        body: JSON.stringify({ coachUserId: coachId, senderMode: 'family' }),
      });
      router.push(`/thread/${data.threadId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not message coach');
    } finally {
      setOpeningMessageId(null);
    }
  };

  const addTrainingToCart = async (sessionId: string) => {
    if (!user) return promptSignIn(router, 'book training');
    if (addingSessionId) return;
    setAddingSessionId(sessionId);
    setError(null);
    try {
      await addSession(sessionId);
      router.push('/(tabs)/cart');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add training to cart');
    } finally {
      setAddingSessionId(null);
    }
  };

  if (loading && sessions.length === 0 && coaches.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.sub}>
          {scopedCoachName
            ? `Open small groups with ${scopedCoachName}.`
            : isAthlete
              ? 'Join an open small group, follow coaches, or build your next private or partner session.'
              : 'Join an open session or choose a coach to view their profile and availability.'}
        </Text>

        <View style={styles.segment}>
          <Pressable
            style={[styles.segmentBtn, tab === 'available' && styles.segmentBtnActive]}
            onPress={() => {
              setTab('available');
              router.setParams({ tab: 'available' });
            }}
          >
            <Text style={[styles.segmentText, tab === 'available' && styles.segmentTextActive]}>
              Open
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segmentBtn, tab === 'request' && styles.segmentBtnActive]}
            onPress={() => {
              setTab('request');
              router.setParams({ tab: 'request' });
            }}
          >
            <Text style={[styles.segmentText, tab === 'request' && styles.segmentTextActive]}>
              Coaches
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segmentBtn, tab === 'mine' && styles.segmentBtnActive]}
            onPress={() => {
              if (!user) return promptSignIn(router, 'see your training');
              setTab('mine');
              router.setParams({ tab: 'mine' });
            }}
          >
            <Text style={[styles.segmentText, tab === 'mine' && styles.segmentTextActive]}>
              My Training
            </Text>
          </Pressable>
        </View>
        {user && tab === 'request' ? (
          <View style={styles.viewToggle}>
            <Pressable
              style={[styles.viewToggleBtn, coachView === 'list' && styles.viewToggleBtnActive]}
              onPress={() => setCoachView('list')}
            >
              <Ionicons name="list" size={14} color={coachView === 'list' ? colors.black : colors.textSecondary} />
              <Text style={[styles.viewToggleText, coachView === 'list' && styles.viewToggleTextActive]}>List</Text>
            </Pressable>
            <Pressable
              style={[styles.viewToggleBtn, coachView === 'map' && styles.viewToggleBtnActive]}
              onPress={() => setCoachView('map')}
            >
              <Ionicons name="map-outline" size={14} color={coachView === 'map' ? colors.black : colors.textSecondary} />
              <Text style={[styles.viewToggleText, coachView === 'map' && styles.viewToggleTextActive]}>Map</Text>
            </Pressable>
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      {tab === 'available' ? (
        <FlatList
          data={visibleSessions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void load()}
              tintColor={colors.accent}
            />
          }
          renderItem={({ item }) => {
            const spots =
              item.max_participants != null
                ? Math.max(0, item.max_participants - (item.current_participants ?? 0))
                : null;
            const price = formatPrice(item);
            const cartQuantity = sessionLineCount(item.id);
            const canAdd = spots == null || cartQuantity < spots;
            return (
              <View style={styles.card}>
                {item.coach ? (
                  <Pressable
                    style={styles.sessionCoach}
                    onPress={() => router.push(`/coach/${item.coach!.id}`)}
                    accessibilityRole="link"
                    accessibilityLabel={`View ${item.coach.first_name} ${item.coach.last_name}'s coach profile`}
                  >
                    {item.coach.photo_url ? (
                      <Image
                        source={{ uri: item.coach.photo_url }}
                        style={styles.sessionCoachAvatar}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={[styles.sessionCoachAvatar, styles.avatarPlaceholder]}>
                        <Text style={styles.sessionCoachLetter}>{item.coach.first_name?.[0] ?? '?'}</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sessionCoachName}>
                        {item.coach.first_name} {item.coach.last_name}
                      </Text>
                      {item.coach.school ? (
                        <Text style={styles.sessionCoachSchool}>{item.coach.school}</Text>
                      ) : null}
                    </View>
                    <Text style={styles.profileLink}>Profile →</Text>
                  </Pressable>
                ) : null}

                <View style={styles.sessionDetails}>
                  <Text style={styles.cardKicker}>SMALL GROUP</Text>
                  <Text style={styles.cardTitle}>{item.focus_area?.trim() || 'Small-group training'}</Text>
                  <Text style={styles.cardMeta}>{formatWhen(item.scheduled_datetime)}</Text>
                  {item.facility?.name ? <Text style={styles.cardMeta}>{item.facility.name}</Text> : null}
                  <View style={styles.cardFooter}>
                    <Text style={styles.cta}>
                      {spots != null ? `${spots} spot${spots === 1 ? '' : 's'} left` : 'Join'}
                    </Text>
                    {price ? <Text style={styles.price}>{price}</Text> : null}
                  </View>
                  <View style={styles.sessionActions}>
                    <Pressable
                      style={styles.sessionSecondaryButton}
                      onPress={() =>
                        user
                          ? router.push(`/session/${item.id}`)
                          : promptSignIn(router, 'view session details')
                      }
                    >
                      <Text style={styles.sessionSecondaryText}>View session</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.sessionPrimaryButton, !canAdd && styles.buttonUnavailable]}
                      onPress={() => void addTrainingToCart(item.id)}
                      disabled={!canAdd || addingSessionId !== null}
                    >
                      <Text style={styles.sessionPrimaryText}>
                        {addingSessionId === item.id
                          ? 'Adding…'
                          : cartQuantity > 0
                            ? `Add another spot`
                            : 'Add to cart'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No open small groups right now</Text>
              <Text style={styles.empty}>
                {scopedCoachName
                  ? `${scopedCoachName} has no open small groups right now. View availability or send a message.`
                  : isAthlete
                    ? 'Pick a coach to request a private, partner, or new small-group session.'
                    : 'Book a coach directly for private, partner, or small-group training.'}
              </Text>
              <Pressable
                style={styles.emptyButton}
                onPress={() => {
                  if (scopedCoachId) {
                    router.push(`/coach/${scopedCoachId}`);
                  } else {
                    setTab('request');
                    router.setParams({ tab: 'request' });
                  }
                }}
              >
                <Text style={styles.emptyButtonText}>{scopedCoachId ? 'Back to coach' : 'View coaches'}</Text>
              </Pressable>
            </View>
          }
        />
      ) : tab === 'request' && user && coachView === 'map' ? (
        <View style={styles.mapFull}>
          <MapView style={StyleSheet.absoluteFill} initialRegion={NC_REGION} userInterfaceStyle="dark">
            {pins.map((pin) => (
              <Marker
                key={pin.pinKey}
                coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
                pinColor={pin.hasOpenSession ? '#22C55E' : '#B89D60'}
                title={`${pin.firstName} ${pin.lastName}`}
                description={pin.hasOpenSession ? `${pin.facilityName} · open sessions` : pin.facilityName}
                onCalloutPress={() => router.push(`/coach/${pin.coachId}`)}
              />
            ))}
          </MapView>
          <View style={styles.mapLegend}>
            <View style={styles.mapLegendRow}>
              <View style={[styles.mapLegendDot, { backgroundColor: '#22C55E' }]} />
              <Text style={styles.mapLegendText}>Has open sessions</Text>
            </View>
            <View style={styles.mapLegendRow}>
              <View style={[styles.mapLegendDot, { backgroundColor: '#B89D60' }]} />
              <Text style={styles.mapLegendText}>Coach location</Text>
            </View>
            <Text style={styles.mapLegendHint}>Tap a pin, then the name card, to open the coach.</Text>
          </View>
        </View>
      ) : tab === 'request' ? (
        <FlatList
          data={visibleCoaches}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.coachListIntro}>
              <Text style={styles.coachListIntroTitle}>Find a coach</Text>
              <Text style={styles.coachListIntroText}>Open sessions in the next 14 days</Text>
              {!directory.scheduleKnown || !directory.locationsKnown ? <Text style={styles.meta}>Some times or locations are unavailable. Pull down to retry.</Text> : null}
              <TextInput accessibilityLabel="Search coaches, schools or gyms" value={search} onChangeText={setSearch}
                style={styles.coachSearch} placeholder="Coach, school or gym" placeholderTextColor={colors.textMuted} />
              <View style={styles.coachFilters}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: onlyOpen }} onPress={() => setOnlyOpen(!onlyOpen)} style={styles.coachFilter}>
                  <Text style={styles.profileHint}>{onlyOpen ? '✓ ' : ''}Open only</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.coachFilter}
                  onPress={() => setSortBy(sortBy === 'soonest' ? 'location' : sortBy === 'location' ? 'name' : 'soonest')}>
                  <Text style={styles.profileHint}>Sort by {sortBy === 'soonest' ? 'time' : sortBy}</Text>
                </Pressable>
              </View>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void load()}
              tintColor={colors.accent}
            />
          }
          renderItem={({ item }) => (
            <View style={styles.coachRow}>
              <Pressable style={styles.coachIdentity} onPress={() => router.push(`/coach/${item.id}`)}>
                {item.photo_url ? (
                  <Image source={{ uri: item.photo_url }} style={styles.avatar} resizeMode="contain" />
                ) : (
                  <View style={[styles.avatar, styles.avatarPlaceholder]}>
                    <Text style={styles.avatarLetter}>{item.first_name?.[0] ?? '?'}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {item.first_name} {item.last_name}
                  </Text>
                  <Text style={styles.meta}>{item.school ?? 'Coach'}</Text>
                  {item.review_count ? (
                    <Text style={styles.meta}>
                      ★ {Number(item.average_rating ?? 0).toFixed(1)} · {item.review_count} reviews
                    </Text>
                  ) : null}
                  {item.venues.length ? <Text style={styles.meta}>{item.venues.map(v => v.name).join(' · ')}</Text> : null}
                  <Text style={styles.profileHint}>Request training →</Text>
                </View>
              </Pressable>
              <View style={{ maxWidth: '42%', gap: 8 }}>
                {item.next ? <Pressable accessibilityRole="link" style={styles.coachFilter}
                  onPress={() => void Linking.openURL(API_URL + sessionsPath(item)).catch(() => setError('Could not open sessions.'))}>
                  <Text style={styles.profileHint}>View sessions →</Text>
                  <Text style={styles.meta}>{new Date(item.next).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} ET</Text>
                </Pressable> : null}
              <Pressable
                style={styles.coachMessageButton}
                onPress={() => void messageCoach(item.id)}
                disabled={openingMessageId !== null}
                accessibilityRole="button"
                accessibilityLabel={`Message ${item.first_name} ${item.last_name}`}
              >
                <Text style={styles.coachMessageText}>
                  {openingMessageId === item.id ? '…' : 'Message'}
                </Text>
              </Pressable>
              </View>
            </View>
          )}
          ListEmptyComponent={<Pressable onPress={() => { setOnlyOpen(false); setSearch(''); }} style={styles.emptyButton}>
            <Text style={styles.emptyButtonText}>No matches · Show all coaches</Text>
          </Pressable>}
        />
      ) : (
        <FlatList
          data={upcomingBookings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.accent} />
          }
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => router.push(`/booking/${item.id}`)}>
              <View style={styles.bookingTop}>
                <Text style={styles.cardKicker}>{sessionTypeLabel(item.session_type).toUpperCase()}</Text>
                <Text style={styles.bookingStatus}>{statusLabel(item.status)}</Text>
              </View>
              <Text style={styles.cardTitle}>
                {item.focus_area?.trim() ||
                  (item.coach ? `${item.coach.first_name} ${item.coach.last_name}` : 'Training')}
              </Text>
              <Text style={styles.cardMeta}>{formatWhen(item.scheduled_datetime)}</Text>
              {item.facility?.name ? <Text style={styles.cardMeta}>{item.facility.name}</Text> : null}
            </Pressable>
          )}
          ListEmptyComponent={
            <View>
              <Text style={styles.empty}>No upcoming training.</Text>
              {isAthlete ? (
                <Text style={styles.emptySub}>
                  Join a small group or book a coach to keep building your Guild session count.
                </Text>
              ) : null}
              <Pressable
                style={styles.historyLink}
                onPress={() => router.push({ pathname: '/(tabs)/bookings', params: { view: 'past' } })}
              >
                <Text style={styles.cta}>View training history</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  sub: { ...typography.body, color: colors.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 14 },
  segment: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  segmentBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  segmentText: { ...typography.bodyMedium, fontSize: 12, color: colors.textSecondary },
  segmentTextActive: { ...typography.bodyBold, color: colors.accent },
  error: { color: colors.danger, marginTop: 8, fontFamily: 'Inter_400Regular' },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  empty: { ...typography.body, color: colors.textMuted, marginTop: 12 },
  emptySub: { ...typography.body, color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6 },
  emptyState: { marginTop: 16 },
  emptyTitle: { ...typography.bodySemi, color: colors.text, fontSize: 16 },
  emptyButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    marginTop: 16,
    paddingHorizontal: 18,
    borderRadius: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: { ...typography.bodyBold, color: colors.black, fontSize: 13 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 4,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
  },
  cardKicker: {
    ...typography.brand,
    fontSize: 10,
    color: colors.accent,
    marginBottom: 6,
  },
  sessionCoach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sessionCoachAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.black,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  sessionCoachLetter: { ...typography.bodyBold, color: colors.accent, fontSize: 15 },
  sessionCoachName: { ...typography.bodySemi, color: colors.text, fontSize: 15 },
  sessionCoachSchool: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  profileLink: { ...typography.bodyBold, color: colors.accent, fontSize: 11 },
  sessionDetails: { minHeight: 100 },
  cardTitle: { ...typography.bodySemi, fontSize: 17, color: colors.text },
  cardMeta: { ...typography.body, color: colors.textSecondary, marginTop: 4, fontSize: 13 },
  cardFooter: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sessionActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  sessionPrimaryButton: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionPrimaryText: { ...typography.bodyBold, color: colors.black, fontSize: 12 },
  sessionSecondaryButton: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionSecondaryText: { ...typography.bodyBold, color: colors.text, fontSize: 12 },
  buttonUnavailable: { opacity: 0.4 },
  bookingTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bookingStatus: { ...typography.bodySemi, color: colors.success, fontSize: 12 },
  historyLink: { minHeight: 48, justifyContent: 'center', marginTop: 12 },
  price: { ...typography.bodyBold, color: colors.accent, fontSize: 14 },
  coachSearch: { color: colors.text, minHeight: 48, paddingHorizontal: 12, fontSize: 16, borderWidth: 1, borderColor: colors.textMuted, borderRadius: 12 },
  coachFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  coachFilter: { minHeight: 44, justifyContent: 'center' },
  coachListIntro: {
    marginTop: 12,
    marginBottom: 4,
  },
  viewToggle: { flexDirection: 'row', gap: 8, marginTop: 10 },
  viewToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  viewToggleBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  viewToggleText: { ...typography.bodyMedium, color: colors.textSecondary, fontSize: 12 },
  viewToggleTextActive: { ...typography.bodyBold, color: colors.black },
  mapFull: { flex: 1 },
  mapLegend: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  mapLegendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mapLegendDot: { width: 10, height: 10, borderRadius: 5 },
  mapLegendText: { ...typography.bodyMedium, color: colors.text, fontSize: 12 },
  mapLegendHint: { ...typography.body, color: colors.textMuted, fontSize: 10, marginTop: 4 },
  coachListIntroTitle: { ...typography.bodySemi, color: colors.text, fontSize: 15 },
  coachListIntroText: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  coachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  coachIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
  },
  profileHint: { ...typography.bodySemi, color: colors.accent, fontSize: 10, marginTop: 5 },
  coachMessageButton: {
    minWidth: 76,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachMessageText: { ...typography.bodySemi, color: colors.text, fontSize: 11 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.black,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  avatarPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { ...typography.bodyBold, fontSize: 18, color: colors.accent },
  name: { ...typography.bodySemi, fontSize: 16, color: colors.text },
  meta: { ...typography.body, color: colors.textSecondary, fontSize: 13, marginTop: 2 },
  cta: { ...typography.bodyBold, color: colors.accent, fontSize: 14 },
});
