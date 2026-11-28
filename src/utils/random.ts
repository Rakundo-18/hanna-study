/**
 * 乱数。アルゴリズムには生成器を引数で渡す（algorithms は Math.random を使わない）。
 * 種を記録しておけば、同じ状態から同じ出題を再現できる。
 */

/** 種付きの乱数生成器（mulberry32）。0 以上 1 未満を返す */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

/** 新しい種（32bit） */
export function createSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
