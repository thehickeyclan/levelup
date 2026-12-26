import {safeShoeDraft} from '@/lib/shoe-copy';
import { VaultChoices } from '@/components/vault-choices';
import { vaultSettings, saleCents, type VaultMode } from '@/lib/vault';
import { photoTip } from '@/lib/market-stories';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiFetch } from '@/lib/api';
import { marketColors as colors, typography } from '@/lib/theme';
import { DISCLOSURE_TAGS, disclosureLabel } from '@/lib/disclosure-tags';

type ListingType = 'collection' | 'sell' | 'trade';
type WearState = 'bnib' | 'new_no_box' | 'used';
type AddShoeStep = 'photos' | 'details' | 'review';
type PickedPhoto = { uri: string; fileName?: string | null; mimeType?: string | null; base64?: string | null };

const MARKET_EBAY_STYLE_SELLER_FEE_RATE = 0.1325;
const MARKET_EBAY_DISCOUNT_TARGET = 0.2;
const MARKET_MAX_SELLER_FEE_RATE = MARKET_EBAY_STYLE_SELLER_FEE_RATE * (1 - MARKET_EBAY_DISCOUNT_TARGET);

function getMarketFeeRate(priceCents: number) {
  const rate =
    priceCents < 10000
      ? 0.1
      : priceCents < 20000
        ? 0.08
        : priceCents < 40000
          ? 0.07
          : 0.06;

  return Math.min(rate, MARKET_MAX_SELLER_FEE_RATE);
}

function calcMarketFees(priceCents: number) {
  const rate = getMarketFeeRate(priceCents);
  const feeCents = Math.round(priceCents * rate);
  return { feeCents, payoutCents: priceCents - feeCents, rate };
}

type ListingImageResponse = {
  image?: {
    id: string;
    public_url?: string | null;
    clean_public_url?: string | null;
    use_clean?: boolean | null;
  };
};
type UploadedListingImage = NonNullable<ListingImageResponse['image']>;
type CleanImageResponse = {
  success?: boolean;
  cleanUrl?: string;
  error?: string;
};
type PriceResponse = {
  price?: {
    suggested_mid_cents?: number;
    confidence_note?: string;
  };
};
type ConditionResponse = {
  analysis?: {
    grade?: string;
    suggested_disclosures?: string[];
  };
  suggested_description?: string;
  warning?: string;
};
type AgentResponse = {
  has_draft?: boolean;
  message?: string;
  draft?: {
    description?: string;
    colorway?: string;
  };
};
type ShoeIdResponse = {
  result?: {
    size_us_men?:number|null; confidence?:number;
    brand?: string | null;
    model?: string | null;
    colorway?: string | null;
    era?: string | null;
  };
  error?: string;
};
type ListingDraftResponse = {
  catalog?: { found?: boolean; error?: string };
  condition?: ConditionResponse & { error?: string };
  price?: PriceResponse & { error?: string };
  description?: AgentResponse & { error?: string };
  colorway_check?: { consistent: boolean; note: string } | null;
};

export default function AddShoeScreen() {
  const router = useRouter();
  const { mode, brand: brandParam, model: modelParam, colorway: colorwayParam } =
    useLocalSearchParams<{ mode?: string; brand?: string; model?: string; colorway?: string }>();
  const [step, setStep] = useState<AddShoeStep>('photos');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [listingType, setListingType] = useState<ListingType>('collection');
  // No default: value/condition AI waits until the seller says new vs used.
  const [wearState, setWearState] = useState<WearState | null>(null);
  const [acceptsOffers, setAcceptsOffers] = useState(false);
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [colorway, setColorway] = useState('');
  const [tagSize,setTagSize]=useState<number|null>(null);
  const [size, setSize] = useState('');
  const [condition, setCondition] = useState('good');
  // Who graded the pair: the AI photo read, or the seller overriding it.
  const [conditionSource, setConditionSource] = useState<'ai' | 'seller' | null>(null);
  const [openToTrade, setOpenToTrade] = useState(false);
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const [aiSellerNote, setAiSellerNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [aiRefreshing, setAiRefreshing] = useState(false);
  const [draftListingId, setDraftListingId] = useState<string | null>(null);
  const [uploadedPhotoCount, setUploadedPhotoCount] = useState(0);
  const [uploadedImages, setUploadedImages] = useState<UploadedListingImage[]>([]);
  const [cleanBackground, setCleanBackground] = useState(true);
  const [valueEstimate, setValueEstimate] = useState<number | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [identifying, setIdentifying] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [aiGuess, setAiGuess] = useState<{ brand: string; model: string; colorway: string | null } | null>(null);
  const [colorwayCheck, setColorwayCheck] = useState<{ consistent: boolean; note: string } | null>(null);
  const [disclosureTags, setDisclosureTags] = useState<string[]>([]);
  // Tags the seller explicitly removed — AI suggestions never re-add these.
  const dismissedDisclosuresRef = useRef<Set<string>>(new Set());
  const photosRef = useRef<PickedPhoto[]>([]);

  function toggleDisclosureTag(code: string) {
    setDisclosureTags((current) => {
      if (current.includes(code)) {
        dismissedDisclosuresRef.current.add(code);
        return current.filter((c) => c !== code);
      }
      dismissedDisclosuresRef.current.delete(code);
      return [...current, code];
    });
  }

  useEffect(() => {
    if (mode === 'sell' || mode === 'trade' || mode === 'offers' || mode === 'vault' || mode === 'collection') {
      const next = vaultSettings(mode === 'collection' ? 'vault' : mode, true);
      setListingType(next.listing_type);
      setAcceptsOffers(next.accepts_offers);
    }
  }, [mode]);

  // Arriving from the scanner: carry the identified shoe into the form.
  useEffect(() => {
    if (typeof brandParam === 'string' && brandParam.trim()) setBrand((b) => b || brandParam.trim());
    if (typeof modelParam === 'string' && modelParam.trim()) setModel((m) => m || modelParam.trim());
    if (typeof colorwayParam === 'string' && colorwayParam.trim()) {
      setColorway((c) => c || colorwayParam.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandParam, modelParam, colorwayParam]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  function isGenericDescription(text: string) {
    const value = text.trim().toLowerCase();
    if (!value) return true;
    if (value.length < 90) return true;
    return (
      value.includes('see photos') ||
      value === 'unworn in box' ||
      value.includes('unworn with original box') ||
      value.includes('unworn deadstock without box') ||
      value.includes('see photos for exact wear')
    );
  }

  function addPickedPhotos(assets: ImagePicker.ImagePickerAsset[]) {
    const currentCount = photosRef.current.length;
    const slotsRemaining = Math.max(0, 6 - currentCount);
    const nextAssets = assets.slice(0, slotsRemaining);
    const nextCount = Math.min(6, currentCount + nextAssets.length);
    if (draftListingId) {
      setTagSize(null);setConditionSource(null);
      setAiMessage('Photos changed. Run AI refresh again if you want updated guidance before publishing.');
    }
    setPhotos((current) => {
      const nextPhotos = [
        ...current,
        ...nextAssets.map((asset) => ({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        base64: asset.base64,
      })),
      ];
      photosRef.current = nextPhotos;
      return nextPhotos;
    });
    return nextCount;
  }

  function removePhoto(index: number) {
    setPhotos((current) => {
      const next = current.filter((_, photoIndex) => photoIndex !== index);
      photosRef.current = next;
      return next;
    });
  }

  /** Move a photo to the front — the cover is what buyers see and what gets background-cleaned. */
  function makeCover(index: number) {
    if (index === 0) return;
    if (uploadedPhotoCount > 0) {
      setAiMessage(
        'Photos are already uploaded for this draft — remove and re-add them in the order you want instead.'
      );
      return;
    }
    setPhotos((current) => {
      const next = [current[index], ...current.filter((_, photoIndex) => photoIndex !== index)];
      photosRef.current = next;
      return next;
    });
  }

  async function takePhoto(askForAnother = true) {
    if (photosRef.current.length >= 6) {
      setError('You can add up to 6 photos.');
      return;
    }
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Camera access is required to take shoe photos.');
      return;
    }
    setError(null);
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.82,
      base64: true,
    });
    if (!result.canceled) {
      const nextCount = addPickedPhotos(result.assets);
      if (askForAnother && nextCount < 6) {
        Alert.alert('Photo added', 'Take another angle?', [
          { text: 'Done', style: 'cancel' },
          { text: 'Take another', onPress: () => void takePhoto(true) },
        ]);
      }
    }
  }

  async function pickPhotos() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo access is required to add a shoe.');
      return;
    }
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, 6 - photos.length),
      quality: 0.8,
      base64: true,
    });
    if (!result.canceled) {
      addPickedPhotos(result.assets);
    }
  }

  function listingPayload(status?: 'active') {
    const numericSize = Number(size);
    const numericPrice = Number(price);
    return {
      draft: status !== 'active',
      status,
      title: `${brand.trim()} ${model.trim()}`.trim() || 'Wrestling sneakers',
      brand: brand.trim(),
      model: model.trim(),
      colorway: colorway.trim() || null,
      size: Number.isFinite(numericSize) && numericSize > 0 ? numericSize : 10,
      condition:wearState==='used'?condition:wearState?'new':condition,
      wear_state: wearState ?? 'used',
      listing_type: listingType,
      price_cents:
        listingType === 'sell' && Number.isFinite(numericPrice) && numericPrice > 0
          ? Math.round(numericPrice * 100)
          : null,
      open_to_trade: listingType === 'trade' || (listingType === 'sell' && openToTrade),
      condition_source: wearState === 'used' ? conditionSource ?? 'ai' : wearState ? 'seller' : null,
      accepts_offers: listingType !== 'trade' && acceptsOffers,
      description: description.trim() || undefined,
      disclosure_tags: disclosureTags,
    };
  }

  function displayUrlForUploadedImage(image: UploadedListingImage) {
    return image.use_clean
      ? image.clean_public_url || image.public_url || ''
      : image.public_url || image.clean_public_url || '';
  }

  /** Clean is best-effort: a remove.bg failure keeps the original photo and never blocks the flow. */
  async function cleanUploadedImage(
    listingId: string,
    image: UploadedListingImage,
    failures?: { count: number }
  ) {
    if (!cleanBackground || !image.id) return image;
    if (image.clean_public_url && image.use_clean) return image;
    try {
      const cleaned = await apiFetch<CleanImageResponse>(
        `/api/market/listings/${listingId}/images/${image.id}/clean`,
        { method: 'POST' }
      );
      if (!cleaned.success || !cleaned.cleanUrl) throw new Error(cleaned.error || 'clean failed');
      return {
        ...image,
        clean_public_url: cleaned.cleanUrl,
        use_clean: true,
      };
    } catch {
      if (failures) failures.count += 1;
      return image;
    }
  }

  async function ensureDraftWithPhotos(options: { requireIdentity?: boolean } = {}) {
    const requireIdentity = options.requireIdentity !== false;
    if (requireIdentity && (!brand.trim() || !model.trim() || !size.trim())) {
      throw new Error('Enter brand, model, and size first — then AI can refresh from the corrected details.');
    }
    if (photos.length === 0) {
      throw new Error('Add at least one photo first.');
    }

    let listingId = draftListingId;
    if (!listingId) {
      const created = await apiFetch<{ listingId: string }>('/api/market/listings', {
        method: 'POST',
        body: JSON.stringify(listingPayload()),
      });
      listingId = created.listingId;
      setDraftListingId(listingId);
    } else {
      await apiFetch(`/api/market/listings/${listingId}`, {
        method: 'PATCH',
        body: JSON.stringify(listingPayload()),
      });
    }

    const cleanFailures = { count: 0 };
    const imageRows = [...uploadedImages];
    for (let index = uploadedPhotoCount; index < photos.length; index += 1) {
      const photo = photos[index];
      if (!photo.base64) {
        throw new Error('Could not read one of the photos. Please pick it again from your camera roll.');
      }
      setUploadProgress(`Uploading photo ${index + 1} of ${photos.length}…`);
      const uploaded = await apiFetch<ListingImageResponse>(`/api/market/listings/${listingId}/images`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: photo.fileName || `shoe-${index + 1}.jpg`,
          mimeType: photo.mimeType || 'image/jpeg',
          base64: photo.base64,
        }),
      });
      if (uploaded.image) imageRows.push(uploaded.image);
    }

    // Cover photo only: it's what buyers see in the Market grid, and each
    // clean costs a remove.bg credit — one per listing keeps the budget sane.
    if (cleanBackground && imageRows.length) {
      setUploadProgress('Cleaning the cover photo background…');
      imageRows[0] = await cleanUploadedImage(listingId, imageRows[0], cleanFailures);
    }
    setUploadProgress(null);
    if (cleanFailures.count > 0) {
      setAiMessage('Cover photo could not be cleaned right now — the original photo is used instead.');
    }

    setUploadedPhotoCount(photos.length);
    setUploadedImages(imageRows);
    return { listingId, imageRows };
  }

  /** Photos → AI identification → Confirm step with fields pre-filled. Failure still advances, manual entry. */
  async function identifyAndContinue() {
    if (identifying || saving) return;
    if (photos.length === 0) {
      setError('Add at least one photo before continuing.');
      return;
    }
    setIdentifying(true);
    setError(null);
    try {
      const { listingId, imageRows } = await ensureDraftWithPhotos({ requireIdentity: false });
      const imageUrls = imageRows
        .map((image) => (image.use_clean ? image.clean_public_url : image.public_url) || image.public_url)
        .filter((u): u is string => Boolean(u))
        .slice(0, 6);

      setUploadProgress('AI is identifying the shoe from your photos…');
      const idResult = await apiFetch<ShoeIdResponse>('/api/market/shoe-id', {
        method: 'POST',
        body: JSON.stringify({
          listingId,
          images: imageUrls,
          brandHint: brand.trim() || undefined,
          modelHint: model.trim() || undefined,
        }),
      });
      const guessBrand = idResult.result?.brand?.trim() || '';
      const guessModel = idResult.result?.model?.trim() || '';
      const guessColorway = idResult.result?.colorway?.trim() || '';
      const tag=idResult.result?.size_us_men;
      setTagSize(tag && tag>=4 && tag<=16 && Number.isInteger(tag*2)?tag:null);
      if ((idResult.result?.confidence??0)>=0.55 && (guessBrand || guessModel)) {
        if (guessBrand && !brand.trim()) setBrand(guessBrand);
        if (guessModel && !model.trim()) setModel(guessModel);
        if (guessColorway && !colorway.trim()) setColorway(guessColorway);
        setAiGuess({ brand: guessBrand, model: guessModel, colorway: guessColorway || null });
      } else {
        setAiGuess(null);
        setAiMessage('AI could not identify this pair from the photos — enter the details yourself.');
      }
    } catch (e) {
      setAiGuess(null);
      setAiMessage(
        e instanceof Error && e.message.includes('photo')
          ? e.message
          : 'AI identification is unavailable right now — enter the details yourself.'
      );
    } finally {
      setUploadProgress(null);
      setIdentifying(false);
      setStep('details');
    }
  }

  /** One call drafts the whole listing: catalog, condition, value, description. */
  async function runListingDraft(wearOverride?: WearState) {
    const wear = wearOverride ?? wearState;
    if (!wear) {
      setError('Choose New in box, New, or Used first — AI values the pair from that.');
      return false;
    }
    if (aiRefreshing || saving) return false;
    setAiRefreshing(true);
    setError(null);
    setAiMessage(null);
    try {
      const { listingId } = await ensureDraftWithPhotos();
      setUploadProgress('AI is drafting your listing — condition, value, and description…');
      const draft = await apiFetch<ListingDraftResponse>('/api/market/ai/listing-draft', {
        method: 'POST',
        body: JSON.stringify({
          listingId,
          wear_state: wear,
          brand: brand.trim(),
          model: model.trim(),
          colorway: colorway.trim() || undefined,
          size: Number(size),
          condition,
          listing_type: listingType,
          description: description.trim() || undefined,
          seller_note: aiSellerNote.trim() || undefined,
          disclosure_tags: disclosureTags,
        }),
      });

      const descriptionBeforeAi = description.trim();
      const grade = draft.condition?.analysis?.grade;
      if (wear === 'used' && grade && ['good','like_new','fair'].includes(grade) && conditionSource!=='seller') {
        setCondition(grade);
        setConditionSource('ai');
      }
      if (!descriptionTouched && !descriptionBeforeAi && !draft.description?.draft?.description && draft.condition?.suggested_description) {
        setDescription(safeShoeDraft(draft.condition.suggested_description));
      }

      let priceNote = ' Value estimate unavailable right now.';
      const mid = draft.price?.price?.suggested_mid_cents;
      if (typeof mid === 'number' && mid > 0) {
        const dollars = Math.round(mid / 100);
        setValueEstimate(mid);
        if (!price.trim()) setPrice(String(dollars));
        priceNote = ` Guild value estimate: ~$${dollars}.`;
      }

      if (draft.description?.draft?.colorway && !colorway.trim()) {
        setColorway(draft.description.draft.colorway);
      }
      if (
        draft.description?.draft?.description &&
        !descriptionTouched && safeShoeDraft(draft.description.draft.description)
      ) {
        setDescription(safeShoeDraft(draft.description.draft.description));
        setDescriptionTouched(false);
      }

      // AI-suggested disclosures pre-light pills; ones the seller removed stay off.
      const suggested = (draft.condition?.analysis?.suggested_disclosures ?? []).filter(
        (code) =>
          DISCLOSURE_TAGS.some((t) => t.code === code) &&
          !dismissedDisclosuresRef.current.has(code)
      );
      let disclosureNote = '';
      if (suggested.length) {
        const added = suggested.filter((code) => !disclosureTags.includes(code));
        if (added.length) {
          setDisclosureTags((current) => [
            ...current,
            ...added.filter((code) => !current.includes(code)),
          ]);
          disclosureNote = ` Photos suggest: ${added.map(disclosureLabel).join(', ')} — tag added, remove it if that's wrong.`;
        }
      }

      setColorwayCheck(draft.colorway_check ?? null);
      setAiMessage(
        `${draft.catalog?.found ? 'Catalog matched.' : 'No exact catalog match yet.'} Check your details before posting.${listingType==='sell'?priceNote:''}${disclosureNote}${
          draft.condition?.warning || draft.condition?.error ? ' Review condition before publishing.' : ''
        }`
      );
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI draft failed — you can still publish manually.');
      return false;
    } finally {
      setUploadProgress(null);
      setAiRefreshing(false);
    }
  }

  async function publish() {
    if (saving) return;
    if(!wearState){setError('Choose new or used.');return}
    if(wearState==='used'&&!conditionSource){setError('Choose a condition before posting.');return}
    if (!brand.trim() || !model.trim() || !size.trim()) {
      setError('Enter the brand, model, and size.');
      return;
    }
    if (photos.length === 0) {
      setError('Add at least one photo.');
      return;
    }
    const numericSize = Number(size);
    if (!Number.isFinite(numericSize) || numericSize <= 0 || numericSize>20 || !Number.isInteger(numericSize*2)) {
      setError('Enter a valid shoe size.');
      return;
    }
    if (listingType === 'sell' && !saleCents(price)) {
      setError('Enter a sale price.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const { listingId } = await ensureDraftWithPhotos();

      await apiFetch(`/api/market/listings/${listingId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...listingPayload('active'), status: 'active' }),
      });
      Alert.alert('Pair published', 'Your pair is public. Tap Share to make a story.', [
        {text:'Share to Stories',onPress:()=>router.replace(`/listing/${listingId}?published=1`)},
        { text: 'My Vault', onPress: () => router.replace('/my-market') },
        { text: 'View listing', onPress: () => router.replace(`/listing/${listingId}`) },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add shoe');
    } finally {
      setSaving(false);
    }
  }

  function continueStep() {
    setError(null);
    if (step === 'photos') {
      void identifyAndContinue();
      return;
    }
    if (step === 'details') {
      if (!brand.trim() || !model.trim() || !size.trim()) {
        setError('Enter brand, model, and size.');
        return;
      }
      if (!wearState) {
        setError('Choose New in box, New, or Used first.');
        return;
      }
      // One AI call drafts everything; the review step opens filled in either way.
      void (async () => {
        await runListingDraft();
        setStep('review');
      })();
    }
  }

  function chooseWearState(value: WearState) {
    if (wearState!==value) {
      setConditionSource(null);
      setCondition(value==='used'?'good':'new');
      if(!descriptionTouched)setDescription('');
    }
    setWearState(value);
    setError(null);
  }

  const steps: Array<{ key: AddShoeStep; label: string }> = [
    { key: 'photos', label: 'Photos' },
    { key: 'details', label: 'Details' },
    { key: 'review', label: 'Publish' },
  ];
  const stepIndex = steps.findIndex((item) => item.key === step);
  const highestStepIndex = stepIndex;
  const stepCopy =
    step === 'photos'
      ? 'Start with clear photos. Camera works best.'
      : step === 'details'
        ? 'Check the model, size and condition.'
        : 'Choose Sell, Trade, Accept offers or Vault.';
  const nextLabel =
    step === 'photos'
      ? 'Identify shoe'
      : step === 'details'
        ? 'Draft my listing'
        : '';
  const priceCents = Math.round(Number(price || 0) * 100);
  const sellerFeePreview =
    listingType === 'sell' && Number.isFinite(priceCents) && priceCents > 0
      ? calcMarketFees(priceCents)
      : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.kicker}>MY VAULT</Text>
      <Text style={styles.heading}>
        {step === 'photos' ? 'Add photos' : step === 'details' ? 'Confirm shoe' : 'Review & publish'}
      </Text>
      <Text style={styles.sub}>{stepCopy}</Text>

      <View style={styles.stepNav}>
        {steps.map((item, index) => (
          <Pressable
            key={item.key}
            disabled={index > highestStepIndex}
            onPress={() => setStep(item.key)}
            style={[
              styles.stepPill,
              item.key === step && styles.stepPillActive,
              index > highestStepIndex && styles.stepPillDisabled,
            ]}
          >
            <Text style={[styles.stepPillText, item.key === step && styles.stepPillTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((stepIndex + 1) / steps.length) * 100}%` }]} />
      </View>

      {step === 'photos' ? (
        <>
          <Text style={styles.photoTip}>Your public photos can appear in shoe stories. {photoTip}</Text>
          <Text style={styles.label}>PHOTOS · {photos.length}/6</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
            <Pressable style={styles.addPhoto} onPress={() => void takePhoto()}>
              <Text style={styles.addPhotoPlus}>📷</Text>
              <Text style={styles.addPhotoText}>Camera</Text>
            </Pressable>
            <Pressable style={styles.addPhotoSecondary} onPress={() => void pickPhotos()}>
              <Text style={styles.addPhotoPlus}>＋</Text>
              <Text style={styles.addPhotoText}>Library</Text>
            </Pressable>
            {photos.map((photo, index) => (
              <Pressable key={`${photo.uri}-${index}`} onPress={() => makeCover(index)}>
                <Image source={{ uri: photo.uri }} style={styles.photo} />
                {index === 0 ? (
                  <View style={styles.coverBadge}>
                    <Text style={styles.coverBadgeText}>COVER</Text>
                  </View>
                ) : null}
                <Pressable style={styles.remove} hitSlop={8} onPress={() => removePhoto(index)}>
                  <Text style={styles.removeText}>×</Text>
                </Pressable>
              </Pressable>
            ))}
          </ScrollView>
          {photos.length > 1 ? (
            <Text style={styles.photoHint}>Tap a photo to make it the cover · × removes it</Text>
          ) : null}
          <Pressable style={styles.cleanToggleRow} onPress={() => setCleanBackground((value) => !value)}>
            <View style={[styles.toggleDot, cleanBackground && styles.toggleDotOn]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Clean cover photo</Text>
              <Text style={styles.toggleMeta}>
                Your first photo gets a clean white background — it's the one buyers see in Market. If
                cleaning fails, the original is used.
              </Text>
            </View>
          </Pressable>
        </>
      ) : null}

      {step === 'details' ? (
        <>
          {aiGuess ? (
            <View style={styles.aiBox}>
              <Text style={styles.aiTitle}>
                AI identified: {[aiGuess.brand, aiGuess.model].filter(Boolean).join(' ')}
                {aiGuess.colorway ? ` · ${aiGuess.colorway}` : ''}
              </Text>
              <Text style={styles.aiCopy}>Fix anything that looks wrong — your corrections win.</Text>
            </View>
          ) : null}
          <Field label="BRAND" value={brand} onChangeText={setBrand} placeholder="Adidas, Nike, Rudis…" />
          <Field label="MODEL" value={model} onChangeText={setModel} placeholder="Combat Speed 4" />
          <Field label="COLORWAY (OPTIONAL)" value={colorway} onChangeText={setColorway} placeholder="Black / gold, white / royal…" />
          {tagSize && <Pressable style={{paddingVertical:12}} onPress={()=>setSize(String(tagSize))}><Text style={{color:'#dfbb78'}}>Use size from tag · US {tagSize}M</Text></Pressable>}
          <Field label="SIZE"  value={size} onChangeText={setSize} placeholder="10.5" keyboardType="decimal-pad" />

          <Text style={styles.label}>CONDITION</Text>
          <View style={styles.choices}>
            {([
              ['bnib', 'New in box'],
              ['new_no_box', 'New'],
              ['used', 'Used'],
            ] as [WearState, string][]).map(([value, label]) => (
              <Pressable key={value} style={[styles.choice, wearState === value && styles.choiceSelected]} onPress={() => chooseWearState(value)}>
                <Text style={[styles.choiceText, wearState === value && styles.choiceTextSelected]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {wearState === 'used' ? (
            <Text style={styles.toggleMeta}>
              Check the photo grade before posting. Buyers can see the grade and summary.
            </Text>
          ) : null}
          <TextInput
            value={aiSellerNote}
            onChangeText={setAiSellerNote}
            placeholder="Optional note for AI — e.g. brand new, box not pictured"
            placeholderTextColor={colors.textSecondary}
            multiline
            style={[styles.input, styles.aiNoteInput]}
          />

          <Text style={styles.label}>ANYTHING A BUYER SHOULD KNOW?</Text>
          <View style={styles.disclosureRow}>
            {DISCLOSURE_TAGS.map((tag) => {
              const selected = disclosureTags.includes(tag.code);
              return (
                <Pressable
                  key={tag.code}
                  style={[styles.disclosurePill, selected && styles.choiceSelected]}
                  onPress={() => toggleDisclosureTag(tag.code)}
                >
                  <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
                    {tag.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {disclosureTags.length ? (
            disclosureTags.map((code) => {
              const tag = DISCLOSURE_TAGS.find((t) => t.code === code);
              return tag ? (
                <Text key={code} style={styles.disclosureHint}>
                  {tag.label} — {tag.seller}
                </Text>
              ) : null;
            })
          ) : (
            <Text style={styles.toggleMeta}>
              Skip this for a clean, unmodified pair. Tags show as badges buyers can't miss — leaving
              one off that applies means a refund and a strike.
            </Text>
          )}
        </>
      ) : null}

      {step === 'review' ? (
        <>
          <View style={styles.aiBox}>
            <Text style={styles.aiTitle}>
              {[brand.trim(), model.trim()].filter(Boolean).join(' ') || 'Your shoe'}
              {colorway.trim() ? ` · ${colorway.trim()}` : ''}
            </Text>
            <Text style={styles.aiCopy}>
              Size {size || '—'} · {wearState === 'bnib' ? 'New in box' : wearState === 'new_no_box' ? 'New' : 'Used'} · {photos.length} photo{photos.length === 1 ? '' : 's'}
            </Text>
            {disclosureTags.length ? (
              <View style={styles.disclosureBadgeRow}>
                {disclosureTags.map((code) => (
                  <View key={code} style={styles.disclosureBadge}>
                    <Text style={styles.disclosureBadgeText}>{disclosureLabel(code).toUpperCase()}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
            {(uploadedImages.length
              ? uploadedImages.map((image) => displayUrlForUploadedImage(image)).filter(Boolean)
              : photos.map((photo) => photo.uri)
            ).map((uri, index) => (
              <Image key={`review-${index}-${uri}`} source={{ uri }} style={styles.reviewPhoto} />
            ))}
          </ScrollView>
          {colorwayCheck && !colorwayCheck.consistent ? (
            <View style={[styles.aiBox, styles.warnBox]}>
              <Text style={styles.aiTitle}>Colorway check</Text>
              <Text style={styles.aiCopy}>{colorwayCheck.note}</Text>
            </View>
          ) : null}
          {valueEstimate != null ? (
            <View style={styles.aiBox}>
              <Text style={styles.aiTitle}>Guild value estimate: ~${Math.round(valueEstimate / 100)}</Text>
              <Text style={styles.aiCopy}>
                Based on this model, condition, and real sale history. You set the final price if you sell.
              </Text>
            </View>
          ) : null}
          {wearState === 'used' ? (
            <>
              <Text style={styles.label}>CONDITION</Text>
              <View style={styles.choices}>
                {([['like_new', 'Like new'], ['good', 'Good'], ['fair', 'Fair']] as [string, string][]).map(([value, label]) => (
                  <Pressable
                    key={value}
                    style={[styles.choice, conditionSource && condition === value && styles.choiceSelected]}
                    onPress={() => {
                      setCondition(value);
                      setConditionSource('seller');
                    }}
                  >
                    <Text style={[styles.choiceText, conditionSource && condition === value && styles.choiceTextSelected]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.toggleMeta}>
                {conditionSource === 'ai'
                  ? 'AI graded this pair from your photos — tap a different grade to override it. Buyers see who set the condition.'
                  : conditionSource === 'seller'
                    ? 'Condition set by you — buyers will see it marked Seller-set.'
                    : 'Pick the honest condition — buyers see who set it.'}
              </Text>
            </>
          ) : null}
          <Text style={styles.label}>WHAT DO YOU WANT TO DO?</Text>
          <VaultChoices mode={listingType === 'collection' ? (acceptsOffers ? 'offers' : 'vault') : listingType}
            choose={(target: VaultMode) => {
              const settings=vaultSettings(target, listingType==='sell' && acceptsOffers, openToTrade);
              setListingType(settings.listing_type);
              setAcceptsOffers(settings.accepts_offers);
              setOpenToTrade(settings.open_to_trade);
            }}/>
          <Text style={styles.label}>Published pairs are public. Vault turns off all offers.</Text>
          {listingType === 'sell' ? (
            <>
              <Field label="PRICE" value={price} onChangeText={setPrice} placeholder="75" keyboardType="decimal-pad" prefix="$" />
              <SellerFeePreview preview={sellerFeePreview} priceCents={priceCents} />
              <Pressable style={styles.toggleRow} onPress={() => setAcceptsOffers((value) => !value)}>
                <View style={[styles.toggleDot, acceptsOffers && styles.toggleDotOn]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleTitle}>Accept offers</Text>
                  <Text style={styles.toggleMeta}>Let members make a lower bid or start a conversation.</Text>
                </View>
              </Pressable>
              <Pressable style={styles.toggleRow} onPress={() => setOpenToTrade((value) => !value)}>
                <View style={[styles.toggleDot, openToTrade && styles.toggleDotOn]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleTitle}>Also open to trade</Text>
                  <Text style={styles.toggleMeta}>Show this pair to members browsing trades too.</Text>
                </View>
              </Pressable>
            </>
          ) : null}
          <Text style={styles.label}>DESCRIPTION</Text>
          <TextInput
            value={description}
            onChangeText={(value) => {
              setDescriptionTouched(true);
              setDescription(value);
            }}
            placeholder="Fit, wear, history, or anything a buyer should know"
            placeholderTextColor={colors.textSecondary}
            multiline
            style={[styles.input, styles.textarea]}
          />
          <Pressable
            style={[styles.aiButton, (aiRefreshing || saving) && styles.disabled]}
            onPress={() => void runListingDraft()}
            disabled={aiRefreshing || saving}
          >
            {aiRefreshing ? (
              <ActivityIndicator color={colors.black} />
            ) : (
              <Text style={styles.aiButtonText}>Redraft with AI from current details</Text>
            )}
          </Pressable>
          {aiMessage ? <Text style={styles.aiMessage}>{aiMessage}</Text> : null}
        </>
      ) : null}
      {uploadProgress ? <Text style={styles.aiMessage}>{uploadProgress}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {step === 'review' ? (
        <Pressable style={[styles.publish, saving && styles.disabled]} onPress={() => void publish()} disabled={saving}>
          {saving ? <ActivityIndicator color={colors.black} /> : <Text style={styles.publishText}>Publish pair</Text>}
        </Pressable>
      ) : (
        <Pressable
          style={[styles.publish, (identifying || aiRefreshing || (step === 'photos' && photos.length === 0)) && styles.disabled]}
          onPress={continueStep}
          disabled={identifying || aiRefreshing || (step === 'photos' && photos.length === 0)}
        >
          {identifying || aiRefreshing ? (
            <ActivityIndicator color={colors.black} />
          ) : (
            <Text style={styles.publishText}>{nextLabel}</Text>
          )}
        </Pressable>
      )}
    </ScrollView>
  );
}

function SellerFeePreview({
  preview,
  priceCents,
}: {
  preview: ReturnType<typeof calcMarketFees> | null;
  priceCents: number;
}) {
  if (!preview) return null;

  const ebayBenchmarkFeeCents = Math.round(priceCents * MARKET_EBAY_STYLE_SELLER_FEE_RATE);
  const sellerKeepsMoreCents = Math.max(0, ebayBenchmarkFeeCents - preview.feeCents);

  return (
    <View style={styles.feeBox}>
      <View style={styles.feeRow}>
        <Text style={styles.feeTitle}>Seller receives</Text>
        <Text style={styles.feeAmount}>${(preview.payoutCents / 100).toFixed(2)}</Text>
      </View>
      <Text style={styles.feeCopy}>
        Guild fee {(preview.rate * 100).toFixed(0)}% · at least {Math.round(MARKET_EBAY_DISCOUNT_TARGET * 100)}%
        cheaper than an eBay-style {(MARKET_EBAY_STYLE_SELLER_FEE_RATE * 100).toFixed(1)}% marketplace fee. You
        keep about ${(sellerKeepsMoreCents / 100).toFixed(2)} more vs. that benchmark.
      </Text>
    </View>
  );
}

function Field({
  label,
  prefix,
  ...props
}: {
  label: string;
  prefix?: string;
} & ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.field}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput {...props} placeholderTextColor={colors.textSecondary} style={styles.fieldInput} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  photoTip: { color: colors.text, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 48 },
  kicker: { ...typography.brand, color: colors.accent, fontSize: 12, marginBottom: 8 },
  heading: { ...typography.display, color: colors.text, fontSize: 29 },
  sub: { ...typography.body, color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 7 },
  stepNav: { flexDirection: 'row', gap: 6, marginTop: 16 },
  stepPill: {
    flex: 1,
    minHeight: 34,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  stepPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  stepPillDisabled: { opacity: 0.45 },
  stepPillText: { ...typography.bodySemi, color: colors.textMuted, fontSize: 12 },
  stepPillTextActive: { color: colors.black },
  progressTrack: {
    height: 4,
    borderRadius: 999,
    backgroundColor: colors.border,
    marginTop: 10,
    marginBottom: 4,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.accent, borderRadius: 999 },
  label: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 12, letterSpacing: 1, marginTop: 18, marginBottom: 8 },
  choices: { flexDirection: 'row', gap: 7 },
  disclosureRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  disclosurePill: { minHeight: 38, borderWidth: 1, borderColor: colors.border, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 13 },
  disclosureHint: { ...typography.body, color: colors.textMuted, fontSize: 12, marginTop: 6, lineHeight: 17 },
  disclosureBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  disclosureBadge: { borderWidth: 1, borderColor: colors.accent, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: 'rgba(184,157,96,0.14)' },
  disclosureBadgeText: { ...typography.bodySemi, color: colors.accentHover, fontSize: 12, letterSpacing: 0.8 },
  choice: { flex: 1, minHeight: 45, borderWidth: 1, borderColor: colors.border, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  choiceSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  choiceText: { ...typography.bodySemi, color: colors.textMuted, fontSize: 12 },
  choiceTextSelected: { color: colors.black },
  modeHelp: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 10 },
  photoRow: { gap: 9 },
  addPhoto: { width: 98, height: 98, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  addPhotoSecondary: { width: 98, height: 98, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  addPhotoPlus: { ...typography.body, color: colors.accent, fontSize: 27 },
  addPhotoText: { ...typography.bodySemi, color: colors.accent, fontSize: 12 },
  photo: { width: 98, height: 98, borderRadius: 10, backgroundColor: colors.surface, resizeMode: 'cover' },
  reviewPhoto: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.surface, resizeMode: 'cover' },
  remove: { position: 'absolute', right: 5, top: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' },
  coverBadge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    backgroundColor: colors.accent,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  coverBadgeText: { ...typography.bodyBold, color: colors.black, fontSize: 12, letterSpacing: 0.8 },
  photoHint: { ...typography.body, color: colors.textMuted, fontSize: 12, marginTop: 8 },
  removeText: { color: colors.white, fontSize: 17, lineHeight: 19 },
  field: { minHeight: 49, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, paddingHorizontal: 12 },
  prefix: { ...typography.bodySemi, color: colors.accent, fontSize: 16 },
  fieldInput: { ...typography.body, flex: 1, color: colors.text, fontSize: 14, paddingHorizontal: 6 },
  input: { ...typography.body, minHeight: 49, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 12 },
  textarea: { height: 94, paddingTop: 12, textAlignVertical: 'top' },
  feeBox: {
    borderWidth: 1,
    borderColor: colors.accentLight,
    backgroundColor: colors.surfaceRaised,
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  feeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  feeTitle: { ...typography.bodySemi, color: colors.text, fontSize: 13 },
  feeAmount: { ...typography.bodyBold, color: colors.text, fontSize: 16 },
  feeCopy: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 16, marginTop: 5 },
  aiNoteInput: { minHeight: 74, paddingTop: 10, textAlignVertical: 'top', marginTop: 10, marginBottom: 10 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginTop: 12 },
  cleanToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginTop: 12 },
  toggleDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border },
  toggleDotOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  toggleTitle: { ...typography.bodyBold, color: colors.text, fontSize: 13 },
  toggleMeta: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 16, marginTop: 3 },
  aiBox: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 12, padding: 13, marginTop: 16 },
  warnBox: { borderColor: colors.accent },
  aiTitle: { ...typography.bodyBold, color: colors.text, fontSize: 14 },
  aiCopy: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  aiButton: { minHeight: 45, backgroundColor: colors.accent, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  aiButtonText: { ...typography.bodyBold, color: colors.black, fontSize: 13 },
  aiMessage: { ...typography.body, color: colors.accent, fontSize: 12, lineHeight: 17, marginTop: 10 },
  error: { ...typography.body, color: colors.danger, fontSize: 12, marginTop: 14 },
  publish: { minHeight: 54, backgroundColor: colors.accent, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 22 },
  publishText: { ...typography.bodyBold, color: colors.black, fontSize: 14 },
  disabled: { opacity: 0.5 },
});
