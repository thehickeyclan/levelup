import { dollars } from './market-stories';
import { saleCents, postageCents, type VaultMode } from './vault';

export const shoeSteps = [
  'Add photos',
  'Check your pair',
  'Condition',
  'Listing options',
  'Preview',
] as const;
export const shoeNext = ['Continue', 'Confirm pair', 'Continue', 'Preview listing', 'Post publicly'] as const;
export function listingSummary(
  mode: VaultMode,
  price: string,
  shipping: string,
  offers: boolean,
  trades: boolean,
) {
  if (mode === 'vault') return 'Public Vault · No offers or trades';
  if (mode === 'offers') return 'Open to offers · No set price';
  if (mode === 'trade') return 'Trade only';
  const amount = saleCents(price);
  const postage = postageCents(shipping);
  if (!amount || postage == null) return '';
  return [
    dollars(amount),
    postage ? dollars(postage) + ' shipping' : 'No separate postage collected',
    offers && 'Offers welcome',
    trades && 'Open to trades',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function samePhotoOrder(expected: { id: string }[], saved: { id: string }[]) {
  return (
    expected.length > 0 && expected.length === saved.length && expected.every((p, i) => p.id === saved[i].id)
  );
}

export function shoeSize(value: string) {
  const size = Number(value);
  return /^\d{1,2}(?:\.[05])?$/.test(value.trim()) && size >= 4 && size <= 16 ? size : null;
}

export const descriptionHint = 'Mention wear, repairs or custom work. Leave out contact details.';
export const descriptionExample = 'Worn twice. Small scuff on the left toe.';

export function pairDescription(note: string, wear: string) {
  return [note.trim(), wear.trim() && 'Wear — ' + wear.trim() + '.'].filter(Boolean).join('\n');
}
