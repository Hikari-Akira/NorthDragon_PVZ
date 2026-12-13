import { describe, expect, it } from 'vitest';
import { createSeededRng } from '@/core/rng';

describe('core seeded RNG', () => {
  it('produces identical sequence for identical seed', () => {
    const a = createSeededRng(20261213);
    const b = createSeededRng(20261213);

    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());

    expect(seqA).toEqual(seqB);
  });

  it('produces integers within [min, max)', () => {
    const rng = createSeededRng(42);
    for (let i = 0; i < 100; i++) {
      const val = rng.nextInt(0, 5);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(5);
    }
  });
});
