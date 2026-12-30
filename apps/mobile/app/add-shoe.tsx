import { applicableCover, SELLER_NOTES_HINT, SELLER_NOTES_EXAMPLE, type CoverRecommendation } from '@/lib/listing-presentation';
import { earnings } from '@/lib/market-guide';
import {
  listingSummary,
  samePhotoOrder,
  shoeSize,
  shoeSteps,
  shoeNext,
} from '@/lib/shoe-wizard';
import { dollars } from '@/lib/market-stories';
import { calcMarketFees } from '@/lib/market-fees';
import { VaultChoices } from '@/components/vault-choices';
import { vaultSettings, saleCents, postageCents, type VaultMode } from '@/lib/vault';
import { photoTip } from '@/lib/market-stories';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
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
const steps = ['photos', 'details', 'condition', 'options', 'review'] as const;
type AddShoeStep = (typeof steps)[number];
type PickedPhoto = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  base64?: string | null;
};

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
  warning?: string;
};
type ShoeIdResponse = {
  coverRecommendation?: CoverRecommendation | null;
  result?: {
    size_us_men?: number | null;
    confidence?: number;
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
  colorway_check?: { consistent: boolean; note: string } | null;
};

export default function AddShoeScreen() {
  const router = useRouter();
  const {
    mode,
    returnOffer,
    brand: brandParam,
    model: modelParam,
    colorway: colorwayParam,
  } = useLocalSearchParams<{
    mode?: string;
    returnOffer?: string;
    brand?: string;
    model?: string;
    colorway?: string;
  }>();
  const [step, setStep] = useState<AddShoeStep>('photos');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [listingType, setListingType] = useState<ListingType>('collection');
  // No default: value/condition AI waits until the seller says new vs used.
  const [wearState, setWearState] = useState<WearState | null>(null);
  const [acceptsOffers, setAcceptsOffers] = useState(false);
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [colorway, setColorway] = useState('');
  const [tagSize, setTagSize] = useState<number | null>(null);
  const [size, setSize] = useState('');
  const [condition, setCondition] = useState('good');
  // Who graded the pair: the AI photo read, or the seller overriding it.
  const [conditionSource, setConditionSource] = useState<'seller' | null>(null);
  const [openToTrade, setOpenToTrade] = useState(false);
  const [shipping, setShipping] = useState('');
  const shippingCents = postageCents(shipping);
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [aiSellerNote, setAiSellerNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [aiRefreshing, setAiRefreshing] = useState(false);
  const [draftListingId, setDraftListingId] = useState<string | null>(null);
  const [showTags, setShowTags] = useState(false);
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [suggestedGrade, setSuggestedGrade] = useState('');
  const [changingPhotos, setChangingPhotos] = useState(false);
  const [posted, setPosted] = useState(false);
  const submitted = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const lastPhotos = useRef('');
  const explicitCover = useRef(false);
  const lastDetails = useRef('');

  const [uploadedImages, setUploadedImages] = useState<UploadedListingImage[]>([]);
  const [cleanBackground, setCleanBackground] = useState(true);
  const [valueEstimate, setValueEstimate] = useState<number | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [identifying, setIdentifying] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [aiGuess, setAiGuess] = useState<{ brand: string; model: string; colorway: string | null } | null>(
    null,
  );
  const [colorwayCheck, setColorwayCheck] = useState<{ consistent: boolean; note: string } | null>(null);
  const [disclosureTags, setDisclosureTags] = useState<string[]>([]);
  // Tags the seller explicitly removed — AI suggestions never re-add these.
  const dismissedDisclosuresRef = useRef<Set<string>>(new Set());
  const busy = changingPhotos || saving || aiRefreshing || identifying || posted;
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
    if (
      mode === 'sell' ||
      mode === 'trade' ||
      mode === 'offers' ||
      mode === 'vault' ||
      mode === 'collection'
    ) {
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

  function resetAnalysis() {
    setTagSize(null);
    setAiGuess(null);
    setAiMessage(null);
    setValueEstimate(null);
    setColorwayCheck(null);
    setSuggestedGrade('');
    setSuggestedTags([]);
    setConditionSource(null);
    if (brand === aiGuess?.brand) setBrand('');
    if (model === aiGuess?.model) setModel('');
    if (colorway === aiGuess?.colorway) setColorway('');
    lastPhotos.current = '';
    lastDetails.current = '';
  }

  function addPickedPhotos(assets: ImagePicker.ImagePickerAsset[]) {
    const currentCount = photosRef.current.length;
    const slotsRemaining = Math.max(0, 6 - currentCount);
    const nextAssets = assets.slice(0, slotsRemaining);
    const nextCount = Math.min(6, currentCount + nextAssets.length);
    if (nextAssets.length) resetAnalysis();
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

  async function removePhoto(index: number) {
    if (busy) return;
    setChangingPhotos(true);
    try {
      if (draftListingId && uploadedImages[index]) {
        await apiFetch('/api/market/listings/' + draftListingId + '/images/' + uploadedImages[index].id, {
          method: 'DELETE',
        });
        setUploadedImages((rows) => rows.filter((_, i) => i !== index));
      }
      setPhotos((rows) => rows.filter((_, i) => i !== index));
      resetAnalysis();
      setError(null);
    } catch {
      setError('Could not remove the photo. Try again.');
    } finally {
      setChangingPhotos(false);
    }
  }
  async function makeCover(index: number) {
    if (busy) return;
    explicitCover.current = true;
    if (index === 0) return;
    setChangingPhotos(true);
    try {
      if (uploadedImages.length) {
        const { listingId, imageRows } = await ensureDraftWithPhotos({ requireIdentity: false });
        await apiFetch('/api/market/listings/' + listingId + '/images/' + imageRows[index].id + '/primary', {
          method: 'POST',
        });
        setUploadedImages([imageRows[index], ...imageRows.filter((_, i) => i !== index)]);
      }
      setPhotos((rows) => [rows[index], ...rows.filter((_, i) => i !== index)]);
      setError(null);
    } catch {
      setError('Could not change the cover. Try again.');
    } finally {
      setChangingPhotos(false);
      setUploadProgress(null);
    }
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

  const publicCopy = description;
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
      condition: wearState === 'used' ? condition : wearState ? 'new' : condition,
      wear_state: wearState ?? 'used',
      listing_type: listingType,
      ...(listingType === 'sell'
        ? { shipping_cents: shippingCents ?? 0 }
        : listingType === 'collection'
          ? { shipping_cents: 0 }
          : {}),
      price_cents:
        listingType === 'sell' && Number.isFinite(numericPrice) && numericPrice > 0
          ? Math.round(numericPrice * 100)
          : null,
      open_to_trade: listingType === 'trade' || (listingType === 'sell' && openToTrade),
      condition_source: wearState === 'used' ? (conditionSource ?? 'ai') : wearState ? 'seller' : null,
      accepts_offers: listingType !== 'trade' && acceptsOffers,
      seller_notes: publicCopy,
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
    failures?: { count: number },
  ) {
    if (!cleanBackground || !image.id) return image;
    if (image.clean_public_url && image.use_clean) return image;
    try {
      const cleaned = await apiFetch<CleanImageResponse>(
        `/api/market/listings/${listingId}/images/${image.id}/clean`,
        { method: 'POST' },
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
    for (let index = imageRows.length; index < photos.length; index += 1) {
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
      if (!uploaded.image?.id) throw Error('Check your photos and try again.');
      imageRows.push(uploaded.image);
      // Retry from the first missing photo if a later upload fails.
      setUploadedImages([...imageRows]);
    }

    // Cover photo only: it's what buyers see in the Market grid, and each
    // clean costs a remove.bg credit — one per listing keeps the budget sane.
    if (cleanBackground && imageRows.length && !imageRows[0].clean_public_url && requireIdentity) {
      setUploadProgress('Cleaning the cover photo background…');
      imageRows[0] = await cleanUploadedImage(listingId, imageRows[0], cleanFailures);
    }
    setUploadProgress(null);
    if (cleanFailures.count > 0) {
      setAiMessage('Cover photo could not be cleaned right now — the original photo is used instead.');
    }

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
    let uploaded = false;
    setIdentifying(true);
    setError(null);
    try {
      const { listingId, imageRows } = await ensureDraftWithPhotos({ requireIdentity: false });
      uploaded = true;
      const fingerprint = imageRows.map((row) => row.id).join(',');
      if (lastPhotos.current === fingerprint) return;
      lastPhotos.current = fingerprint;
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
      const coverId = applicableCover(idResult.coverRecommendation, imageRows.map(row => row.id), explicitCover.current);
      if (coverId) {
        const index = imageRows.findIndex(row => row.id === coverId);
        const result = await apiFetch<{images: {id:string}[]}>(`/api/market/listings/${listingId}/images/${coverId}/primary`, {method:'POST'});
        if (result.images?.[0]?.id === coverId) {
          setUploadedImages([imageRows[index], ...imageRows.filter((_,i) => i !== index)]);
          setPhotos(rows => [rows[index], ...rows.filter((_,i) => i !== index)]);
          lastPhotos.current = result.images.map(row => row.id).join(',');
        }
      }
      const guessBrand = idResult.result?.brand?.trim() || '';
      const guessModel = idResult.result?.model?.trim() || '';
      const guessColorway = idResult.result?.colorway?.trim() || '';
      const tag = idResult.result?.size_us_men;
      setTagSize(tag && tag >= 4 && tag <= 16 && Number.isInteger(tag * 2) ? tag : null);
      if ((idResult.result?.confidence ?? 0) >= 0.55 && (guessBrand || guessModel)) {
        if (guessBrand && !brand.trim()) setBrand(guessBrand);
        if (guessModel && !model.trim()) setModel(guessModel);
        if (guessColorway && !colorway.trim()) setColorway(guessColorway);
        setAiGuess({ brand: guessBrand, model: guessModel, colorway: guessColorway || null });
      } else {
        setAiGuess(null);
        setAiMessage('AI could not identify this pair from the photos — enter the details yourself.');
      }
    } catch (e) {
      if (!uploaded) setError(e instanceof Error ? e.message : 'Could not save photos. Try again.');
      else {
        setAiGuess(null);
        setAiMessage('No clear match. Enter the details below.');
      }
    } finally {
      setUploadProgress(null);
      setIdentifying(false);
      if (uploaded) setStep('details');
    }
  }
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
      setUploadProgress('Checking the photos…');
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
          // Seller notes stay separate from AI writing requests.
          seller_note: wearState === 'used' ? aiSellerNote.trim() || undefined : undefined,
          disclosure_tags: disclosureTags,
        }),
      });

      const grade = draft.condition?.analysis?.grade;
      setSuggestedGrade(
        wear === 'used' && grade && ['good', 'like_new', 'fair'].includes(grade) ? grade : '',
      );
      const mid = draft.price?.price?.suggested_mid_cents;
      setValueEstimate(typeof mid === 'number' && mid > 0 ? mid : null);
      const suggestions = (draft.condition?.analysis?.suggested_disclosures || []).filter(
        (code) => DISCLOSURE_TAGS.some((t) => t.code === code) && !dismissedDisclosuresRef.current.has(code),
      );
      setSuggestedTags(suggestions);
      if (suggestions.length) setShowTags(true);
      setColorwayCheck(draft.colorway_check ?? null);
      return true;
    } catch (e) {
      setAiMessage('Suggestions unavailable. Check the details yourself.');
      return false;
    } finally {
      setUploadProgress(null);
      setAiRefreshing(false);
    }
  }

  async function publish() {
    if (busy || submitted.current || step !== 'review') return;
    if (!wearState) {
      setError('Choose new or used.');
      return;
    }
    if (wearState === 'used' && !conditionSource) {
      setError('Choose a condition before posting.');
      return;
    }
    if (!brand.trim() || !model.trim() || !size.trim()) {
      setError('Enter the brand, model, and size.');
      return;
    }
    if (photos.length === 0) {
      setError('Add at least one photo.');
      return;
    }
    if (photos.length < 3 && (listingType !== 'collection' || acceptsOffers)) {
      setStep('photos');
      setError('Show both shoes, both soles and the size tag. Add at least three photos.');
      return;
    }
    const numericSize = Number(size);
    if (
      !Number.isFinite(numericSize) ||
      numericSize <= 0 ||
      numericSize > 20 ||
      !Number.isInteger(numericSize * 2)
    ) {
      setError('Enter a valid shoe size.');
      return;
    }
    if (listingType === 'sell' && shippingCents == null) {
      setError('Enter shipping in dollars or 0 for free shipping.');
      return;
    }
    if (listingType === 'sell' && !saleCents(price)) {
      setError('Enter a price of at least $1.');
      return;
    }

    submitted.current = true;
    setSaving(true);
    setError(null);
    try {
      const { listingId, imageRows } = await ensureDraftWithPhotos();

      const { images } = await apiFetch<{ images: UploadedListingImage[] }>(
        '/api/market/listings/' + listingId + '/images',
      );
      if (!samePhotoOrder(imageRows, images))
        throw Error('The saved photos changed. Review your draft in My Vault before posting.');
      if (wearState !== 'used') {
        const { sizes } = await apiFetch<{ sizes: { size_us: number; quantity: number }[] }>(
          '/api/market/listings/' + listingId + '/sizes',
          {
            method: 'PUT',
            body: JSON.stringify({ sizes: [{ size_us: numericSize, quantity: 1 }] }),
          },
        );
        if (
          sizes?.length !== 1 ||
          Number(sizes[0].size_us) !== numericSize ||
          Number(sizes[0].quantity) !== 1
        )
          throw Error('Confirm your size before posting.');
      }
      const result = await apiFetch<{ listing: { accepts_offers?: boolean } }>(
        '/api/market/listings/' + listingId,
        {
          method: 'PATCH',
          body: JSON.stringify(listingPayload('active')),
        },
      );
      if (listingType === 'collection' && !acceptsOffers && result.listing?.accepts_offers !== false)
        throw Error('Check your Vault before sharing. Could not confirm offers are off.');
      setPosted(true);
      if (returnOffer === '1' && router.canGoBack()) {
        router.back();
        return;
      }
      Alert.alert('Pair published', 'Your pair is public. Tap Share to make a story.', [
        { text: 'Share to Stories', onPress: () => router.replace(`/listing/${listingId}?published=1`) },
        { text: 'My Vault', onPress: () => router.replace('/my-market') },
        { text: 'View listing', onPress: () => router.replace(`/listing/${listingId}`) },
      ]);
    } catch (e) {
      submitted.current = false;
      setError(e instanceof Error ? e.message : 'Could not add shoe');
    } finally {
      setSaving(false);
    }
  }

  function continueStep() {
    if (busy) return;
    Keyboard.dismiss();
    setError(null);
    if (step === 'photos') return void identifyAndContinue();
    if (step === 'details') {
      if (!brand.trim() || !model.trim()) return setError('Enter the brand and model.');
      if (!shoeSize(size)) return setError('Choose a US men’s size from 4 to 16, including half sizes.');
      if (!wearState) return setError('Choose new or used.');
      const key = JSON.stringify([lastPhotos.current, brand, model, colorway, size, wearState, aiSellerNote]);
      if (lastDetails.current === key) return setStep('condition');
      setSuggestedGrade('');
      setValueEstimate(null);
      setSuggestedTags([]);
      setColorwayCheck(null);
      void runListingDraft().then((ok) => {
        if (ok) lastDetails.current = key;
        setStep('condition');
      });
      return;
    }
    if (step === 'condition') {
      if (wearState === 'used' && !conditionSource) return setError('Choose a condition.');
      return setStep('options');
    }
    if (step === 'options') {
      if (listingType === 'sell' && !saleCents(price))
        return setError('Enter a price of at least $1 or choose Accept offers.');
      if (listingType === 'sell' && shippingCents == null)
        return setError('Enter shipping or 0 for free shipping.');
      return setStep('review');
    }
    void publish();
  }
  function chooseWearState(value: WearState) {
    if (wearState !== value) {
      setConditionSource(null);
      setAiSellerNote('');
      setCondition(value === 'used' ? 'good' : 'new');
    }
    setWearState(value);
    setError(null);
  }

  const stepIndex = steps.indexOf(step);
  const currentMode = listingType === 'collection' ? (acceptsOffers ? 'offers' : 'vault') : listingType;
  const sellerFeePreview =
    listingType === 'sell' && saleCents(price) ? calcMarketFees(saleCents(price)!) : null;
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/market');
  };
  const close = () =>
    photos.length
      ? Alert.alert('Leave this listing?', 'Your pair won’t be posted. Unsaved changes will be lost.', [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Leave', onPress: leave },
        ])
      : leave();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingHorizontal: 18, paddingTop: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable
            style={styles.nav}
            disabled={busy}
            onPress={() => {
              setError(null);
              if (stepIndex) setStep(steps[stepIndex - 1]);
              else close();
            }}
          >
            <Text style={styles.toggleTitle}>{stepIndex ? '‹ Back' : 'Market'}</Text>
          </Pressable>
          <Text style={styles.kicker}>
            STEP {stepIndex + 1} OF {steps.length}
          </Text>
          <Pressable accessibilityLabel="Close" style={styles.nav} disabled={busy} onPress={close}>
            <Text style={styles.toggleTitle}>Close</Text>
          </Pressable>
        </View>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: (((stepIndex + 1) * 100) / steps.length + '%') as `${number}%` },
            ]}
          />
        </View>
        <Text accessibilityRole="header" style={[styles.heading, { marginTop: 10 }]}>
          {shoeSteps[stepIndex]}
        </Text>
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <View pointerEvents={busy ? 'none' : 'auto'}>
          {step === 'photos' ? (
            <>
              <Text style={styles.photoTip}>
                For deals, add three photos. Show both shoes, both soles and the size tag. Add a close-up of
                any damage. {photoTip}
              </Text>
              <Text style={styles.label}>PHOTOS · {photos.length}/6</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.photoRow}
              >
                {photos.length < 6 && (
                  <>
                    <Pressable style={styles.addPhoto} onPress={() => void takePhoto()}>
                      <Text style={styles.addPhotoPlus}>📷</Text>
                      <Text style={styles.addPhotoText}>Camera</Text>
                    </Pressable>
                    <Pressable style={styles.addPhotoSecondary} onPress={() => void pickPhotos()}>
                      <Text style={styles.addPhotoPlus}>＋</Text>
                      <Text style={styles.addPhotoText}>Library</Text>
                    </Pressable>
                  </>
                )}
                {photos.map((photo, index) => (
                  <Pressable key={`${photo.uri}-${index}`} accessibilityRole="button" accessibilityLabel={index === 0 ? "Keep as cover" : `Set photo ${index+1} as cover`} onPress={() => makeCover(index)}>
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
              {!uploadedImages.length && (
                <Pressable
                  style={styles.cleanToggleRow}
                  onPress={() => setCleanBackground((value) => !value)}
                >
                  <View style={[styles.toggleDot, cleanBackground && styles.toggleDotOn]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toggleTitle}>Clean cover photo</Text>
                    <Text style={styles.toggleMeta}>Use a white background for your first photo.</Text>
                  </View>
                </Pressable>
              )}
            </>
          ) : null}

          {step === 'details' && (
            <>
              {aiGuess && <Text style={styles.sub}>Check the suggested match against your shoes.</Text>}
              <Field label="Brand" value={brand} onChangeText={setBrand} placeholder="Brand" />
              <Field label="Model" value={model} onChangeText={setModel} placeholder="Shoe name" />
              <Field
                label="Color (optional)"
                value={colorway}
                onChangeText={setColorway}
                placeholder="Black and gold"
              />
              <Field
                label="US men’s size"
                value={size}
                onChangeText={setSize}
                placeholder="10.5"
                keyboardType="decimal-pad"
              />
              {!!tagSize && (
                <Pressable style={styles.nav} onPress={() => setSize(String(tagSize))}>
                  <Text style={styles.kicker}>Use tag size · {tagSize}M</Text>
                </Pressable>
              )}
              <Text style={styles.label}>New or used?</Text>
              <View style={styles.choices}>
                {(['used', 'bnib', 'new_no_box'] as const).map((w) => (
                  <Pressable
                    key={w}
                    style={[styles.choice, wearState === w && styles.choiceSelected]}
                    onPress={() => chooseWearState(w)}
                  >
                    <Text style={[styles.choiceText, wearState === w && styles.choiceTextSelected]}>
                      {w === 'used' ? 'Used' : w === 'bnib' ? 'New in box' : 'New, no box'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {wearState === 'used' && (
                <Field
                  label="Wear or damage (optional)"
                  value={aiSellerNote}
                  onChangeText={setAiSellerNote}
                  placeholder="For example, toe drag"
                />
              )}
            </>
          )}
          {step === 'condition' && (
            <>
              {colorwayCheck?.consistent === false && (
                <Text style={styles.error}>Check the color against the photos.</Text>
              )}
              {wearState === 'used' ? (
                <>
                  <Text style={styles.label}>
                    Choose condition{suggestedGrade ? ' · Suggested ' + suggestedGrade.replace('_', ' ') : ''}
                  </Text>
                  <View style={styles.choices}>
                    {(['like_new', 'good', 'fair'] as const).map((c) => (
                      <Pressable
                        key={c}
                        style={[styles.choice, !!conditionSource && condition === c && styles.choiceSelected]}
                        onPress={() => {
                          setCondition(c);
                          setConditionSource('seller');
                        }}
                      >
                        <Text
                          style={[
                            styles.choiceText,
                            !!conditionSource && condition === c && styles.choiceTextSelected,
                          ]}
                        >
                          {c === 'like_new' ? 'Like new' : c === 'good' ? 'Good' : 'Fair'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={styles.toggleTitle}>
                  {wearState === 'bnib' ? 'New in box' : 'New without box'}
                </Text>
              )}
              <Pressable style={styles.nav} onPress={() => setShowTags(!showTags)}>
                <Text style={styles.sub}>Repairs, custom work and other details {showTags ? '−' : '+'}</Text>
              </Pressable>
              {showTags && (
                <View style={styles.disclosureRow}>
                  {DISCLOSURE_TAGS.map((t) => (
                    <Pressable
                      key={t.code}
                      onPress={() => toggleDisclosureTag(t.code)}
                      style={[
                        styles.disclosurePill,
                        disclosureTags.includes(t.code) && styles.choiceSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          disclosureTags.includes(t.code) && styles.choiceTextSelected,
                        ]}
                      >
                        {t.label}
                        {suggestedTags.includes(t.code) ? ' · Suggested' : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Text style={styles.label}>Seller notes (optional)</Text>
              <Text style={styles.sub}>{SELLER_NOTES_HINT}</Text>
              <TextInput
                accessibilityLabel="Seller notes (optional)"
                multiline
                value={description}
                onChangeText={setDescription}
                placeholder={SELLER_NOTES_EXAMPLE}
                placeholderTextColor={colors.textSecondary}
                style={[styles.input, styles.textarea]}
              />
              {!!aiSellerNote.trim() && wearState === 'used' && (
                <Text style={styles.sub}>Wear · {aiSellerNote.trim()}</Text>
              )}
            </>
          )}
          {step === 'options' && (
            <>
              <VaultChoices
                mode={listingType === 'collection' ? (acceptsOffers ? 'offers' : 'vault') : listingType}
                choose={(target: VaultMode) => {
                  const settings = vaultSettings(
                    target,
                    listingType !== 'sell' || acceptsOffers,
                    openToTrade,
                  );
                  setListingType(settings.listing_type);
                  setAcceptsOffers(settings.accepts_offers);
                  setOpenToTrade(settings.open_to_trade);
                }}
              />
              <Text style={styles.label}>Published pairs are public. Vault turns off all offers.</Text>
              {listingType === 'sell' ? (
                <>
                  <Field
                    label="PRICE"
                    value={price}
                    onChangeText={setPrice}
                    placeholder="75"
                    keyboardType="decimal-pad"
                    prefix="$"
                  />
                  <Field
                    label="SHIPPING"
                    value={shipping}
                    onChangeText={setShipping}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    prefix="$"
                  />
                  {saleCents(price) && (
                    <Text style={styles.label}>
                      {earnings(saleCents(price)!, postageCents(shipping) || 0)}
                    </Text>
                  )}
                  {!!valueEstimate && condition === suggestedGrade && (
                    <Pressable style={styles.nav} onPress={() => setPrice(String(valueEstimate / 100))}>
                      <Text style={styles.kicker}>Use suggested price · {dollars(valueEstimate)}</Text>
                    </Pressable>
                  )}
                  <SellerFeePreview preview={sellerFeePreview} shipping={shippingCents} />
                  <Pressable style={styles.toggleRow} onPress={() => setAcceptsOffers((value) => !value)}>
                    <View style={[styles.toggleDot, acceptsOffers && styles.toggleDotOn]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.toggleTitle}>Accept offers</Text>
                      <Text style={styles.toggleMeta}>
                        Let members make a lower bid or start a conversation.
                      </Text>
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
            </>
          )}
          {step === 'review' && (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.photoRow}
              >
                {uploadedImages.map((img) => (
                  <Image
                    key={img.id}
                    source={{ uri: displayUrlForUploadedImage(img) }}
                    style={{
                      width: 230,
                      height: 180,
                      borderRadius: 12,
                      resizeMode: 'contain',
                      backgroundColor: colors.surface,
                    }}
                  />
                ))}
              </ScrollView>
              <Text style={[styles.toggleTitle, { fontSize: 20, marginTop: 14 }]}>
                {brand.trim()} {model.trim()}
              </Text>
              <Text style={styles.sub}>
                {[
                  colorway.trim(),
                  size + 'M / ' + (Number(size) + 1.5) + 'W',
                  wearState === 'used'
                    ? condition.replace('_', ' ')
                    : wearState === 'bnib'
                      ? 'New in box'
                      : 'New without box',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Text style={[styles.kicker, { marginTop: 12 }]}>
                {listingSummary(currentMode, price, shipping, acceptsOffers, openToTrade)}
              </Text>
              {!!disclosureTags.length && (
                <Text style={styles.sub}>{disclosureTags.map(disclosureLabel).join(' · ')}</Text>
              )}
              {!!publicCopy && <Text style={styles.sub}>{publicCopy}</Text>}
              <Text style={styles.sub}>Anyone can see this pair. Leave out personal details.</Text>
            </>
          )}
          {aiMessage && step !== 'review' && <Text style={styles.sub}>{aiMessage}</Text>}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 18, paddingBottom: 26, paddingTop: 8 }}>
        {!!error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        {!!uploadProgress && <Text style={styles.sub}>{uploadProgress}</Text>}
        <Pressable
          accessibilityRole="button"
          style={[styles.publish, (busy || !photos.length) && styles.disabled]}
          onPress={continueStep}
          disabled={busy || !photos.length}
        >
          {busy ? (
            <ActivityIndicator color={colors.black} />
          ) : (
            <Text style={styles.publishText}>{shoeNext[stepIndex]}</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function SellerFeePreview({
  preview,
  shipping,
}: {
  preview: ReturnType<typeof calcMarketFees> | null;
  shipping: number | null;
}) {
  if (!preview || shipping == null) return null;
  return (
    <View style={styles.feeBox}>
      <View style={styles.feeRow}>
        <Text style={styles.feeTitle}>Your payout</Text>
        <Text style={styles.feeAmount}>${((preview.payoutCents + shipping) / 100).toFixed(2)}</Text>
      </View>
      <Text style={styles.feeCopy}>
        Guild fee ${(preview.feeCents / 100).toFixed(2)} · Includes ${(shipping / 100).toFixed(2)} for
        postage. You buy the label.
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
        <TextInput
          accessibilityLabel={label}
          {...props}
          placeholderTextColor={colors.textSecondary}
          style={styles.fieldInput}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  nav: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  photoTip: { color: colors.text, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 24 },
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
  label: {
    ...typography.bodyBold,
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 8,
  },
  choices: { flexDirection: 'row', gap: 7 },
  disclosureRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  disclosurePill: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  disclosureHint: { ...typography.body, color: colors.textMuted, fontSize: 12, marginTop: 6, lineHeight: 17 },
  disclosureBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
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
  choice: {
    flex: 1,
    minHeight: 45,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  choiceSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  choiceText: { ...typography.bodySemi, color: colors.textMuted, fontSize: 12 },
  choiceTextSelected: { color: colors.black },
  modeHelp: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 10 },
  photoRow: { gap: 9 },
  addPhoto: {
    width: 98,
    height: 98,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhotoSecondary: {
    width: 98,
    height: 98,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  addPhotoPlus: { ...typography.body, color: colors.accent, fontSize: 27 },
  addPhotoText: { ...typography.bodySemi, color: colors.accent, fontSize: 12 },
  photo: { width: 98, height: 98, borderRadius: 10, backgroundColor: colors.surface, resizeMode: 'cover' },
  reviewPhoto: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: colors.surface,
    resizeMode: 'cover',
  },
  remove: {
    position: 'absolute',
    right: 5,
    top: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  field: {
    minHeight: 49,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
  },
  prefix: { ...typography.bodySemi, color: colors.accent, fontSize: 16 },
  fieldInput: { ...typography.body, flex: 1, color: colors.text, fontSize: 14, paddingHorizontal: 6 },
  input: {
    ...typography.body,
    minHeight: 49,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 12,
  },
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  cleanToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  toggleDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border },
  toggleDotOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  toggleTitle: { ...typography.bodyBold, color: colors.text, fontSize: 13 },
  toggleMeta: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 16, marginTop: 3 },
  aiBox: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 13,
    marginTop: 16,
  },
  warnBox: { borderColor: colors.accent },
  aiTitle: { ...typography.bodyBold, color: colors.text, fontSize: 14 },
  aiCopy: { ...typography.body, color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  aiButton: {
    minHeight: 45,
    backgroundColor: colors.accent,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  aiButtonText: { ...typography.bodyBold, color: colors.black, fontSize: 13 },
  aiMessage: { ...typography.body, color: colors.accent, fontSize: 12, lineHeight: 17, marginTop: 10 },
  error: { ...typography.body, color: colors.danger, fontSize: 12, marginTop: 14 },
  publish: {
    minHeight: 54,
    backgroundColor: colors.accent,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  publishText: { ...typography.bodyBold, color: colors.black, fontSize: 14 },
  disabled: { opacity: 0.5 },
});
