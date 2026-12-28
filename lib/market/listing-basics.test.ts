import { describe, expect, it } from 'vitest';
import { formatListingColorLabel, listingBrowseColorFamilies, effectiveListingColorFamily } from './color-family';
import { pairDescription } from '../../apps/mobile/lib/shoe-wizard';

describe('pair details', () => {
  it.each([null, 'gold', 'yellow'])('shows all listed colors with a stored family of %s', family => {
    const colors = 'Yellow / Pink / Blue';
    expect(formatListingColorLabel(family, colors)).toBe(colors);
    expect(effectiveListingColorFamily(family, colors)).toBe('yellow');
    expect(listingBrowseColorFamilies(family, colors).sort()).toEqual(['blue', 'multi', 'pink', 'yellow']);
  });
  it('keeps actual gold and named colors', () => {
    expect(listingBrowseColorFamilies('gold', 'Black / Gold')).toContain('gold');
    expect(formatListingColorLabel('blue', 'Glacier')).toBe('Glacier');
    expect(formatListingColorLabel('gold', '')).toBe('Gold');
  });
  it('only publishes seller text and chosen wear', () => {
    expect(pairDescription('', '')).toBe('');
    expect(pairDescription(' Worn twice. ', '')).toBe('Worn twice.');
    expect(pairDescription('Custom laces.', 'Toe drag')).toBe('Custom laces.\nWear — Toe drag.');
    expect(pairDescription('', 'Worn soles')).toBe('Wear — Worn soles.');
  });
});
