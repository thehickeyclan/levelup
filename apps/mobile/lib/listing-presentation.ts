/** Shared web/native listing presentation. No photo pixels or catalog claims are changed. */
export type CoverAssessment = {
  photo: number;
  view: 'side' | 'three_quarter' | 'top' | 'sole' | 'heel' | 'tag' | 'detail' | 'unknown';
  sharp: boolean;
  whole: boolean;
  clean_background: boolean;
  clipped: boolean;
  confidence: number;
};
export type CoverRecommendation = { imageId: string; orderedIds: string[] };
export function recommendCover(ids: string[], assessments: CoverAssessment[]): CoverRecommendation | null {
  // Require an unambiguous one-to-one assessment of every submitted image.
  if (!ids.length || new Set(ids).size !== ids.length || assessments.length !== ids.length ||
    new Set(assessments.map(a => a.photo)).size !== ids.length ||
    assessments.some(a => !Number.isInteger(a.photo) || a.photo < 1 || a.photo > ids.length)) return null;
  const viewPriority = {side:5, three_quarter:5, top:4, heel:3, sole:2, detail:1, tag:0, unknown:0};
  const eligible = assessments.filter(a => a.confidence >= .8 && a.sharp && a.whole && !a.clipped && viewPriority[a.view] > 0);
  const best = eligible.sort((a,b) => viewPriority[b.view] - viewPriority[a.view] ||
      Number(b.clean_background) - Number(a.clean_background) || b.confidence - a.confidence || a.photo - b.photo)[0];
  return best ? {imageId: ids[best.photo-1], orderedIds: [...ids]} : null;
}
export function applicableCover(recommendation: CoverRecommendation | null | undefined, ids: string[], explicit: boolean): string | null {
  if (explicit || !recommendation || recommendation.orderedIds.join(',') !== ids.join(',') ||
      !ids.includes(recommendation.imageId) || recommendation.imageId === ids[0]) return null;
  return recommendation.imageId;
}
export const SELLER_NOTES_HINT = 'Describe this pair in your own words. Do not include names, contact details, school or personal information.';
export const SELLER_NOTES_EXAMPLE = 'Light wear on the toe. Original laces included.';
const PREFIX = '[[guild-seller-notes:v1]]\n';
// Conservative screening; not a substitute for moderation.
export function privateNoteRisk(note: string): boolean {
  return /(?:https?:|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|@[\w.]{2,}|\b(?:instagram|snapchat|tiktok|text me|call me|my number|high school|middle school|diagnos(?:is|ed)|surgery|injur(?:y|ed)|medical|hospital|address)\b|(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}|\b\d{1,6}\s+[\w ]{2,40}\s(?:street|st|road|rd|avenue|ave|drive|dr|lane|ln)\b)/i.test(note);
}
export function encodeSellerNotes(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2000 || value.includes(PREFIX) || privateNoteRisk(value))
    throw Error('Keep seller notes under 2,000 characters and remove personal information.');
  return PREFIX + value;
}
export function readSellerNotes(raw: unknown, owner = false) {
  const text = typeof raw === 'string' ? raw : '';
  const attested = text.startsWith(PREFIX);
  const notes = attested ? text.slice(PREFIX.length) : '';
  return {
    seller_notes: attested && !privateNoteRisk(notes) ? notes : null,
    description_provenance: attested ? 'seller' as const : text.trim() ? 'legacy' as const : 'empty' as const,
    ...(owner && !attested && text.trim() ? { legacy_description: text } : {}),
    ...(owner && attested && privateNoteRisk(notes) ? { seller_notes_review: notes } : {}),
  };
}
export function verifiedModelFacts(row: Record<string, unknown> | null, brand: string, model: string): string[] {
  if (!row || row.verified !== true || !['manual','phipps_handbook'].includes(String(row.source)) ||
      row.about_generated_at || String(row.brand).trim().toLowerCase() !== brand.trim().toLowerCase() ||
      String(row.model).trim().toLowerCase() !== model.trim().toLowerCase()) return [];
  // Only short structured facts, never model history, AI commentary or condition of this pair.
  return [['Upper',row.upper_material],['Sole',row.sole_description],['Closure',row.closure_type]]
    .flatMap(([label,value]) => typeof value === 'string' && value.trim() && value.length <= 65 &&
      !privateNoteRisk(value) && !/\b(worn|wear|condition|damage|used|deadstock|pristine|authentic|guarantee|excellent|grip|performance)\b/i.test(value)
      ? [label + ': ' + value.trim()] : []);
}

/** Old clients send the displayed description as part of unrelated edits. A trimmed
 * copy is a no-op, not authorization to overwrite or reclassify the original. */
export function preservedLegacyDescription(raw: unknown, submitted: unknown): boolean {
  return typeof raw === 'string' && typeof submitted === 'string' && raw.trim() === submitted.trim();
}

/** Exact-model manufacturer reference, not an assessment of the listed pair.
 * ASICS US Aggressor 4 product page, verified December 30, 2026:
 * https://www.asics.com/us/en-us/aggressor-4/p/ANA_1081A001-102.html
 * Weight and colorway-specific materials deliberately omitted. */
export function manufacturerModelFacts(brand: string, model: string): string[] {
  if (brand.trim().toLowerCase() !== 'asics' || model.trim().toLowerCase() !== 'aggressor 4') return [];
  return ['Lace-up wrestling shoe','Manufacturer heel drop: 3.5 mm'];
}
