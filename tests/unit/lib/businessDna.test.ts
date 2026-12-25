import { describe, expect, it } from 'vitest';
import { businessDna } from '@/app/lib/ai/businessDna';

describe('businessDna', () => {
  it('adds the hair patient notes only for hair loss topics', () => {
    expect(businessDna('Hair PRP in Chennai')).toContain('Hair patients:');
    expect(businessDna('GFC')).toContain('Hair patients:');
    expect(businessDna('Carbon laser facial')).not.toContain('Hair patients:');
    expect(businessDna('Laser hair removal')).not.toContain('Hair patients:');
    expect(businessDna()).not.toContain('Hair patients:');
  });

  it('always carries the claims rules and never a price', () => {
    for (const topic of ['', 'Hair GFC', 'Acne']) {
      expect(businessDna(topic)).toContain('Never:');
      expect(businessDna(topic)).not.toMatch(/₹|Rs\.?\s*\d/);
    }
  });
});
