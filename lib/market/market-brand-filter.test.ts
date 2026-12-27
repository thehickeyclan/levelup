import { describe, expect, it } from 'vitest';
import { brandChoices, matchesBrand } from '@/apps/mobile/lib/market-brand-filter';
import { resolveListingBrand } from './market-brand-catalog';

const catalog = {
  sellerBrands: ['Asics', 'RUDIS', 'New Brand', 'Other'],
  browseBrands: ['Asics', 'RUDIS', 'New Brand'],
  customBrands: ['New Brand'],
};

describe('Market brand filters on web and iPhone', () => {
  it('picks up a newly posted brand on the next feed without changing the catalog', () => {
    const feed = [{ brand: 'ASICS', status: 'active' }];
    expect(brandChoices(catalog.browseBrands, feed)).not.toContain('Fresh Co.');
    feed.push({ brand: 'Fresh Co.', status: 'active' });
    expect(brandChoices(catalog.sellerBrands, feed)).toEqual(['Asics', 'Fresh Co.', 'New Brand', 'RUDIS']);
    expect(matchesBrand('fresh co.', 'Fresh Co.')).toBe(true);
    expect(matchesBrand('Fresh Co. Kids', 'Fresh Co.')).toBe(false);
  });

  it('includes collection rows without duplicates, placeholders or unpublished pairs', () => {
    const names = brandChoices(catalog.browseBrands, [
      { brand: ' rudis ' }, { brand: 'new   brand' }, { brand: ' OTHER ' }, { brand: ' ' },
      { brand: 'all' }, { brand: 'Private', status: 'draft' }, { brand: 'Past', status: 'sold' },
      { brand: 'Vault Brand' }, { brand: 'vault brand' },
    ]);
    expect(names).toEqual(['Asics', 'New Brand', 'RUDIS', 'Vault Brand']);
    expect(matchesBrand('New  Brand', 'new brand')).toBe(true);
    expect(matchesBrand('Other', 'Other')).toBe(true);
    expect(matchesBrand('Other', 'all')).toBe(true);
    expect(matchesBrand('Other', '')).toBe(true);
  });

  it('preserves approved custom brands and keeps listing writes subject to the seller catalog', () => {
    expect(resolveListingBrand(' new   BRAND ', catalog)).toBe('New Brand');
    expect(resolveListingBrand('unapproved', catalog)).toBe('Other');
  });
});
