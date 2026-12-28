// A generated caption never gets to assert a year. Sellers can still enter a verified year.
export function safeShoeDraft(input: unknown): string {
  if (typeof input !== 'string') return '';
  const copy = input.trim();
  if (
    /\b(?:19|20)\d{2}\b|https?:|@|www\.|(?:\d[ .()+-]*){7,}|\b[\w-]+\.[a-z]{2,}\b|\b\d+\s*\/\s*10\b/i.test(
      copy,
    ) ||
    /\b(?:unisoles?|split[- ]soles?|full[- ]length|traction|grip|lockdown|deadstock claim|wrestle[- ]ready)\b/i.test(copy) ||
    copy.split(/\s+/).length > 35 ||
    copy.length > 320
  )
    return '';
  return copy;
}
