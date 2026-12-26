import { describe, it, expect } from 'vitest';
import { ConditionAnalysisSchema, conditionGradeForWearState } from './ai/schemas';
import { sanitizeBuyerListingDescription } from './sanitize-listing-description';
import { extractListingConditionRead } from './listing-condition-read';
import { safeShoeDraft } from '../../apps/mobile/lib/shoe-copy';
import { shouldAutoConfirmIdentity } from './catalog-from-listing';
import type { ShoeIdResult } from './shoe-id/schemas';
describe('shoe posting safeguards', () => {
  it.each([{}, { score: true }, { score: 0 }, { score: 12 }, { cosmetic_score: 9 }, { score: 'bad' }])(
    'requires a real wear score for %j',
    (row) => {
      expect(ConditionAnalysisSchema.safeParse(row).success).toBe(false);
    },
  );
  it('does not describe a worn pair as new', () => {
    expect(conditionGradeForWearState('used', ConditionAnalysisSchema.parse({ score: 9 }))).toBe(
      'like_new',
    );
  });
  it('hides synthetic old scores', () => {
    expect(
      extractListingConditionRead(
        {
          market_ai_analysis: {
            condition_summary:
              'AI reviewed the photos but could not return structured details. Review the condition manually before publishing.',
            condition_score: 6,
            condition_grade_suggested: 'good',
            analyzed_at: '2026',
          },
        },
        'used',
      ),
    ).toBeNull();
  });
  it('keeps wear disclosures alongside numeric grades', () => {
    expect(sanitizeBuyerListingDescription('8/10. Small tear by the toe.\nGuild: Historical 6')).toBe(
      '8/10. Small tear by the toe.',
    );
  });
  it('does not confirm from vision alone', () => {
    const result = { catalog_matched: true, confidence: 0.99 } as ShoeIdResult;
    expect(shouldAutoConfirmIdentity({ result, catalogMatchId: null })).toBe(false);
    expect(shouldAutoConfirmIdentity({ result, catalogMatchId: 'match' })).toBe(true);
  });
  it('rejects dates and contact details from generated copy', () => {
    for (const value of ['Vintage 2003 shoes', '@handle', '555-555-0100', 'test.com', 'www.example.org'])
      expect(safeShoeDraft(value)).toBe('');
    expect(safeShoeDraft('Small scuff on the left toe.')).toBe('Small scuff on the left toe.');
  });
});
