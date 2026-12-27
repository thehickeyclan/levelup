'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { shoeSteps as stages, shoeNext, listingSummary, samePhotoOrder } from '@/apps/mobile/lib/shoe-wizard';
import { VaultChoices } from '@/components/market/listing-type-quick-actions';
import { saleCents, postageCents, vaultSettings, type VaultMode } from '@/apps/mobile/lib/vault';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Camera, Images, ArrowLeft, ArrowRight, X } from 'lucide-react';
import { SELLER_AI_DISCLAIMER } from '@/lib/market/ai/prompts';
import { buildListingDescription } from '@/lib/market/listing-description';

import { USED_CONDITIONS, conditionForWearState, type MarketWearState } from '@/lib/market/wear-state';
import { type MarketListingType } from '@/lib/market/listing-type-options';
import { ListingPhotoGrid } from '@/components/market/listing-photo-grid';
import { inferColorFamilyFromColorway, parseColorFamily } from '@/lib/market/color-family';
import { type ListingEnrichment, enrichmentFromShoeIdResult } from '@/lib/market/catalog-listing-enrich';
import { conditionGradeFromAnalysis, enrichmentToFormPatch } from '@/lib/market/listing-enrichment-form';
import { identifyListingShoe } from '@/lib/market/identify-listing-shoe';
import { catalogBrand } from '@/apps/mobile/lib/market-brand-filter';
import { MARKET_BRANDS } from '@/lib/market/brands';
import { MarketBrandSelect } from '@/components/market/market-brand-select';
import { normalizeMarketRarity, type MarketRarity } from '@/lib/market/rarity';
import {
  listingImageDisplayUrl,
  fetchListingImagesForClient,
  normalizeListingImagesForClient,
  type MarketListingImageRow,
} from '@/lib/market/listing-images';
import { prepareListingPhotos } from '@/lib/market/prepare-listing-photo';
import { createListingDraftEnsurer } from '@/lib/market/ensure-listing-draft';
import {
  CollectionPurchaseNotesFields,
  collectionPurchaseNotesToPayload,
  emptyCollectionPurchaseNotes,
  type CollectionPurchaseNotes,
} from '@/components/market/collection-purchase-notes';
import {
  BnibSizeInventoryEditor,
  emptySizeInventoryRow,
  type SizeInventoryRow,
} from '@/components/market/bnib-size-inventory-editor';
import {
  supportsMultiSizeInventory,
  MARKET_MENS_SHOE_SIZES,
  formatMarketShoeSizeDual,
} from '@/lib/market/listing-sizes';
import { ShoeSizeSelect } from '@/components/market/shoe-size-select';
import { calcMarketFees } from '@/lib/market/fees';

import { DISCLOSURE_TAGS } from '@/lib/market/disclosure-tags';
import { dollars } from '@/apps/mobile/lib/market-stories';
import { safeShoeDraft } from '@/apps/mobile/lib/shoe-copy';

const MAX_PHOTOS = 6;
type ListingImage = MarketListingImageRow & { id: string };

const wearOptions = { used: 'Used', bnib: 'New in box', new_no_box: 'New, no box' };
const flaws = ['Toe drag', 'Worn soles', 'Tears', 'Sole separation'];
function gradeDisplay(value: string) {
  return value === 'like_new' ? 'Like new' : value === 'good' ? 'Good' : 'Fair';
}
export default function NewListingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const typeParam = searchParams.get('type');
  const initialListingType: MarketListingType =
    typeParam === 'offers' || typeParam === 'vault' || typeParam === 'collection'
      ? 'collection'
      : typeParam === 'trade' || typeParam === 'sell'
        ? typeParam
        : 'sell';

  const [listingId, setListingId] = useState<string | null>(null);
  const [images, setImages] = useState<ListingImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [multi, setMulti] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [step, leaving]);
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState(false);
  const [notice, setNotice] = useState('');
  const [hint, setHint] = useState<number | null>(null);
  const [grade, setGrade] = useState('');
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [wearNotes, setWearNotes] = useState<string[]>([]);
  const [suggestion, setSuggestion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const identified = useRef('');
  const drafted = useRef('');
  const edited = useRef(false);
  const identityEdited = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const photoUploadLock = useRef(false);
  const [purchaseNotes, setPurchaseNotes] = useState<CollectionPurchaseNotes>(emptyCollectionPurchaseNotes());
  const [isAdmin, setIsAdmin] = useState(false);
  const [brandOptions, setBrandOptions] = useState<string[]>([...MARKET_BRANDS]);
  const [sizeInventory, setSizeInventory] = useState<SizeInventoryRow[]>([emptySizeInventoryRow('')]);

  const [form, setForm] = useState({
    title: '',
    brand: '',
    model: '',
    colorway: '',
    color_family: '',
    model_year: '',
    size: '',
    wear_state: 'used' as MarketWearState,
    condition: '',
    listing_type: initialListingType,
    open_to_trade: false,
    accepts_offers: typeParam === 'offers' || initialListingType === 'sell',
    price_cents: '',
    shipping_cents: '10',
    description: '',
    collector_notes: '',
    rarity: '' as MarketRarity | '',
    weight_class: '',
  });

  const listingIdRef = useRef<string | null>(null);
  listingIdRef.current = listingId;
  const formRef = useRef(form);
  formRef.current = form;

  const ensureListingDraft = useRef(
    createListingDraftEnsurer({
      getListingId: () => listingIdRef.current,
      setListingId: (id) => {
        listingIdRef.current = id;
        setListingId(id);
      },
      createDraft: async () => {
        const f = formRef.current;
        const res = await fetch('/api/market/listings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            draft: true,
            listing_type: f.listing_type,
            accepts_offers: f.accepts_offers,
            wear_state: f.wear_state,
            brand: f.brand,
            model: f.model.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create draft');
        return data.listingId as string;
      },
    }),
  ).current;

  const sellerPrefillDone = useRef(false);

  useEffect(() => {
    if (sellerPrefillDone.current) return;
    sellerPrefillDone.current = true;
    void (async () => {
      try {
        const [hintsRes, brandsRes] = await Promise.all([
          fetch('/api/market/seller-shoe-hints'),
          fetch('/api/market/brands'),
        ]);
        const hintsData = await hintsRes.json();
        const brandsData = await brandsRes.json();
        if (hintsRes.ok) setIsAdmin(Boolean(hintsData.isAdmin));
        if (brandsRes.ok && Array.isArray(brandsData.sellerBrands)) {
          setBrandOptions(brandsData.sellerBrands as string[]);
        }
      } catch {
        // Non-fatal — seller can set brand manually
      }
    })();
  }, []);

  const isUsed = form.wear_state === 'used';
  const isBnibInventory = supportsMultiSizeInventory(form.wear_state);
  const isPricedListing = form.listing_type === 'sell';
  const isCollection = form.listing_type === 'collection';
  const updateImage = (imageId: string, patch: Partial<MarketListingImageRow>) => {
    setImages((prev) => prev.map((img) => (img.id === imageId ? { ...img, ...patch } : img)));
  };

  const selectedMode =
    form.listing_type === 'collection' ? (form.accepts_offers ? 'offers' : 'vault') : form.listing_type;
  const setListingType = (mode: VaultMode) => {
    const { listing_type: listingType } = vaultSettings(mode);
    setForm((f) => ({
      ...f,
      ...vaultSettings(mode, f.listing_type === 'sell' ? f.accepts_offers : false, f.open_to_trade),
      price_cents: listingType === 'sell' ? f.price_cents : '',
      shipping_cents:
        listingType === 'collection' ? '0' : f.listing_type === 'collection' ? '10' : f.shipping_cents,
    }));
  };
  const primarySize = isBnibInventory
    ? Math.min(...sizeInventory.map((row) => Number(row.size_us)))
    : Number(form.size);
  const sizeReady =
    MARKET_MENS_SHOE_SIZES.includes(primarySize) &&
    (!isBnibInventory ||
      sizeInventory.every(
        (row) =>
          MARKET_MENS_SHOE_SIZES.includes(Number(row.size_us)) &&
          Number.isInteger(+row.quantity) &&
          +row.quantity > 0 &&
          +row.quantity <= 99,
      ));
  const identityReady = Boolean(form.brand && form.model.trim() && sizeReady);
  const go = (to: number) => {
    setError(null);
    setStep(to);
    setLeaving(false);
  };
  const ensureDraft = () => ensureListingDraft();
  function resetPhotoSuggestions() {
    setGrade('');
    setSuggestedTags([]);
    setHint(null);
    setNotice('');
    drafted.current = '';
    identified.current = '';
    setForm((f) => ({
      ...f,
      condition: '',
      description: edited.current ? f.description : '',
      ...(!identityEdited.current ? { brand: '', model: '', colorway: '', rarity: '' as const } : {}),
    }));
  }
  const refreshImagesFromServer = async (id: string) => {
    const refreshed = await fetchListingImagesForClient(id);
    setImages(refreshed);
    return refreshed;
  };

  const removePhoto = async (imageId: string) => {
    if (!listingId) return;
    setUploadError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/market/listings/${listingId}/images/${imageId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remove photo');
      await refreshImagesFromServer(listingId);
      resetPhotoSuggestions();
      go(0);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not remove photo');
    } finally {
      setBusy(false);
    }
  };

  const onImagesChange = (imgs: ListingImage[]) => {
    setImages(imgs);
  };

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files ?? []);
    if (!rawFiles.length) return;
    if (photoUploadLock.current) return;
    photoUploadLock.current = true;
    setError(null);
    setUploadError(null);
    setUploading(true);
    try {
      setUploadProgress('Preparing photos…');
      const { files, prepareErrors } = await prepareListingPhotos(rawFiles);

      if (!files.length) {
        throw new Error(
          prepareErrors[0] ||
            'Could not read these photos. If they are iPhone HEIC, try Settings → Camera → Formats → Most Compatible.',
        );
      }

      const id = await ensureDraft();
      let serverCount = (await fetchListingImagesForClient(id)).length;
      const uploadErrors: string[] = [...prepareErrors];

      for (let i = 0; i < files.length; i++) {
        if (serverCount >= MAX_PHOTOS) {
          setUploadError(`Maximum ${MAX_PHOTOS} photos per listing.`);
          break;
        }
        setUploadProgress(`Uploading ${i + 1} of ${files.length}…`);
        const fd = new FormData();
        fd.append('file', files[i]);
        const res = await fetch(`/api/market/listings/${id}/images`, { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) {
          uploadErrors.push(data.error || `Photo ${i + 1} failed to upload`);
          continue;
        }
        if (data.image) {
          serverCount += 1;
        }
      }

      const mergedImages = await normalizeListingImagesForClient(id);
      setImages(mergedImages);

      if (!mergedImages.length) {
        throw new Error(uploadErrors[0] || 'No photos uploaded — try again.');
      }

      if (uploadErrors.length) {
        setUploadError(`${uploadErrors.length} photo(s) failed — ${uploadErrors[0]}. Others were saved.`);
      }

      resetPhotoSuggestions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setUploadError(msg);
      if (listingIdRef.current) {
        try {
          await refreshImagesFromServer(listingIdRef.current);
        } catch {
          // Keep partial local state if refresh fails
        }
      }
    } finally {
      setUploading(false);
      setUploadProgress(null);
      photoUploadLock.current = false;
      e.target.value = '';
    }
  };

  const resolveColorFamily = (colorFamily: string, colorway: string) =>
    parseColorFamily(colorFamily) ?? inferColorFamilyFromColorway(colorway.trim() || null);

  const draftPayload = (overrides?: Partial<typeof form>) => {
    const merged = { ...form, ...overrides };
    const colorway = merged.colorway.trim();
    const color_family = resolveColorFamily(merged.color_family, colorway);
    return {
      title: merged.title || `${merged.brand} ${merged.model}`.trim(),
      brand: merged.brand,
      model: merged.model,
      colorway: colorway || null,
      color_family,
      model_year: merged.model_year ? Number(merged.model_year) : null,
      size: primarySize,
      disclosure_tags: tags,
      condition_source: 'seller',
      wear_state: merged.wear_state,
      condition: conditionForWearState(merged.wear_state, merged.condition),
      listing_type: merged.listing_type,
      open_to_trade: merged.listing_type === 'sell' ? merged.open_to_trade : false,
      accepts_offers:
        merged.listing_type === 'collection' || merged.listing_type === 'sell'
          ? merged.accepts_offers !== false
          : false,
      description: merged.description,
      collector_notes: merged.collector_notes.trim() || null,
      rarity: merged.rarity || null,
      weight_class: merged.weight_class.trim() || null,
      ...(merged.listing_type === 'collection' ? collectionPurchaseNotesToPayload(purchaseNotes) : {}),
    };
  };

  async function identify(photos: ListingImage[]) {
    const key = photos.map((i) => i.id).join(',');
    if (identified.current === key || identityEdited.current) return;
    identified.current = key;
    try {
      const { result, catalogEnrichment } = await identifyListingShoe({
        listingId: await ensureDraft(),
        images: photos.map((p) => p.public_url),
      });
      const suggested = result.size_us_men;
      if (suggested && MARKET_MENS_SHOE_SIZES.includes(suggested)) setHint(suggested);
      if (result.confidence < 0.55 || !result.model.trim()) throw Error();
      const enrichment: ListingEnrichment = {
        ...enrichmentFromShoeIdResult(result),
        ...(catalogEnrichment ?? {}),
      };
      const patch = enrichmentToFormPatch(enrichment, formRef.current);
      setForm((f) => ({
        ...f,
        brand: catalogBrand(enrichment.brand || result.brand, brandOptions),
        model: patch.model || result.model,
        colorway: patch.colorway || result.colorway,
        rarity: patch.rarity || '',
      }));
      setNotice('Check the suggested match against your shoes.');
    } catch {
      setNotice('No clear match. Enter the shoe details below.');
    }
  }
  async function saveDetails(id: string) {
    const res = await fetch(`/api/market/listings/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftPayload()),
    });
    if (!res.ok) throw Error('Could not save this pair. Try again.');
  }
  async function next() {
    if (busy || uploading || posted) return;
    if (step === 2) {
      if (isUsed && !form.condition) return setError('Pick a condition to continue.');
      return go(3);
    }
    if (step === 3) {
      if (isPricedListing && !amount)
        return setError('Enter a price of at least $1 or choose Accept offers.');
      if (!shippingValid) return setError('Enter shipping or 0 for free shipping.');
      return go(4);
    }
    setBusy(true);
    try {
      if (!step) {
        await identify(images);
        go(1);
        return;
      }
      if (!identityReady) {
        setError('Confirm the brand, model and size.');
        return;
      }
      const key = JSON.stringify([
        images.map((i) => i.id),
        form.brand,
        form.model,
        form.colorway,
        form.wear_state,
        primarySize,
        wearNotes,
        tags,
      ]);
      if (key === drafted.current) {
        go(2);
        return;
      }
      const id = await ensureDraft();
      await saveDetails(id);
      setNotice('');
      setGrade('');
      setSuggestedTags([]);
      if (!edited.current) setForm((f) => ({ ...f, description: '' }));
      try {
        const res = await fetch('/api/market/ai/listing-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...draftPayload(),
            listingId: id,
            defer_price: true,
            seller_note: wearNotes.join(', '),
          }),
        });
        if (!res.ok) throw Error();
        const draft = await res.json();
        const analysis = draft.condition?.analysis;
        const suggested = conditionGradeFromAnalysis(form.wear_state, analysis?.grade);
        setGrade(suggested || '');
        setSuggestedTags(analysis?.suggested_disclosures ?? []);
        const conflict = draft.colorway_check?.consistent === false;
        const copy = conflict ? '' : safeShoeDraft(draft.description?.draft?.description);
        if (conflict) setNotice('The photo color may differ. Check the color before posting.');
        if (!edited.current)
          setForm((f) => ({
            ...f,
            description: copy,
            rarity: f.rarity || normalizeMarketRarity(draft.catalog?.rarity) || '',
          }));
        if (isUsed && !suggested)
          setNotice('Choose the condition yourself. No reliable photo grade was available.');
        drafted.current = key;
      } catch {
        setNotice('Photo suggestions are unavailable. Finish by hand.');
      }
      go(2);
    } catch {
      setError('Could not save your details. Try again.');
    } finally {
      setBusy(false);
    }
  }
  // A change to a sale's condition or size invalidates the private estimate.
  const priceKey =
    step === 3 && isPricedListing && (!isUsed || form.condition)
      ? JSON.stringify({ listingId, ...draftPayload(), description: undefined, price_cents: undefined })
      : '';
  useEffect(() => {
    setSuggestion(null);
    if (!priceKey) return;
    const controller = new AbortController();
    void fetch('/api/market/ai/price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: priceKey,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) setSuggestion(data?.price?.suggested_mid_cents || null);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [priceKey]);
  const saveSizeInventory = async (listingId: string) => {
    if (!supportsMultiSizeInventory(form.wear_state)) return;
    const res = await fetch(`/api/market/listings/${listingId}/sizes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sizes: sizeInventory.map((row) => ({
          size_us: row.size_us,
          quantity: row.quantity,
        })),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save sizes');
    if (
      !Array.isArray(data.sizes) ||
      !sizeInventory.every((row) =>
        data.sizes.some(
          (saved: { size_us: number; quantity: number }) =>
            Number(saved.size_us) === Number(row.size_us) && Number(saved.quantity) === Number(row.quantity),
        ),
      )
    )
      throw Error('Check your sizes and quantities before posting.');
    if (data.sizes?.length) {
      const minSize = Math.min(...data.sizes.map((s: { size_us: number }) => Number(s.size_us)));
      setForm((f) => ({ ...f, size: String(minSize) }));
    }
  };

  function publicDescription() {
    const copy = edited.current
      ? form.description.trim()
      : form.description.trim() ||
        buildListingDescription({
          brand: form.brand,
          model: form.model,
          colorway: form.colorway,
          size: primarySize,
          wearState: form.wear_state,
          condition: form.condition,
        });
    return [copy, ...(isUsed && wearNotes.length ? ['Wear — ' + wearNotes.join(', ') + '.'] : [])].join('\n');
  }
  const publish = async () => {
    if (step !== 4 || submitting.current) return;
    if (isPricedListing && postageCents(form.shipping_cents) == null) {
      setError('Enter shipping in dollars or 0 for free shipping.');
      return;
    }
    if (isPricedListing && !saleCents(form.price_cents)) {
      setError('Enter a price of at least $1 or choose Accept offers.');
      return;
    }
    setError(null);
    if (images.length === 0) {
      setError('Add at least one photo before publishing.');
      return;
    }
    if (posted || busy || !identityReady || (isUsed && !form.condition)) return;
    submitting.current = true;
    setBusy(true);
    try {
      const id = await ensureDraft();
      {
        const savedImages = await normalizeListingImagesForClient(id);
        setImages(savedImages);
        if (savedImages.length === 0) {
          submitting.current = false;
          go(0);
          setUploadError('Photos did not save. Add photos again before posting.');
          return;
        }
        if (!samePhotoOrder(images, savedImages)) {
          submitting.current = false;
          go(0);
          setUploadError('Your photos changed. Check the cover and photos before posting.');
          return;
        }
      }

      const description = publicDescription();
      if (isBnibInventory) {
        await saveDetails(id);
        await saveSizeInventory(id);
      }
      const priceNum = form.listing_type === 'sell' ? Math.round(Number(form.price_cents || 0) * 100) : null;
      const shipNum =
        form.listing_type === 'collection' ? 0 : Math.round(Number(form.shipping_cents || 0) * 100);

      const res = await fetch(`/api/market/listings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draftPayload(),
          description,
          price_cents: priceNum,
          shipping_cents: shipNum,
          status: 'active',
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Publish failed');
      }

      if (selectedMode === 'vault') {
        const result = await res.json();
        if (result.listing?.accepts_offers !== false)
          throw new Error('Could not confirm that offers are off. Check your vault.');
      }

      if (!form.rarity) {
        void fetch('/api/market/ai/rarity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listingId: id, persist: true }),
        });
      }

      setPosted(true);
      router.replace(`/market/listing/${id}?published=1`);
    } catch (err) {
      submitting.current = false;
      setError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  };

  const locked = busy || uploading || posted;
  const amount = saleCents(form.price_cents);
  const shippingValid = !isPricedListing || postageCents(form.shipping_cents) != null;
  const toggle = (values: string[], key: string) =>
    values.includes(key) ? values.filter((v) => v !== key) : [...values, key];
  const changeIdentity = (patch: Partial<typeof form>) => {
    identityEdited.current = true;
    setForm((f) => ({ ...f, ...patch, rarity: '', model_year: '' }));
  };
  const exit = () => {
    if (locked) return;
    if (listingId) setLeaving(true);
    else router.push('/market');
  };
  const back = () => (step ? go(step - 1) : exit());
  const preview = listingSummary(
    selectedMode,
    form.price_cents,
    form.shipping_cents,
    form.accepts_offers,
    form.open_to_trade,
  );
  const sizeLabel = isBnibInventory
    ? sizeInventory
        .map(
          (row) =>
            formatMarketShoeSizeDual(row.size_us) + (Number(row.quantity) > 1 ? ' × ' + row.quantity : ''),
        )
        .join(', ')
    : formatMarketShoeSizeDual(primarySize);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) exit();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="gw-shade" />
        <Dialog.Content
          className="theme-market gm-store gp-root gp-editor gw-modal"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            title.current?.focus();
          }}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <header className="gp-top">
            <button disabled={locked} onClick={leaving ? () => setLeaving(false) : back}>
              <ArrowLeft size={18} />
              {step || leaving ? 'Back' : 'Market'}
            </button>
            <span className="gm-kicker">
              Step {step + 1} of {stages.length}
            </span>
            <button disabled={locked} aria-label="Close" onClick={exit}>
              <X size={20} />
            </button>
          </header>
          <div className="flex gap-1 mb-4" aria-hidden>
            {stages.map((s, i) => (
              <span key={s} className={'flex-1 h-1 rounded-full ' + (step >= i ? 'bg-accent' : 'bg-muted')} />
            ))}
          </div>
          <div className="gw-scroll" ref={panel}>
            <Dialog.Title asChild>
              <h1 ref={title} tabIndex={-1}>
                {leaving ? 'Leave this listing?' : stages[step]}
              </h1>
            </Dialog.Title>
            {leaving ? (
              <p className="gp-note">Your pair won’t be posted. Unsaved changes will be lost.</p>
            ) : (
              <fieldset disabled={locked} className="min-w-0 grid gap-4 mt-4">
                {step === 0 && (
                  <>
                    <input
                      hidden
                      type="file"
                      accept="image/*"
                      capture="environment"
                      ref={camera}
                      onChange={onPhoto}
                    />
                    <input
                      hidden
                      type="file"
                      multiple
                      accept="image/*"
                      ref={fileInputRef}
                      onChange={onPhoto}
                    />
                    {images.length > 0 && listingId && (
                      <ListingPhotoGrid
                        listingId={listingId}
                        images={images}
                        onImagesChange={onImagesChange}
                        onUpdateImage={updateImage}
                        onRemove={(imageId) => removePhoto(imageId)}
                      />
                    )}
                    {images.length < MAX_PHOTOS && (
                      <div className="gp-upload">
                        <button onClick={() => camera.current?.click()}>
                          <Camera />
                          Take photo
                        </button>
                        <button onClick={() => fileInputRef.current?.click()}>
                          <Images />
                          Choose photos
                        </button>
                      </div>
                    )}
                    {uploadProgress && (
                      <p role="status" className="text-accent">
                        {uploadProgress}
                      </p>
                    )}
                    {uploadError && <p role="alert">{uploadError}</p>}
                    <div className="gp-guide">
                      <strong>Show the actual pair</strong>
                      <p>Start with a side view. Add the soles, the size tag and a close-up of any damage.</p>
                      <p>Up to six photos. Keep faces, addresses and phone numbers out of the frame.</p>
                    </div>
                  </>
                )}
                {step > 0 && step < 4 && (
                  <div className="gp-summary">
                    <img alt="" src={images[0] ? listingImageDisplayUrl(images[0]) : undefined} />
                    <div>
                      <strong>{step === 1 ? 'Your photos' : form.brand + ' ' + form.model}</strong>
                      <p>
                        {step === 1
                          ? images.length + ' of 6'
                          : formatMarketShoeSizeDual(primarySize) + ' · ' + wearOptions[form.wear_state]}
                      </p>
                    </div>
                    <button onClick={() => go(0)}>Edit photos</button>
                  </div>
                )}
                {(step === 1 || step === 2) && notice && <p className="text-sm text-accent">{notice}</p>}
                {step === 1 && (
                  <>
                    <div className="gp-fields">
                      <div>
                        Brand
                        <MarketBrandSelect
                          value={form.brand}
                          brands={brandOptions}
                          isAdmin={isAdmin}
                          onBrandAdded={(_, brands) => setBrandOptions(brands)}
                          onChange={(brand) => changeIdentity({ brand })}
                        />
                      </div>
                      <label>
                        Model
                        <input
                          value={form.model}
                          placeholder="Shoe name"
                          onChange={(e) => changeIdentity({ model: e.target.value })}
                        />
                      </label>
                    </div>
                    <label>
                      Color
                      <input
                        value={form.colorway}
                        placeholder="Optional"
                        onChange={(e) => changeIdentity({ colorway: e.target.value })}
                      />
                    </label>
                    <div className="gp-options">
                      {(Object.keys(wearOptions) as MarketWearState[]).map((w) => (
                        <button
                          key={w}
                          aria-pressed={form.wear_state === w}
                          onClick={() => {
                            if (w !== form.wear_state) {
                              if (w !== 'used' && !isBnibInventory && !multi)
                                setSizeInventory([emptySizeInventoryRow(form.size)]);
                              setForm({
                                ...form,
                                wear_state: w,
                                size: isBnibInventory ? sizeInventory[0]?.size_us || '' : form.size,
                                condition: w === 'used' ? '' : 'new',
                              });
                              setWearNotes([]);
                              setTags([]);
                              drafted.current = '';
                            }
                          }}
                        >
                          {wearOptions[w]}
                        </button>
                      ))}
                    </div>
                    {hint && (
                      <button
                        className="text-left text-sm text-accent min-h-11"
                        onClick={() => {
                          if (isBnibInventory)
                            setSizeInventory((prev) =>
                              prev.map((row, i) => (i === 0 ? { ...row, size_us: String(hint) } : row)),
                            );
                          else setForm({ ...form, size: String(hint) });
                        }}
                      >
                        Use size from tag · {formatMarketShoeSizeDual(hint)}
                      </button>
                    )}
                    {isBnibInventory && multi ? (
                      <BnibSizeInventoryEditor rows={sizeInventory} onChange={setSizeInventory} />
                    ) : (
                      <label>
                        Confirm size (US)
                        <ShoeSizeSelect
                          value={isBnibInventory ? (sizeInventory[0]?.size_us ?? '') : form.size}
                          onChange={(size) =>
                            isBnibInventory
                              ? setSizeInventory([emptySizeInventoryRow(size)])
                              : setForm({ ...form, size })
                          }
                        />
                      </label>
                    )}
                    {isBnibInventory && !multi && (
                      <button className="text-left min-h-11 text-accent" onClick={() => setMulti(true)}>
                        + More sizes or pairs
                      </button>
                    )}
                    <p className="gp-note">{SELLER_AI_DISCLAIMER}</p>
                  </>
                )}
                {step === 2 && (
                  <>
                    {isUsed && (
                      <div>
                        Choose condition{' '}
                        {grade && (
                          <span className="text-accent text-xs">
                            {' '}
                            · Photo suggestion — {gradeDisplay(grade)}
                          </span>
                        )}
                        <div className="gp-options">
                          {USED_CONDITIONS.map((c) => (
                            <button
                              aria-pressed={form.condition === c}
                              key={c}
                              onClick={() => setForm({ ...form, condition: c })}
                            >
                              {gradeDisplay(c)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {isUsed && (
                      <div>
                        Any damage?
                        <div className="gp-options">
                          {flaws.map((w) => (
                            <button
                              key={w}
                              aria-pressed={wearNotes.includes(w)}
                              onClick={() => setWearNotes(toggle(wearNotes, w))}
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <details open={suggestedTags.length > 0 || tags.length > 0}>
                      <summary>Repairs, custom work &amp; other details</summary>
                      {DISCLOSURE_TAGS.map((t) => (
                        <label key={t.code} className="gp-check">
                          <input
                            type="checkbox"
                            checked={tags.includes(t.code)}
                            onChange={() => setTags(toggle(tags, t.code))}
                          />
                          {t.label}
                          {suggestedTags.includes(t.code) ? ' · Suggested' : ''}
                        </label>
                      ))}
                      <label>
                        Collector notes
                        <input
                          value={form.collector_notes}
                          onChange={(e) => setForm({ ...form, collector_notes: e.target.value })}
                        />
                      </label>
                    </details>
                    <label>
                      Description
                      <textarea
                        rows={3}
                        value={form.description}
                        placeholder="What should a buyer know?"
                        onChange={(e) => {
                          edited.current = true;
                          setForm({ ...form, description: e.target.value });
                        }}
                      />
                    </label>
                  </>
                )}
                {step === 3 && (
                  <>
                    <div>
                      <VaultChoices value={selectedMode} select={setListingType} />
                    </div>
                    {isPricedListing && (
                      <div>
                        <div className="gp-fields">
                          <label>
                            Price ($)
                            <input
                              inputMode="decimal"
                              placeholder="Your price"
                              value={form.price_cents}
                              onChange={(e) => setForm({ ...form, price_cents: e.target.value })}
                            />
                          </label>
                          <label>
                            Shipping ($)
                            <input
                              inputMode="decimal"
                              value={form.shipping_cents}
                              onChange={(e) => setForm({ ...form, shipping_cents: e.target.value })}
                            />
                          </label>
                        </div>
                        {suggestion != null && suggestion > 0 && (
                          <button
                            className="min-h-11 text-accent"
                            onClick={() => setForm({ ...form, price_cents: String(suggestion / 100) })}
                          >
                            Use suggested price · {dollars(suggestion)}
                          </button>
                        )}
                        {amount != null && (
                          <p className="gp-note">
                            You get {dollars(calcMarketFees(amount).payoutCents)} after the Guild fee
                            {shippingValid && Number(form.shipping_cents) > 0
                              ? ` plus ${dollars(Math.round(Number(form.shipping_cents) * 100))} for postage.`
                              : '.'}{' '}
                            You buy the label.
                          </p>
                        )}
                        {!shippingValid && (
                          <p role="alert">Enter shipping in dollars or 0 for free shipping.</p>
                        )}
                        <label className="gp-check">
                          <input
                            type="checkbox"
                            checked={form.accepts_offers}
                            onChange={(e) => setForm({ ...form, accepts_offers: e.target.checked })}
                          />
                          Accept offers
                        </label>
                        <label className="gp-check">
                          <input
                            type="checkbox"
                            checked={form.open_to_trade}
                            onChange={(e) => setForm({ ...form, open_to_trade: e.target.checked })}
                          />
                          Open to trades
                        </label>
                      </div>
                    )}
                    {isCollection && (
                      <details>
                        <summary>Private purchase notes</summary>
                        <CollectionPurchaseNotesFields notes={purchaseNotes} onChange={setPurchaseNotes} />
                      </details>
                    )}
                  </>
                )}
                {step === 4 && (
                  <>
                    <div className="gw-gallery" aria-label="Listing photos">
                      {images.map((img, i) => (
                        <img
                          key={img.id}
                          src={listingImageDisplayUrl(img)}
                          alt={i ? 'Photo ' + (i + 1) : 'Cover photo'}
                        />
                      ))}
                    </div>
                    <div>
                      <h2 className="text-xl font-bold">
                        {form.brand} {form.model}
                      </h2>
                      <p className="gp-note">
                        {[
                          form.colorway,
                          sizeLabel,
                          isUsed ? gradeDisplay(form.condition) : wearOptions[form.wear_state],
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className="mt-2 text-accent">{preview}</p>
                    </div>
                    {!!tags.length && (
                      <p>
                        {DISCLOSURE_TAGS.filter((t) => tags.includes(t.code))
                          .map((t) => t.label)
                          .join(' · ')}
                      </p>
                    )}
                    <p className="whitespace-pre-line font-normal">{publicDescription()}</p>
                    {form.collector_notes && <p>{form.collector_notes}</p>}
                    <div className="gp-options">
                      {['Photos', 'Pair', 'Condition', 'Options'].map((label, i) => (
                        <button key={label} onClick={() => go(i)} aria-label={'Edit ' + label}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="gp-note">
                      Anyone can see this pair. Leave out personal details. Under 18? Ask a parent before
                      making a deal.
                    </p>
                  </>
                )}
              </fieldset>
            )}
          </div>
          <footer>
            {error && !leaving && <p role="alert">{error}</p>}
            {leaving ? (
              <>
                <button className="gv-primary w-full" onClick={() => setLeaving(false)}>
                  Keep editing
                </button>
                <button className="min-h-11 w-full" onClick={() => router.push('/market')}>
                  Leave without posting
                </button>
              </>
            ) : (
              <button
                key={step}
                className="gv-primary w-full"
                disabled={locked || !images.length}
                onClick={() => void (step === 4 ? publish() : next())}
              >
                {posted
                  ? 'Posted'
                  : uploading
                    ? 'Uploading…'
                    : busy
                      ? ['Checking photos…', 'Preparing details…', '', '', 'Posting…'][step]
                      : shoeNext[step]}{' '}
                <ArrowRight size={17} />
              </button>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
