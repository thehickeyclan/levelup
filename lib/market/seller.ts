import type { SupabaseClient } from '@supabase/supabase-js';

export type SellerProfile = {
  id: string;
  displayName: string;
  role: string;
  school?: string | null;
  photoUrl?: string | null;
};

export type SellerPublicMeta = {
  displayName: string;
  school: string | null;
  photoUrl: string | null;
};

export function formatSellerDisplayName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  school?: string | null,
): string {
  const first = firstName?.trim() || '';
  const last = lastName?.trim() || '';
  let base: string;
  if (first && last) {
    const lastInitial = last.charAt(0);
    base = lastInitial ? `${first} ${lastInitial}.` : first;
  } else if (first) {
    base = first;
  } else if (last) {
    base = last;
  } else {
    return '';
  }
  const s = school?.trim();
  return s ? `${base} · ${s}` : base;
}

/** Small label on a listing detail page, e.g. "From Matt H.'s collection". */
export function sellerCollectionFromLabel(displayName: string): string {
  const segment = displayName.split(' · ')[0]?.trim() || displayName.trim();
  const parts = segment.split(/\s+/).filter(Boolean);
  if (!parts.length) return "From seller's collection";
  const first = parts[0];
  const lastInitial = parts[1]?.charAt(0);
  const short = lastInitial ? `${first} ${lastInitial}.` : first;
  return `From ${short}'s collection`;
}

/** Possessive heading for a seller's collection tab, e.g. "Matt's Collection". */
export function sellerCollectionHeading(displayName: string): string {
  const segment = displayName.split(' · ')[0]?.trim() || displayName.trim();
  const firstName = segment.split(/\s+/)[0] || segment;
  if (!firstName) return 'Collection';
  if (/^guild member/i.test(firstName)) return 'Guild member collection';
  return `${firstName}'s Collection`;
}

// Display aliases only. Profile links and transactions always use the seller ID.
const adjectives = ['Iron', 'Swift', 'Bold', 'Frost', 'Royal', 'Stone', 'Gold', 'Quick', 'Steel', 'Red', 'Blue', 'Silver', 'Onyx', 'Copper', 'Storm', 'Slate'];
const mascots = ['Falcon', 'Hawk', 'Fox', 'Tiger', 'Eagle', 'Bear', 'Lion', 'Lynx', 'Wolf', 'Ram', 'Bison', 'Panther', 'Puma', 'Dragon', 'Raven', 'Cobra'];

export function sellerFallbackDisplayName(sellerId: string): string {
  if (!sellerId.trim()) return 'Guild member';
  let hash = 2166136261;
  for (const char of sellerId.trim().toLowerCase()) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  const number = String((hash >>> 8) % 100000).padStart(5, '0');
  return `@${adjectives[hash & 15]}${mascots[(hash >>> 4) & 15]}${number}`;
}

export function resolveSellerDisplayName(
  profile: SellerProfile | null | undefined,
  sellerId: string,
): string {
  if (profile?.displayName?.trim()) return profile.displayName.trim();
  return sellerFallbackDisplayName(sellerId);
}

// A Market identity never inherits a family name, school, athlete portrait or role.
export async function fetchSellerPublicMetaBatch(
  _tenant: string,
  ids: string[],
): Promise<Map<string, SellerPublicMeta>> {
  return new Map(
    ids.map((id) => [id, { displayName: sellerFallbackDisplayName(id), school: null, photoUrl: null }]),
  );
}
export async function getSellerProfile(_tenant: string, id: string): Promise<SellerProfile> {
  return { id, displayName: sellerFallbackDisplayName(id), role: 'member', school: null, photoUrl: null };
}
/** Youth seller payouts go to linked parent when possible. */
export async function resolvePayoutRecipientId(supabase: SupabaseClient, sellerId: string): Promise<string> {
  const { data: user } = await supabase.from('users').select('role').eq('id', sellerId).maybeSingle();

  if (user?.role !== 'youth_wrestler') return sellerId;

  const { data: yw } = await supabase
    .from('youth_wrestlers')
    .select('parent_id')
    .eq('id', sellerId)
    .maybeSingle();

  return yw?.parent_id ?? sellerId;
}
