export interface SeededRng {
  next(): number;
  nextInt(minInclusive: number, maxExclusive: number): number;
  getState(): number;
}

/**
 * Deterministic Mulberry32 PRNG for reproducible simulation runs.
 */
export function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function nextInt(minInclusive: number, maxExclusive: number): number {
    if (maxExclusive <= minInclusive) {
      return minInclusive;
    }
    return minInclusive + Math.floor(next() * (maxExclusive - minInclusive));
  }

  function getState(): number {
    return state >>> 0;
  }

  return { next, nextInt, getState };
}
