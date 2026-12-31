'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Camera, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { BROWSE_BRANDS, BROWSE_US_SIZES } from '@/lib/market/browse-listings';
import { formatMarketShoeSizeDual } from '@/lib/market/listing-sizes';
import { BROWSE_COLOR_FAMILIES } from '@/lib/market/color-family';
import { BROWSE_CONDITION_OPTIONS, type BrowseConditionFilter } from '@/lib/market/wear-state';

export const TYPE_OPTIONS = [
  { id: 'all', label: 'All pairs' },
  { id: 'buy', label: 'Buy now' },
  { id: 'trade', label: 'Trade' },
  { id: 'offer', label: 'Open to offers' },
  { id: 'rare', label: 'Rare' },
  { id: 'collection', label: 'Showcase' },
  { id: 'collectors', label: 'Collectors' },
] as const;

const BRAND_OPTIONS = (browseBrands?: string[]) => {
  const brands = browseBrands?.length ? browseBrands : [...BROWSE_BRANDS];
  return ['All', ...brands, 'Other'] as const;
};

const PRICE_OPTIONS = [
  { id: 'all', label: 'All', min: undefined as number | undefined, max: undefined as number | undefined },
  { id: 'under50', label: 'Under $50', min: undefined, max: 50 },
  { id: '50-100', label: '$50–$100', min: 50, max: 100 },
  { id: '100-200', label: '$100–$200', min: 100, max: 200 },
  { id: '200plus', label: '$200+', min: 200, max: undefined },
] as const;

type TypeFilter = (typeof TYPE_OPTIONS)[number]['id'];

function activePriceOption(minPrice: string, maxPrice: string) {
  const min = minPrice ? Number(minPrice) : undefined;
  const max = maxPrice ? Number(maxPrice) : undefined;
  return (
    PRICE_OPTIONS.find(
      (o) =>
        o.id !== 'all' &&
        o.min === min &&
        o.max === max
    ) ?? (minPrice || maxPrice ? null : PRICE_OPTIONS[0])
  );
}

function priceChipLabel(minPrice: string, maxPrice: string): string {
  const opt = activePriceOption(minPrice, maxPrice);
  if (opt && opt.id !== 'all') return opt.label;
  if (minPrice && maxPrice) return `$${minPrice}–$${maxPrice}`;
  if (maxPrice) return `Under $${maxPrice}`;
  if (minPrice) return `$${minPrice}+`;
  return 'Price';
}

// Preserve custom price bounds, but never carry stale bounds into Showcase/Collectors.
export function filterSheetValues(draft: Record<string,string>): Record<string,string> {
  const {price,...values}=draft;
  const range=PRICE_OPTIONS.find(o=>o.id===price);
  const noPrice=['collection','collectors'].includes(values.type);
  return {...values,...(price==='custom'&&!noPrice?{}:{minPrice:noPrice?'':range?.min?.toString()??'',maxPrice:noPrice?'':range?.max?.toString()??''})};
}

export type MarketFiltersProps = {
  type: TypeFilter;
  brand: string;
  color: string;
  size: string;
  condition: BrowseConditionFilter | 'new';
  minPrice: string;
  maxPrice: string;
  browseBrands?: string[];
  signedIn: boolean;
  savedOnly: boolean;
  onOpenBrands: () => void;
  onHelp: () => void;
  stories?: (close: () => void) => ReactNode;
  applyFilters: (values: Record<string, string>, saved: boolean) => void;
};

export function MarketFilters(props: MarketFiltersProps) {
  const { type, brand, color, size, condition, minPrice, maxPrice, browseBrands, signedIn, savedOnly, onOpenBrands, onHelp, stories, applyFilters } = props;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const priceValue = activePriceOption(minPrice, maxPrice)?.id ?? 'custom';
  const active = type !== 'all' || brand !== 'all' || color !== 'all' || Boolean(size || minPrice || maxPrice) || condition !== 'all' || (signedIn && savedOnly);
  const close = () => setOpen(false);
  const fields = [
    { key: 'type', label: 'Availability', options: TYPE_OPTIONS },
    { key: 'size', label: 'Size', options: [{ id: '', label: 'All sizes' }, ...BROWSE_US_SIZES.map(n => ({ id: String(n), label: formatMarketShoeSizeDual(n) }))] },
    { key: 'brand', label: 'Brand', options: BRAND_OPTIONS(browseBrands).map(b => ({ id: b === 'All' ? 'all' : b, label: b })) },
    { key: 'color', label: 'Color', options: [{ id: 'all', label: 'All colors' }, ...BROWSE_COLOR_FAMILIES] },
    { key: 'condition', label: 'Condition', options: [...BROWSE_CONDITION_OPTIONS, ...(condition === 'new' ? [{ id:'new', label:'New (all)' }] : [])] },
    ...(['collection', 'collectors'].includes(draft.type ?? type) ? [] : [{ key: 'price', label: 'Price', options: [...PRICE_OPTIONS, ...(priceValue === 'custom' ? [{ id: 'custom', label: priceChipLabel(minPrice,maxPrice) }] : [])] }]),
  ];
  return (
    <Dialog open={open} onOpenChange={next => {
      if (next) {
        onOpenBrands();
        setDraft({ type, brand, color, size, condition, price: priceValue });
        setSaved(signedIn && savedOnly);
      }
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <button type="button" className="gm-single-filter relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground" aria-label={active ? 'Filters, active' : 'Filters'}>
          <SlidersHorizontal size={20} aria-hidden />
          {active && <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" />}
        </button>
      </DialogTrigger>
      <DialogContent className="bottom-0 left-0 right-0 top-auto w-full max-w-none translate-x-0 translate-y-0 max-h-[90dvh] rounded-t-2xl border-border bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
        <DialogHeader>
          <DialogTitle>Filters</DialogTitle>
          <DialogDescription className="sr-only">Choose availability and shoe details.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {fields.map(({key,label,options}) => (
            <label key={key} className="gm-filter-field grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-2 text-sm">
              <span>{label}</span>
              <select className="min-w-0 w-full rounded-lg border border-border bg-card px-2 min-h-11 text-base text-foreground"
                value={draft[key] ?? ''} onChange={e => setDraft(previous => ({...previous,[key]:e.target.value}))}>
                {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          ))}
          {signedIn && <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={saved} onChange={e=>setSaved(e.target.checked)} /> Saved pairs only
          </label>}
          <div className="flex items-center gap-2">
            <button type="button" className="min-h-11 flex-1 text-sm text-foreground" onClick={() => {setDraft({type:'all',brand:'all',color:'all',size:'',condition:'all',price:'all'});setSaved(false);}}>Clear filters</button>
            <button type="button" className="min-h-12 flex-[2] rounded-xl bg-accent font-bold text-black" onClick={() => {
              applyFilters(filterSheetValues(draft),signedIn&&saved);
              close();
            }}>Show results</button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-sm">
            <Link href="/market/collect?mode=scan" className="flex min-h-11 items-center gap-2" onClick={close}><Camera size={17}/> Find by photo</Link>
            <button type="button" className="flex min-h-11 items-center gap-2" onClick={()=>{close();onHelp();}}><ShieldCheck size={17}/> Safer shopping</button>
          </div>
          {stories && <details><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Browse shoe stories</summary>{stories(close)}</details>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
