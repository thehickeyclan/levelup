// Only use the current storefront's catalog and public feed. Never promote a
// listing's model, title or seller-entered notes into a brand.
type Pair = { brand?: string | null; status?: string | null };

const clean = (value?: string | null) => value?.trim().replace(/\s+/g, ' ') ?? '';
const key = (value?: string | null) => clean(value).toLowerCase();

export function matchesBrand(brand: string | null | undefined, selection: string) {
  return !selection || selection === 'all' || key(brand) === key(selection);
}

export function brandChoices(catalog: readonly string[], pairs: readonly Pair[]) {
  const names = new Map<string, string>();
  function add(name?: string | null) {
    const id = key(name);
    if (!id || id === 'all' || id === 'other' || names.has(id)) return;
    names.set(id, clean(name));
  }
  catalog.forEach(add);
  for (const pair of pairs) {
    if (pair.status == null || pair.status === 'active') add(pair.brand);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

export function catalogBrand(name: string, options: readonly string[]) {
  return options.find((option) => key(option) === key(name)) ?? 'Other';
}
