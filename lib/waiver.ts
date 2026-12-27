import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import {
  WAIVER_VERSION,
  waiverTitle,
  waiverSections,
  signingText,
  signingCapacity,
} from '@/apps/mobile/lib/training-waiver';

// Respect a historical birth date without asking for a new one.
export function isMinor(
  row: { age?: number | null; date_of_birth?: string | null },
  today = new Date(),
): boolean | null {
  if (row.date_of_birth) {
    const d = new Date(row.date_of_birth + 'T00:00:00Z');
    if (!Number.isFinite(d.getTime()) || d > today || d.toISOString().slice(0, 10) !== row.date_of_birth)
      return null;
    d.setUTCFullYear(d.getUTCFullYear() + 18);
    return d > today;
  }
  if (row.age == null || !Number.isInteger(row.age) || row.age < 1) return null;
  return row.age < 18;
}
type Spot = { sessionId: string; athleteId: string; coachId: unknown; scheduledAt: unknown };
type Signer = { id: string; app_metadata?: Record<string, unknown> };
type ReceiptInput = {
  requestId?: string;
  user: Signer;
  role: unknown;
  source: 'booking' | 'cart' | 'register' | 'invite' | 'request';
  body: unknown;
  spots: Spot[];
};

// All callers validate access to the session before asking for signatures.
// Never accept client-supplied identity, timestamps, or a preselected checkbox.
export async function recordWaiverAcceptance(
  admin: SupabaseClient,
  { user, role, source, body, spots, requestId }: ReceiptInput,
) {
  const reject = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const capacity = signingCapacity(role, user.app_metadata?.training_age_group);
  if (!capacity)
    return reject(
      'A parent or legal guardian must book for a minor. Adult athletes need an adult account confirmation.',
      403,
    );
  const b = body as Record<string, unknown>;
  if (!b || b.waiverAccepted !== true || b.waiverVersion !== WAIVER_VERSION || b.signingAs !== capacity) {
    return reject('Open the latest version of The Guild and sign the training waiver before booking.');
  }
  if (!spots.length || spots.some((s) => !s.coachId || !s.sessionId || !s.athleteId || !s.scheduledAt))
    return reject('Check the selected coach, time and athletes.');
  const ids = Array.from(new Set(spots.map((s) => s.athleteId)));
  const failed = () => reject('Could not save your waiver. No booking was made. Please try again.', 503);
  try {
    const { data: athletes, error } = await admin
      .from('youth_wrestlers')
      .select('id,parent_id,age,date_of_birth,active')
      .in('id', ids);
    if (error || !athletes || athletes.length !== ids.length)
      return reject('Check the athletes in this booking.', 403);
    for (const athlete of athletes) {
      if (athlete.active !== true) return reject('This athlete is inactive.', 403);
      if (capacity === 'self') {
        if (athlete.id !== user.id || athlete.parent_id != null || isMinor(athlete) === true)
          return reject('An adult can sign only for the adult’s own training.', 403);
      } else {
        if (isMinor(athlete) === null) return reject('Add the athlete’s age in My wrestlers before booking.');
        if (athlete.id === user.id || !athlete.parent_id || !isMinor(athlete))
          return reject('An adult athlete must sign for personal training from an adult account.', 403);
        if (athlete.parent_id !== user.id) {
          const { data: link, error: linkError } = await admin
            .from('youth_wrestler_parents')
            .select('id')
            .eq('youth_wrestler_id', athlete.id)
            .eq('parent_id', user.id)
            .maybeSingle();
          if (linkError || !link) return reject('This athlete is not connected to your family.', 403);
        }
      }
    }
    // One atomic write covers every child and session, including free and credit bookings.
    const { error: saveError } = await admin.from('training_waiver_receipts').insert({
      signer_id: user.id,
      request_id: requestId ?? null,
      capacity,
      source,
      waiver_version: WAIVER_VERSION,
      spots,
      agreement: { title: waiverTitle, sections: waiverSections, signature: signingText[capacity] },
    });
    if (saveError) return failed();
    return null;
  } catch {
    return failed();
  }
}
