import { adjectives, mascots } from '@/apps/mobile/lib/storefront-handle';
import { signupAge } from '@/apps/mobile/lib/signup-age';
import type { SupabaseClient } from '@supabase/supabase-js';

export type SellerProfile = {
  handle?: string;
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
  tenant: string,
  ids: string[],
  handles?: SupabaseClient,
): Promise<Map<string, SellerPublicMeta>> {
  const names = new Map<string,SellerPublicMeta>(
    ids.map((id) => [id, { displayName: sellerFallbackDisplayName(id), school: null, photoUrl: null }]),
  );
  if (!handles) return names;
  const uuids = [...names.keys()].filter((id) => /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
  for (let i=0; i<uuids.length; i+=60) {
    try {
      const {data,error} = await handles.from('market_storefront_handles').select('seller_id,handle,owner:users!inner(id)').is('owner.archived_at',null)
        .eq('tenant_slug',tenant).eq('state','active').in('seller_id',uuids.slice(i,i+60)).limit(60);
      if (!error) for (const row of data ?? []) {
        const meta = names.get(row.seller_id);
        if (meta) meta.displayName = '@' + row.handle;
      }
    } catch { /* A display-name outage must never block a sale. */ }
  }
  return names;
}
export async function getSellerProfile(tenant: string, id: string, handles?: SupabaseClient): Promise<SellerProfile> {
  const meta = (await fetchSellerPublicMetaBatch(tenant,[id],handles)).get(id)!;
  return { id, ...meta, role: 'member', ...(meta.displayName !== sellerFallbackDisplayName(id) ? { handle: meta.displayName.slice(1) } : {}) };
}
// A family link, role label on the client or saved payout address is not
// guardian consent or provider approval. Live Market has no verified youth
// mandate yet. Hold those cases, including inconsistent legacy role records.
export async function resolvePayoutRecipientId(db: SupabaseClient, sellerId: string): Promise<string | null> {
  if (!sellerId) return null;
  const [account, youth] = await Promise.all([
    db.from('users').select('role').eq('id', sellerId).maybeSingle(),
    db.from('youth_wrestlers').select('id').eq('id', sellerId).maybeSingle(),
  ]);
  if (account.error || youth.error || youth.data || !account.data) return null;
  if (account.data.role === 'coach') {
    const coach = await db.from('athletes').select('date_of_birth').eq('id', sellerId).maybeSingle();
    const dob = coach.data?.date_of_birth;
    if (coach.error || typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
    const [year, month, day] = dob.split('-');
    return signupAge({ year, month, day }) === 'adult' ? sellerId : null;
  }
  return ['parent', 'admin'].includes(account.data.role) ? sellerId : null;
}

export async function validOrderRecipient(db: SupabaseClient, seller: string, stored: string | null) {
  return !!stored && stored === (await resolvePayoutRecipientId(db, seller));
}

export async function eligibleTradePair(db: SupabaseClient, first: string, second: string) {
  if (!first || !second || first === second) return false;
  const recipients = await Promise.all([resolvePayoutRecipientId(db, first), resolvePayoutRecipientId(db, second)]);
  return recipients.every(Boolean);
}
