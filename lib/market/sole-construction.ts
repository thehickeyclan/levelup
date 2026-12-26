// Factory construction is a model fact. A resole or custom build can differ.
export function isCroninCombat(brand: string, model: string) {
  return (
    /^cronin(?: customs)?$/i.test(brand.trim()) &&
    /^(?:cronin(?: customs)? )?combats?(?: speed)?$/i.test(model.trim().replace(/[\s-]+/g, ' '))
  );
}

export const COMBAT_SOLE = 'Split sole with separate rubber sections under the forefoot and heel';

export function catalogSole(brand: string, model: string, stored?: string | null) {
  return isCroninCombat(brand, model) ? COMBAT_SOLE : stored;
}

export function hasCustomSole(tags: unknown) {
  return Array.isArray(tags) && (tags.includes('sole_swapped') || tags.includes('custom_build'));
}

// Replace only the old generated text. Preserve seller additions, including wear notes.
export function correctCombatCopy(brand: string, model: string, text: string, tags?: unknown) {
  if (!isCroninCombat(brand, model) || hasCustomSole(tags)) return text;
  return text.replace(
    /The full-length unisole rubber outsole features well-defined concentric tread pods and a chevron pattern that deliver confident multi-directional grip through scrambles and explosive shots\./gi,
    'The split sole has separate rubber sections under the forefoot and heel.',
  );
}

const continuous =
  /\b(?:uni[- ]?soles?|(?:full[- ]?(?:length|sole)|one[- ]piece|single[- ]piece|continuous|unbroken|single)[- ]+(?:rubber[- ]+)?(?:out)?soles?|full[- ]soles?)\b/i;
const split =
  /\b(?:split[- ]?(?:rubber[- ]+)?(?:out)?soles?|separate (?:rubber )?(?:heel and forefoot|forefoot and heel))\b/i;

// Only generated captions use this filter. Never discard seller disclosures.
export function validatedSoleDraft(
  text: string,
  input: {
    brand: string;
    model: string;
    photoCount: number;
    photo?: number;
    view?: string;
    custom?: boolean;
  },
) {
  const saysContinuous = continuous.test(text);
  const saysSplit = split.test(text);
  if (!saysContinuous && !saysSplit) return text;
  const visible =
    input.photo != null &&
    Number.isInteger(input.photo) &&
    input.photo > 0 &&
    input.photo <= input.photoCount;
  if (
    !visible ||
    (saysContinuous && input.view !== 'continuous') ||
    (saysSplit && input.view !== 'split')
  )
    return '';
  if (saysContinuous && !input.custom && isCroninCombat(input.brand, input.model)) return '';
  return text;
}
