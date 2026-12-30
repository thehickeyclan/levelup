import { requestedSize, selectInStock, sizeSuffix } from '@/lib/market-intent';
import { Ionicons } from '@expo/vector-icons';
import { SELLER_NOTES_HINT } from '@/lib/listing-presentation';
import { Protection } from '@/components/protection';
import { dealOptions } from '@/lib/market-guide';
import { VaultSharePanel } from '@/components/vault-share-panel';
import { Modal as StoryModal } from 'react-native';
import { safetyTip, dollars, canTrade, takesOffers } from '@/lib/market-stories';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { promptSignIn } from '@/lib/guest';
import { reportContent } from '@/lib/moderation';
import { marketColors as colors, typography } from '@/lib/theme';
import { disclosureLabel } from '@/lib/disclosure-tags';

type ValueReference = {
  mid_cents: number;
  low_cents: number | null;
  high_cents: number | null;
  confidence: string;
  source_label: string;
  detail_label: string | null;
  stock_caveat: string | null;
};

type ValueEvidence = {
  reason: string;
  lines: string[];
  source_label: string;
  stock_caveat: string | null;
};

type Listing = {
  reserved?: boolean;
  reservedForViewer?: boolean;
  status?: string | null;
  id: string;
  title: string;
  brand?: string | null;
  model?: string | null;
  price_cents?: number | null;
  description?: string | null;
  seller_notes?: string | null;
  description_provenance?: 'seller' | 'legacy' | 'empty';
  legacy_description?: string;
  seller_notes_review?: string;
  model_facts?: string[];
  primary_image_url?: string | null;
  market_listing_images?: {
    id: string;
    public_url: string;
    clean_public_url?: string | null;
    use_clean?: boolean;
    display_order: number;
  }[];
  size?: number | null;
  condition?: string | null;
  disclosure_tags?: string[] | null;
  wear_state?: string | null;
  listing_type?: string | null;
  shipping_cents?: number | null;
  open_to_trade?: boolean;
  accepts_offers?: boolean;
  colorway?: string | null;
};

type Seller = {
  id?: string | null;
  displayName?: string | null;
  school?: string | null;
  photoUrl?: string | null;
};

export default function ListingDetailScreen() {
  const { id, published, size: requested } = useLocalSearchParams<{ id: string; published?: string; size?: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  type Stock = { size_us: number; quantity: number };
  const [stock, setStock] = useState<Stock[]>([]);
  const [sizeUs, setSizeUs] = useState<number | null>(null);
  const returnToPair = { listing: id, size: (sizeUs ?? requestedSize(requested))?.toString() };
  const [listing, setListing] = useState<Listing | null>(null);
  const [seller, setSeller] = useState<Seller | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [savingFollow, setSavingFollow] = useState(false);
  const [storyOpen, setStoryOpen] = useState(published === '1');
  const [isOwner, setIsOwner] = useState(false);
  const [openingDM, setOpeningDM] = useState(false);
  const [askPublicly, setAskPublicly] = useState(false);
  const [question, setQuestion] = useState('');
  const [sendingQuestion, setSendingQuestion] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [valueReference, setValueReference] = useState<ValueReference | null>(null);
  const [valueEvidence, setValueEvidence] = useState<ValueEvidence | null>(null);
  const [repriceHint, setRepriceHint] = useState<{ ratio: number; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch<{
          listing: Listing;
          sizes?: Stock[];
          seller?: Seller;
          following?: boolean;
          viewer?: { isSeller?: boolean };
          value_reference?: ValueReference | null;
          value_evidence?: ValueEvidence | null;
          reprice_hint?: { ratio: number; message: string } | null;
        }>(`/api/market/listings/${id}`);
        if (!cancelled) {
          setStock(res.sizes ?? []);
          setSizeUs(selectInStock(res.sizes ?? [], requested));
          setListing(res.listing);
          setValueReference(res.value_reference ?? null);
          setValueEvidence(res.value_evidence ?? null);
          setRepriceHint(res.reprice_hint ?? null);
          setSeller(res.seller ?? null);
          setFollowing(res.following === true);
          setIsOwner(res.viewer?.isSeller === true);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load listing');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, requested]);

  const images = useMemo(() => {
    const rows = [...(listing?.market_listing_images ?? [])].sort(
      (a, b) => a.display_order - b.display_order,
    );
    if (rows.length > 0) {
      return rows.map((image) => ({
        id: image.id,
        url: image.use_clean && image.clean_public_url ? image.clean_public_url : image.public_url,
      }));
    }
    return listing?.primary_image_url ? [{ id: 'primary', url: listing.primary_image_url }] : [];
  }, [listing]);
  const [activeImage, setActiveImage] = useState(0);
  const galleryWidth = Math.max(280, width - 40);

  if (!listing && !error) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!listing) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  const listingType = listing.listing_type ?? '';
  const isCollection = listingType === 'collection' || listingType === 'vault';
  const pair = { ...listing, price_cents: listing.price_cents ?? null };
  const active = !listing.reserved && (listing.status == null || listing.status === 'active');
  const canBuy = active && listingType === 'sell' && (listing.price_cents ?? 0) > 0;
  const canMakeOffer = active && !isOwner && (canTrade(pair) || takesOffers(pair));
  const { action: offerLabel, availability } = dealOptions(pair);
  async function toggleFollow() {
    if (!session) return promptSignIn(router, 'favorite this pair', returnToPair);
    if (savingFollow) return;
    setSavingFollow(true);
    setError(null);
    try {
      await apiFetch(`/api/market/listings/${id}/follow`, { method: following ? 'DELETE' : 'POST' });
      setFollowing(!following);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update favorites');
    } finally {
      setSavingFollow(false);
    }
  }

  async function messageSeller() {
    if (!session) return promptSignIn(router, 'message the seller', returnToPair);
    if (openingDM) return;
    setOpeningDM(true);
    try {
      const chat = await apiFetch<{ id: string }>('/api/guild/messages/threads', {
        method: 'POST',
        body: JSON.stringify({ listingId: id }),
      });
      router.push(`/thread/${chat.id}`);
    } catch {
      Alert.alert('DM unavailable', 'Nothing was posted.');
    } finally {
      setOpeningDM(false);
    }
  }

  async function askSeller() {
    if (!session) return promptSignIn(router, 'post a public question', returnToPair);
    const text = question.trim();
    if (!text || sendingQuestion) return;
    setSendingQuestion(true);
    setError(null);
    try {
      const result = await apiFetch<{ thread_id?: string }>(`/api/market/listings/${id}/qa`, {
        method: 'POST',
        body: JSON.stringify({ question: text }),
      });
      setQuestion('');
      setAskPublicly(false);
      if (result.thread_id) {
        router.push(`/thread/${result.thread_id}`);
      } else {
        Alert.alert('Question posted', 'Your question is public.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not post your question');
    } finally {
      setSendingQuestion(false);
    }
  }

  async function buyNow() {
    if (!session) return promptSignIn(router, 'buy this pair', returnToPair);
    if (checkingOut || (stock.length && !sizeUs)) return;
    setCheckingOut(true);
    setError(null);
    try {
      const result = await apiFetch<{ checkoutUrl?: string; orderRef?: string }>('/api/market/checkout', {
        method: 'POST',
        body: JSON.stringify({
          listingId: id,
          sizeUs: sizeUs ?? undefined,
          totalCents: (listing?.price_cents ?? 0) + (listing?.shipping_cents ?? 0),
        }),
      });
      if (!result.checkoutUrl) throw new Error('Could not start secure checkout');
      await WebBrowser.openBrowserAsync(result.checkoutUrl);
      router.push('/market-activity');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start checkout');
    } finally {
      setCheckingOut(false);
    }
  }

  async function shareListing() {
    const currentListing = listing;
    if (!currentListing) return;
    try {
      const title = marketListingShareTitle(currentListing);
      const coverVersion = images[0]?.id;
      const url = marketListingShareUrl(currentListing.id, coverVersion);
      // React Native's iOS `url` share field can be serialized as an Apple
      // binary plist by some share targets. A plain-text message keeps the
      // URL readable and still lets Messages generate its link preview.
      await Share.share({
        title,
        message: marketListingShareMessage(currentListing, url),
      });
    } catch (e) {
      Alert.alert('Could not share', e instanceof Error ? e.message : 'Try again in a moment.');
    }
  }

  const editDescription = isOwner && !listing.reserved && ['active','draft','archived'].includes(listing.status ?? '');
  const about = (
    <>
      {' '}
      {seller ? (
        <Pressable
          style={styles.sellerCard}
          onPress={() => seller.id && router.push(`/seller/${seller.id}`)}
          disabled={!seller.id}
        >
          {seller.photoUrl ? (
            <Image source={{ uri: seller.photoUrl }} style={styles.sellerPhoto} />
          ) : (
            <View style={styles.sellerPhotoPlaceholder}>
              <Text style={styles.sellerInitial}>{seller.displayName?.replace(/^@/, '').charAt(0) ?? 'G'}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.sellerLabel}>SELLER</Text>
            <Text style={styles.sellerName}>{seller.displayName || 'Guild member'}</Text>
          </View>
          {seller.id ? <Text style={styles.sellerViewLink}>View ›</Text> : null}
        </Pressable>
      ) : null}
      {listing.seller_notes || editDescription ? (
        <View style={styles.descriptionCard}>
          <Text style={styles.sectionLabel}>Seller notes</Text>
          {editDescription ? (
            <OwnerDescription key={listing.id} listing={listing} saved={description =>
              setListing(current => current?.id === listing.id ? { ...current, seller_notes: description, description } : current)} />
          ) : <Text style={styles.body}>{listing.seller_notes}</Text>}
        </View>
      ) : null}
      {!!listing.model_facts?.length && <View style={styles.descriptionCard}><Text style={styles.sectionLabel}>About this shoe</Text>{listing.model_facts.map(fact => <Text key={fact} style={styles.body}>{fact}</Text>)}</View>}
    </>
  );
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      {images.length > 0 ? (
        <View>
          <FlatList
            data={images}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(image) => image.id}
            onMomentumScrollEnd={(event) => {
              setActiveImage(Math.round(event.nativeEvent.contentOffset.x / galleryWidth));
            }}
            renderItem={({ item }) => (
              <View style={[styles.imageFrame, { width: galleryWidth }]}>
                <Image source={{ uri: item.url }} style={styles.image} resizeMode="contain" />
              </View>
            )}
          />
          {!isOwner ? (
            <Pressable
              style={styles.heartButton}
              hitSlop={8}
              onPress={() => void toggleFollow()}
              disabled={savingFollow}
            >
              <Text style={[styles.heart, following && styles.heartActive]}>
                {following ? '\u2665' : '\u2661'}
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.galleryFooter}>
            <View style={styles.dots}>
              {images.map((image, index) => (
                <View key={image.id} style={[styles.dot, activeImage === index && styles.dotActive]} />
              ))}
            </View>
            <Text style={styles.imageCount}>
              {activeImage + 1} / {images.length}
            </Text>
          </View>
        </View>
      ) : (
        <View style={[styles.imageFrame, { width: galleryWidth }]}>
          <Text style={styles.emptyPhoto}>No photo</Text>
        </View>
      )}

      <Text style={styles.brand}>{listing.brand?.toUpperCase() || 'GUILD MARKET'}</Text>
      <Text style={styles.title}>{listing.model || listing.title}</Text>
      {listing.disclosure_tags?.length ? (
        <View style={styles.disclosureBadgeRow}>
          {listing.disclosure_tags.map((code) => (
            <View key={code} style={styles.disclosureBadge}>
              <Text style={styles.disclosureBadgeText}>{disclosureLabel(code).toUpperCase()}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.badges}>
        {!stock.length && listing.size ? <DetailBadge text={`Size ${listing.size}`} /> : null}
        {listing.wear_state ? (
          <DetailBadge
            text={
              listing.wear_state === 'bnib'
                ? 'New in box'
                : listing.wear_state === 'new_no_box'
                  ? 'New without box'
                  : listing.condition?.replace('_', ' ') || 'Used'
            }
          />
        ) : listing.condition ? (
          <DetailBadge text={listing.condition} />
        ) : null}
        {listing.colorway ? <DetailBadge text={listing.colorway} /> : null}
      </View>

      <View style={styles.priceRow}>
        <Text style={styles.price}>
          {listing.reserved
            ? 'Reserved'
            : !active
              ? 'Unavailable'
              : canBuy
                ? dollars(listing.price_cents!)
                : listingType === 'trade'
                  ? 'Trade only'
                  : isCollection && !takesOffers(pair)
                    ? 'Collection only'
                    : 'Open to offers'}
        </Text>
        {(canBuy || (canMakeOffer && takesOffers(pair))) && listing.shipping_cents ? (
          <Text style={styles.shipping}>+ {dollars(listing.shipping_cents)} shipping</Text>
        ) : null}
      </View>

      {active && canBuy && !!availability && <Text style={styles.shipping}>{availability}</Text>}
      {isOwner ? (
        <View style={styles.actionGrid}>
          <Pressable
            style={[styles.actionButton, styles.actionButtonPrimary]}
            onPress={() => router.push(`/manage-listing/${id}`)}
          >
            <Text style={styles.buttonText}>Manage listing</Text>
          </Pressable>
          {listing.reservedForViewer && (
            <Pressable style={styles.actionButtonPrimary} onPress={() => router.push('/market-activity')}>
              <Text style={styles.buttonText}>View activity</Text>
            </Pressable>
          )}
          {active && (
            <>
              <Pressable
                style={[styles.actionButton, styles.actionButtonSecondary]}
                onPress={() => setStoryOpen(true)}
              >
                <Text style={styles.actionButtonSecondaryText}>Share</Text>
              </Pressable>
              {storyOpen && (
                <StoryModal
                  animationType="slide"
                  presentationStyle="pageSheet"
                  onRequestClose={() => setStoryOpen(false)}
                >
                  <ScrollView
                    style={{ backgroundColor: '#0a0a0a' }}
                    contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 52 }}
                  >
                    <Pressable
                      style={{ alignSelf: 'flex-end', padding: 14 }}
                      onPress={() => setStoryOpen(false)}
                    >
                      <Text style={{ color: '#dfbb78', fontWeight: '700' }}>Close</Text>
                    </Pressable>
                    <VaultSharePanel key={listing.id} id={listing.id} />
                  </ScrollView>
                </StoryModal>
              )}
            </>
          )}
        </View>
      ) : (
        <>
          <View style={styles.actionPanel}>
            <Text style={styles.shipping}>{safetyTip}</Text>
            {canBuy && stock.length > 0 && (
              <View>
                <Text style={styles.shipping}>
                  {stock.some((row) => row.quantity > 0) ? 'Choose size (US men)' : 'Sold out'}
                </Text>
                <View style={styles.badges}>
                  {stock
                    .filter((row) => row.quantity > 0)
                    .map((row) => (
                      <Pressable
                        key={row.size_us}
                        onPress={() => setSizeUs(row.size_us)}
                        accessibilityState={{ selected: sizeUs === row.size_us }}
                        style={{
                          padding: 14,
                          backgroundColor: sizeUs === row.size_us ? '#dfbb78' : '#242424',
                          borderRadius: 10,
                        }}
                      >
                        <Text style={{ color: sizeUs === row.size_us ? 'black' : 'white' }}>
                          {row.size_us}
                        </Text>
                      </Pressable>
                    ))}
                </View>
              </View>
            )}
            <View style={styles.actionGridCompact}>
              {canBuy ? (
                <Pressable
                  style={[styles.actionButton, styles.actionButtonPrimary]}
                  onPress={() => void buyNow()}
                  disabled={checkingOut || (stock.length > 0 && !sizeUs)}
                >
                  {checkingOut ? (
                    <ActivityIndicator color={colors.black} />
                  ) : (
                    <Text style={styles.buttonText}>
                      {stock.length && !sizeUs ? 'Choose size' : 'Buy Now'}
                    </Text>
                  )}
                </Pressable>
              ) : null}
              {canMakeOffer ? (
                <Pressable
                  style={[
                    styles.actionButton,
                    canBuy ? styles.actionButtonSecondary : styles.actionButtonPrimary,
                  ]}
                  onPress={() =>
                    session ? router.push(`/make-offer/${id}${sizeSuffix(returnToPair.size)}`) : promptSignIn(router, 'make an offer', returnToPair)
                  }
                >
                  <Text style={[styles.buttonText, canBuy && styles.actionButtonSecondaryText]}>
                    {offerLabel}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {isCollection && !canMakeOffer ? (
              <Text style={styles.actionHint}>Vault only. This pair is on display and closed to offers.</Text>
            ) : null}
            {active && !askPublicly && (
              <View style={styles.actionGridCompact}>
                {(!isCollection || listing.accepts_offers !== false) && (
                  <Pressable
                    onPress={() => void messageSeller()}
                    disabled={openingDM}
                    style={[styles.actionButton, styles.actionButtonSecondary]}
                  >
                    <Text style={styles.actionButtonSecondaryText}>
                      <Ionicons name="lock-closed-outline" size={14} />{' '}
                      {openingDM ? 'Opening…' : 'Private DM'}
                    </Text>
                    <Text style={styles.audience}>To the seller</Text>
                  </Pressable>
                )}
                <Pressable
                  style={[styles.actionButton, styles.actionButtonSecondary]}
                  onPress={() =>
                    session ? setAskPublicly(!askPublicly) : promptSignIn(router, 'ask publicly', returnToPair)
                  }
                >
                  <Text style={styles.actionButtonSecondaryText}>
                    <Ionicons name="globe-outline" size={14} /> Ask publicly
                  </Text>
                  <Text style={styles.audience}>Visible on listing</Text>
                </Pressable>
              </View>
            )}
            <Protection />
            {about}
            {askPublicly && (
              <View style={styles.askCard}>
                <Text style={styles.askHelp}>
                  Anyone viewing this listing can read your question. Keep contact details private.
                </Text>
                <TextInput
                  value={question}
                  onChangeText={setQuestion}
                  accessibilityLabel="Public question"
                  placeholder="How much wear is on the soles?"
                  maxLength={500}
                  placeholderTextColor={colors.textSecondary}
                  multiline
                  style={styles.askInput}
                />
                <Pressable
                  style={[styles.askButton, (!question.trim() || sendingQuestion) && styles.disabled]}
                  onPress={() => void askSeller()}
                  disabled={!question.trim() || sendingQuestion}
                >
                  {sendingQuestion ? (
                    <ActivityIndicator color={colors.black} />
                  ) : (
                    <Text style={styles.buttonText}>Post public question</Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={sendingQuestion}
                  style={styles.utilityButton}
                  onPress={() => {
                    setQuestion('');
                    setAskPublicly(false);
                  }}
                >
                  <Text style={styles.utilityButtonText}>Cancel</Text>
                </Pressable>
              </View>
            )}
            <View style={styles.utilityGrid}>
              <Pressable
                style={styles.utilityButton}
                onPress={() => reportContent('listing', listing?.id ?? '')}
              >
                <Text style={styles.utilityButtonText}>Report</Text>
              </Pressable>
              {listing.status === 'active' && (
                <Pressable style={styles.utilityButton} onPress={() => void shareListing()}>
                  <Text style={styles.utilityButtonText}>Share</Text>
                </Pressable>
              )}
            </View>
          </View>
        </>
      )}
      {isOwner && (
        <>
          <Protection />
          {about}
        </>
      )}
      {isOwner && repriceHint ? (
        <View style={styles.repriceCard}>
          <Text style={styles.repriceKicker}>PRICED ABOVE THE REFERENCE</Text>
          <Text style={styles.referenceMeta}>{repriceHint.message}</Text>
        </View>
      ) : null}

      {valueReference ? (
        <View style={styles.referenceCard}>
          <View style={styles.referenceTop}>
            <Text style={styles.referenceKicker}>
              {listing.listing_type === 'collection' ? 'GUILD MARKET VALUE' : 'GUILD SOLD-PRICE REFERENCE'}
            </Text>
            <Text style={styles.referenceValue}>
              ~${Math.round(valueReference.mid_cents / 100)}
              {valueReference.low_cents != null && valueReference.high_cents != null
                ? `  (${Math.round(valueReference.low_cents / 100)}–${Math.round(valueReference.high_cents / 100)})`
                : ''}
            </Text>
          </View>
          <Text style={styles.referenceMeta}>
            {valueReference.source_label}
            {valueReference.detail_label ? ` · ${valueReference.detail_label}` : ''}
          </Text>
          {valueReference.stock_caveat ? (
            <Text style={styles.referenceMeta}>{valueReference.stock_caveat}</Text>
          ) : null}
        </View>
      ) : valueEvidence ? (
        <View style={styles.evidenceCard}>
          <Text style={styles.evidenceKicker}>
            {listing.listing_type === 'collection' ? 'GUILD MARKET EVIDENCE' : 'GUILD SOLD-PRICE EVIDENCE'}
          </Text>
          <Text style={styles.referenceMeta}>{valueEvidence.reason}</Text>
          {valueEvidence.lines.map((line) => (
            <Text key={line} style={styles.evidenceLine}>
              {line}
            </Text>
          ))}
          <Text style={styles.referenceMeta}>{valueEvidence.source_label}</Text>
        </View>
      ) : null}

      {active && <Related id={listing.id} brand={listing.brand || ''} />}
    </ScrollView>
  );
}
function Related({ id, brand }: { id: string; brand: string }) {
  const [pairs, set] = useState<Listing[]>([]);
  const router = useRouter();
  useEffect(() => {
    let live = true;
    apiFetch<{ listings: Listing[] }>('/api/market/discover?brand=' + encodeURIComponent(brand))
      .then((d) => {
        if (live) set(d.listings.filter((p) => p.id !== id).slice(0, 6));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, brand]);
  if (!pairs.length) return null;
  return (
    <View style={{ marginVertical: 24 }}>
      <Text style={styles.sectionLabel}>More from {brand || 'the Market'}</Text>
      <ScrollView horizontal>
        {pairs.map((p) => (
          <Pressable
            style={{ width: 152, marginRight: 12 }}
            key={p.id}
            onPress={() => router.push(('/listing/' + p.id) as never)}
          >
            {p.primary_image_url && (
              <Image
                style={{ height: 132, borderRadius: 12, backgroundColor: 'white' }}
                resizeMode="contain"
                source={{ uri: p.primary_image_url }}
              />
            )}
            <Text style={styles.body}>
              {p.model || p.title}
              {p.size ? ' · ' + p.size : ''}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
function DetailBadge({ text, accent = false }: { text: string; accent?: boolean }) {
  return (
    <View style={[styles.detailBadge, accent && styles.detailBadgeAccent]}>
      <Text style={[styles.detailBadgeText, accent && styles.detailBadgeTextAccent]}>{text}</Text>
    </View>
  );
}

function marketListingShareUrl(listingId: string, coverVersion?: string) {
  // Public share page: crawlable by iMessage/social previews (the /market
  // routes are login-gated, which blanks link cards for recipients).
  const url = `https://www.wrestlingguild.com/share/listing/${listingId}`;
  return coverVersion ? `${url}?cover=${encodeURIComponent(coverVersion)}` : url;
}

function marketListingShareTitle(listing: Listing) {
  const brand = listing.brand?.trim();
  const model = listing.model?.trim() || listing.title?.trim();
  return [brand, model].filter(Boolean).join(' ') || 'Guild Market listing';
}

function marketListingShareStatus(listing: Listing) {
  if (listing.price_cents != null) return dollars(listing.price_cents);
  if (listing.listing_type === 'trade') return 'Open to trade';
  if (listing.listing_type === 'collection') {
    return listing.accepts_offers === false ? 'Guild Collection' : 'Guild Collection · offers welcome';
  }
  return 'Make an offer';
}

function marketListingShareMessage(listing: Listing, shareUrl = marketListingShareUrl(listing.id)) {
  const details = [listing.size ? `Size ${listing.size}` : null, marketListingShareStatus(listing)]
    .filter(Boolean)
    .join(' · ');
  return [marketListingShareTitle(listing), details, 'See it on Guild Market:', shareUrl]
    .filter(Boolean)
    .join('\n');
}

const styles = StyleSheet.create({
  heartButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  heart: { fontSize: 22, color: '#8a8a8a', lineHeight: 24 },
  heartActive: { color: '#e0245e' },
  screen: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.background,
  },
  container: { padding: 20, paddingBottom: 48 },
  imageFrame: {
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: '100%', height: '100%', backgroundColor: colors.surfaceRaised },
  emptyPhoto: { ...typography.body, color: colors.textMuted, fontSize: 13 },
  galleryFooter: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
  },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 16, backgroundColor: colors.accent },
  imageCount: { ...typography.bodySemi, color: colors.textSecondary, fontSize: 12 },
  brand: { ...typography.bodyBold, color: colors.accent, fontSize: 12, letterSpacing: 1.3, marginTop: 10 },
  title: { ...typography.display, color: colors.text, fontSize: 27, marginTop: 7 },
  subtitle: { ...typography.body, color: colors.textMuted, fontSize: 13, marginTop: 5 },
  disclosureBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  referenceCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    borderRadius: 10,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginTop: 10,
  },
  repriceCard: {
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.4)',
    borderLeftWidth: 3,
    borderLeftColor: '#f59e0b',
    borderRadius: 10,
    backgroundColor: 'rgba(245,158,11,0.06)',
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginTop: 10,
  },
  repriceKicker: { ...typography.bodySemi, color: '#f59e0b', fontSize: 12, letterSpacing: 0.8 },
  evidenceCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.textMuted,
    borderRadius: 10,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginTop: 10,
  },
  evidenceKicker: { ...typography.bodySemi, color: colors.textSecondary, fontSize: 12, letterSpacing: 0.8 },
  evidenceLine: { ...typography.body, color: colors.text, fontSize: 12, marginTop: 4 },
  referenceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  referenceKicker: { ...typography.bodySemi, color: colors.accentHover, fontSize: 12, letterSpacing: 0.8 },
  referenceValue: { ...typography.bodyBold, color: colors.text, fontSize: 15 },
  referenceMeta: { ...typography.body, color: colors.textMuted, fontSize: 12, marginTop: 4, lineHeight: 15 },
  disclosureBadge: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    backgroundColor: 'rgba(184,157,96,0.14)',
  },
  disclosureBadgeText: {
    ...typography.bodySemi,
    color: colors.accentHover,
    fontSize: 12,
    letterSpacing: 0.8,
  },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 9, marginTop: 13 },
  price: { ...typography.display, fontSize: 25, color: colors.accent },
  shipping: { ...typography.body, color: colors.textMuted, fontSize: 12 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 },
  detailBadge: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  detailBadgeAccent: { borderColor: colors.accent, backgroundColor: 'rgba(184,157,96,0.12)' },
  detailBadgeText: {
    ...typography.bodySemi,
    color: colors.textMuted,
    fontSize: 12,
    textTransform: 'capitalize',
  },
  detailBadgeTextAccent: { color: colors.accent },
  shareButton: {
    alignSelf: 'flex-start',
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareButtonText: { ...typography.bodyBold, color: colors.text, fontSize: 12 },
  sellerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 13,
    marginTop: 20,
  },
  sellerPhoto: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised },
  sellerPhotoPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerInitial: { ...typography.bodyBold, color: colors.accent, fontSize: 16 },
  sellerLabel: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 12, letterSpacing: 1 },
  sellerName: { ...typography.bodySemi, color: colors.text, fontSize: 14, marginTop: 3 },
  sellerSchool: { ...typography.body, color: colors.textMuted, fontSize: 12, marginTop: 2 },
  sellerViewLink: { ...typography.bodySemi, color: colors.accent, fontSize: 13 },
  descriptionCard: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 22, paddingTop: 18 },
  sectionLabel: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 12, letterSpacing: 1.1 },
  body: { ...typography.body, marginTop: 9, fontSize: 14, lineHeight: 21, color: colors.textMuted },
  askCard: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 13,
    padding: 14,
    marginTop: 18,
  },
  askHelp: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 7 },
  askInput: {
    ...typography.body,
    minHeight: 86,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 12,
    padding: 12,
    textAlignVertical: 'top',
  },
  askButton: {
    marginTop: 12,
    backgroundColor: colors.accent,
    borderRadius: 10,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPanel: { marginTop: 20, gap: 10 },
  actionGrid: { flexDirection: 'row', gap: 10, marginTop: 22 },
  actionGridCompact: { flexDirection: 'row', gap: 10 },
  actionButton: {
    flex: 1,
    borderRadius: 10,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonPrimary: { backgroundColor: colors.accent },
  actionButtonSecondary: { borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.background },
  actionButtonSecondaryText: { ...typography.bodyBold, color: colors.accent, fontSize: 14 },
  audience: { ...typography.body, fontSize: 12, color: colors.text, marginVertical: 3 },
  actionHint: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  utilityGrid: { flexDirection: 'row', gap: 10 },
  utilityButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 10,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityButtonText: { ...typography.bodyBold, color: colors.text, fontSize: 12 },
  button: {
    marginTop: 24,
    backgroundColor: colors.accent,
    borderRadius: 10,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  watchButton: {
    marginTop: 20,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  watchButtonText: { ...typography.bodyBold, color: colors.accent, fontSize: 13 },
  buttonText: { ...typography.bodyBold, color: colors.black, fontSize: 14 },
  disabled: { opacity: 0.5 },
  error: { ...typography.body, color: colors.danger },
});


function OwnerDescription({ listing, saved }: { listing: Listing; saved: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function submit() {
    if (saving || draft === null) return;
    setSaving(true);
    try {
      const result = await apiFetch<{ listing: Listing }>('/api/market/listings/' + listing.id, {
        method: 'PATCH',
        body: JSON.stringify({ seller_notes: draft }),
      });
      if (result.listing.id !== listing.id) throw new Error('Check this pair and try again.');
      saved(result.listing.seller_notes ?? '');
      setDraft(null);
    } catch (error) {
      Alert.alert('Could not save description', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }
  if (listing.description_provenance === 'legacy') return <>
    <Text style={styles.body}>Original description needs review. It is not shown as seller notes.</Text>
    <Pressable accessibilityRole="button" style={styles.utilityButton} onPress={() => setDraft(draft === null ? '' : null)}><Text style={styles.utilityButtonText}>{draft === null ? 'Review original privately' : 'Close review'}</Text></Pressable>
    {draft !== null && <><Text style={styles.body}>{listing.legacy_description}</Text><TextInput accessibilityLabel="Draft notes, not saved" style={styles.askInput} multiline value={draft} onChangeText={setDraft}/><Text style={styles.askHelp}>Saving requires preserving the original separately.</Text></>}
  </>;
  if (draft === null) return (
    <>
      <Text style={styles.body}>{listing.seller_notes}</Text>
      <Pressable accessibilityRole="button" style={styles.utilityButton} onPress={() => setDraft(listing.seller_notes_review ?? listing.seller_notes ?? '')}>
        <Text style={styles.utilityButtonText}>{listing.seller_notes ? 'Edit notes' : 'Add notes'}</Text>
      </Pressable>
    </>
  );
  return (
    <>
      <Text style={styles.askHelp}>{SELLER_NOTES_HINT}</Text>
      <TextInput accessibilityLabel="Seller notes" multiline autoFocus editable={!saving} value={draft}
        onChangeText={setDraft} style={styles.askInput} />
      <Pressable accessibilityRole="button" disabled={saving} style={styles.utilityButton} onPress={submit}>
        <Text style={styles.utilityButtonText}>{saving ? 'Saving…' : 'Save notes'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={saving} style={styles.utilityButton} onPress={() => setDraft(null)}>
        <Text style={styles.utilityButtonText}>Cancel</Text>
      </Pressable>
    </>
  );
}
