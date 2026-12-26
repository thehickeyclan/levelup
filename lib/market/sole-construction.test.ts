import { describe, it, expect } from 'vitest';
import { COMBAT_SOLE, correctCombatCopy, isCroninCombat, validatedSoleDraft } from './sole-construction';
import { shoeModelAboutFromRow } from './shoe-model-content';
import { enrichmentFromCatalog } from './catalog-listing-enrich';
import { parseAgentResponse } from './parse-agent-response';

const pair = { brand: 'Cronin', model: 'Combat Speed' };
const old =
  'The full-length unisole rubber outsole features well-defined concentric tread pods and a chevron pattern that deliver confident multi-directional grip through scrambles and explosive shots.';
const badCatalog = {
  ...pair,
  sole_description: 'Full-length unisole rubber outsole',
  history_text: old,
};
describe('Combat soles', () => {
  it('corrects the exact old description, preserving wear notes', () => {
    const fixed = correctCombatCopy('Cronin', 'Combat Speed', old + ' 8/10. Small tear.');
    expect(fixed).toContain('split sole');
    expect(fixed).toContain('8/10. Small tear.');
    expect(fixed).not.toMatch(/unisole|grip/i);
    expect(correctCombatCopy('Cronin', 'Combat Speed', fixed)).toBe(fixed);
  });
  it('leaves seller-written text, other brands and custom soles alone', () => {
    expect(
      correctCombatCopy('Cronin', 'Combat Speed', 'Custom full-length unisole rubber outsole.'),
    ).toBe('Custom full-length unisole rubber outsole.');
    expect(correctCombatCopy('Cronin', 'Combat Speed', old, ['sole_swapped'])).toBe(old);
    expect(correctCombatCopy('Adidas', 'Combat Speed', old)).toBe(old);
    expect(isCroninCombat('Cronin', 'Handcrafted 88')).toBe(false);
    expect(isCroninCombat('Cronin Customs', 'Combat')).toBe(true);
  });
  it('corrects the stored spec, history and draft context', () => {
    const about = shoeModelAboutFromRow(badCatalog);
    expect(about?.sole_type).toBe(COMBAT_SOLE);
    expect(about?.history_text).toContain('split sole');
    expect(about?.history_text).not.toMatch(/unisole/);
    expect(enrichmentFromCatalog(badCatalog).sole_description).toBe(COMBAT_SOLE);
    expect(shoeModelAboutFromRow({ ...badCatalog, model: 'Handcrafted 88' })?.sole_type).toBe(
      badCatalog.sole_description,
    );
  });
  it('requires a valid bottom view for new generated claims', () => {
    const claim = 'Split sole with separate heel and forefoot pads.';
    const decoded = parseAgentResponse(
      JSON.stringify({
        has_draft: true,
        draft: { description: claim, outsole_view: 'split', outsole_photo: 3 },
      }),
    );
    const input = {
      ...pair,
      photoCount: 3,
      photo: decoded?.draft?.outsole_photo,
      view: decoded?.draft?.outsole_view,
    };
    expect(validatedSoleDraft(claim, input)).toBe(claim);
    expect(validatedSoleDraft(claim, { ...input, photoCount: 2 })).toBe('');
    expect(validatedSoleDraft(claim, { ...input, view: 'unclear' })).toBe('');
    expect(validatedSoleDraft('Red upper.', { ...input, photoCount: 0 })).toBe('Red upper.');
    expect(validatedSoleDraft(old, { ...input, view: 'continuous' })).toBe('');
    expect(validatedSoleDraft('One-piece outsole.', { ...input, view: 'continuous' })).toBe('');
    expect(
      validatedSoleDraft('One-piece outsole.', { ...input, view: 'continuous', custom: true }),
    ).toBe('One-piece outsole.');
  });
});
