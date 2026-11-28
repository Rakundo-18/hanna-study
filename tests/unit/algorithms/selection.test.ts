import { describe, expect, it } from 'vitest';
import { algorithmConfig as config } from '../../../src/algorithms/config';
import { allocate, classifyCandidates, previewSelection, selectQuestions } from '../../../src/algorithms/selection';
import type { Bucket, QuestionState, RecentAnswer, SelectionMode } from '../../../src/types/learning';
import { createSeededRandom } from '../../../src/utils/random';

const NOW = new Date('2026-11-28T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

const good: RecentAnswer = { grade: 5, isCorrect: true, confidence: 'high', answeredAt: ago(2), studyDate: '2026-11-26' };
const bad: RecentAnswer = { grade: 1, isCorrect: false, confidence: 'medium', answeredAt: ago(2), studyDate: '2026-11-26' };

type Kind = Exclude<Bucket, 'new'>;
function makeState(id: string, kind: Kind, overrides: Partial<QuestionState> = {}): QuestionState {
  const base: QuestionState = {
    questionId: id,
    attempts: 3,
    correctCount: 2,
    correctStreak: 1,
    lapses: 0,
    confidentErrors: 0,
    recent: [good],
    firstAnsweredAt: ago(10),
    lastAnsweredAt: ago(2),
    reps: 2,
    ease: 2.5,
    intervalDays: 3,
    dueAt: ago(-1),
    mastery: 'learning',
    paramsVersion: config.paramsVersion,
  };
  const byKind: Record<Kind, Partial<QuestionState>> = {
    weak: { recent: [bad], lapses: 1 },
    due: { dueAt: ago(1) },
    mastered: { mastery: 'mastered' },
    upcoming: {},
  };
  return { ...base, ...byKind[kind], ...overrides };
}

/** バケットごとの問題数を指定して候補と状態を作る（ID は "<バケット>-<番号>"） */
function makePool(sizes: Partial<Record<Bucket, number>>) {
  const candidates: string[] = [];
  const states = new Map<string, QuestionState>();
  for (const [bucket, size] of Object.entries(sizes) as [Bucket, number][]) {
    for (let i = 0; i < size; i += 1) {
      const id = `${bucket}-${i}`;
      candidates.push(id);
      if (bucket !== 'new') states.set(id, makeState(id, bucket));
    }
  }
  return { candidates, states };
}

const PLENTY = { weak: 50, due: 50, new: 50, mastered: 50, upcoming: 50 };

function run(pool: ReturnType<typeof makePool>, mode: SelectionMode, count: number, seed: number, cfg = config) {
  return selectQuestions({ ...pool, mode, count, now: NOW, rng: createSeededRandom(seed), config: cfg });
}

function bucketCounts(items: readonly { bucket: Bucket }[]): Record<Bucket, number> {
  const counts: Record<Bucket, number> = { weak: 0, due: 0, new: 0, mastered: 0, upcoming: 0 };
  for (const item of items) counts[item.bucket] += 1;
  return counts;
}

describe('バケットの分類', () => {
  it('状態ごとに new / weak / due / mastered / upcoming に分ける。苦手かつ期限切れは mix では weak、review では due', () => {
    const states = new Map([
      ['w', makeState('w', 'weak')],
      ['d', makeState('d', 'due')],
      ['m', makeState('m', 'mastered')],
      ['u', makeState('u', 'upcoming')],
      ['wd', makeState('wd', 'weak', { dueAt: ago(1) })],
      ['md', makeState('md', 'mastered', { dueAt: ago(1) })],
    ]);
    const buckets = (mode: SelectionMode) =>
      Object.fromEntries(classifyCandidates(['n', 'w', 'd', 'm', 'u', 'wd', 'md'], states, mode, NOW, config).map((c) => [c.id, c.bucket]));
    expect(buckets('mix')).toEqual({ n: 'new', w: 'weak', d: 'due', m: 'mastered', u: 'upcoming', wd: 'weak', md: 'due' });
    expect(buckets('review')).toMatchObject({ wd: 'due', md: 'due', w: 'weak' });
  });
});

describe('枠の配分（allocate）', () => {
  const full = { weak: 99, due: 99, new: 99, mastered: 99, upcoming: 99 };
  it('割合どおりに配り、端数は割合の大きいバケットへ', () => {
    expect(allocate(full, config.selection.modes.mix.quotas, 20).slots).toEqual({ weak: 7, due: 6, new: 4, mastered: 2, upcoming: 1 });
    expect(allocate(full, config.selection.modes.mix.quotas, 10).slots).toEqual({ weak: 4, due: 3, new: 2, mastered: 1, upcoming: 0 });
    expect(allocate(full, config.selection.modes.weak.quotas, 20).slots).toEqual({ weak: 14, due: 3, new: 2, mastered: 1, upcoming: 0 });
    expect(allocate(full, config.selection.modes.review.quotas, 20).slots).toEqual({ weak: 1, due: 16, new: 2, mastered: 1, upcoming: 0 });
  });

  it('ALG-14: 問題が足りないバケットの枠は、ほかのバケットに割合の比で配り直す', () => {
    const result = allocate({ ...full, weak: 2 }, config.selection.modes.mix.quotas, 20);
    expect(result).toEqual({ slots: { weak: 2, due: 9, new: 6, mastered: 2, upcoming: 1 }, fallback: 0 });
  });

  it('割合のあるバケットが空なら、残りは全候補からの抽出に回す', () => {
    const result = allocate({ weak: 0, due: 0, new: 0, mastered: 0, upcoming: 10 }, config.selection.modes.weak.quotas, 5);
    expect(result).toEqual({ slots: { weak: 0, due: 0, new: 0, mastered: 0, upcoming: 0 }, fallback: 5 });
  });
});

describe('selectQuestions', () => {
  it('ALG-07: mix は各バケットの割合どおり（苦手・復習時期・未学習・習得済みを混ぜる）', () => {
    const pool = makePool(PLENTY);
    for (let seed = 1; seed <= 200; seed += 1) {
      expect(bucketCounts(run(pool, 'mix', 20, seed).items)).toEqual({ weak: 7, due: 6, new: 4, mastered: 2, upcoming: 1 });
    }
  });

  it('ALG-08: weak は苦手が中心だが、ほかのバケットも出る', () => {
    const counts = bucketCounts(run(makePool(PLENTY), 'weak', 20, 7).items);
    expect(counts).toEqual({ weak: 14, due: 3, new: 2, mastered: 1, upcoming: 0 });
  });

  it('ALG-09: review は期限切れが中心で、期限を大きく過ぎた問題ほど選ばれやすい', () => {
    expect(bucketCounts(run(makePool(PLENTY), 'review', 20, 3).items)).toMatchObject({ due: 16 });
    const states = new Map<string, QuestionState>();
    const candidates: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      for (const [group, elapsed] of [['slight', 1.2], ['far', 4.5]] as const) {
        const id = `${group}-${i}`;
        candidates.push(id);
        states.set(id, makeState(id, 'due', { intervalDays: 1, lastAnsweredAt: ago(elapsed), dueAt: ago(elapsed - 1) }));
      }
    }
    let far = 0;
    let total = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      for (const item of run({ candidates, states }, 'review', 4, seed).items) {
        total += 1;
        if (item.questionId.startsWith('far')) far += 1;
      }
    }
    expect(far / total).toBeGreaterThan(0.8);
  });

  it('苦手のバケットでは、苦手度の高い問題ほど選ばれやすい', () => {
    const states = new Map<string, QuestionState>();
    const candidates: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const high = `high-${i}`;
      const low = `low-${i}`;
      candidates.push(high, low);
      states.set(high, makeState(high, 'weak', { recent: [{ ...bad, grade: 0, confidence: 'high' }], lapses: 4 }));
      states.set(low, makeState(low, 'weak', { recent: [{ ...good, grade: 3, confidence: 'low' }], lapses: 0 }));
    }
    let high = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      high += run({ candidates, states }, 'weak', 4, seed).items.filter((item) => item.questionId.startsWith('high')).length;
    }
    expect(high / (300 * 4)).toBeGreaterThan(0.6);
  });

  it('ALG-10: 全問が未学習でも出題できる。未学習の問題も出る', () => {
    const result = run(makePool({ new: 30 }), 'mix', 10, 1);
    expect(result.items).toHaveLength(10);
    expect(result.items.every((item) => item.bucket === 'new')).toBe(true);
    for (const mode of ['mix', 'weak', 'review'] as const) {
      expect(bucketCounts(run(makePool(PLENTY), mode, 20, 1).items).new).toBeGreaterThan(0);
    }
  });

  it('ALG-11: 習得済みの問題を完全には除外しない', () => {
    for (const mode of ['mix', 'weak', 'review'] as const) {
      expect(bucketCounts(run(makePool(PLENTY), mode, 20, 2).items).mastered).toBeGreaterThan(0);
    }
  });

  it('ALG-12: 結果に重複がない（候補に重複があっても）', () => {
    const pool = makePool({ weak: 5, due: 5, new: 5 });
    for (let seed = 1; seed <= 100; seed += 1) {
      const ids = run({ ...pool, candidates: [...pool.candidates, ...pool.candidates] }, 'mix', 15, seed).items.map((item) => item.questionId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(15);
    }
  });

  it('ALG-13: 候補数が出題数より少なければ候補数に合わせる。候補0件なら空。出題数が不正なら例外', () => {
    expect(run(makePool({ weak: 2, new: 1 }), 'mix', 20, 1)).toMatchObject({ requested: 20, actual: 3 });
    expect(run(makePool({}), 'mix', 20, 1)).toEqual({ items: [], requested: 20, actual: 0 });
    expect(() => run(makePool(PLENTY), 'mix', -1, 1)).toThrow(RangeError);
  });

  it('割合のないバケットしか残っていなくても、出題数を満たす（weak モードで学習中の問題だけ）', () => {
    const result = run(makePool({ upcoming: 10 }), 'weak', 5, 1);
    expect(result.items).toHaveLength(5);
    expect(bucketCounts(result.items).upcoming).toBe(5);
  });

  it('ALG-15: 同じ乱数の種なら同じ結果、違う種なら違う結果', () => {
    const pool = makePool(PLENTY);
    expect(run(pool, 'mix', 20, 42)).toEqual(run(pool, 'mix', 20, 42));
    expect(run(pool, 'mix', 20, 42).items).not.toEqual(run(pool, 'mix', 20, 43).items);
  });

  it('先頭3問のうち少なくとも1問は、苦手・未学習以外（取り組みやすい問題）にする', () => {
    const pool = makePool(PLENTY);
    for (let seed = 1; seed <= 200; seed += 1) {
      const first = run(pool, 'weak', 20, seed).items.slice(0, config.selection.easyStartWindow);
      expect(first.some((item) => item.bucket !== 'weak' && item.bucket !== 'new')).toBe(true);
    }
  });

  it('未学習の問題の選び方を「データの順」にもできる（U-02 の選択肢）', () => {
    const cfg = { ...config, selection: { ...config.selection, newQuestionOrder: 'dataOrder' as const } };
    const ids = run(makePool({ new: 30 }), 'mix', 5, 9, cfg).items.map((item) => item.questionId);
    expect(new Set(ids)).toEqual(new Set(['new-0', 'new-1', 'new-2', 'new-3', 'new-4']));
  });

  it('出題設定画面の見積もりは、実際の出題の内訳と一致する', () => {
    const pool = makePool({ weak: 3, due: 10, new: 10, mastered: 10, upcoming: 10 });
    const preview = previewSelection({ ...pool, mode: 'mix', count: 20, now: NOW, config });
    expect(preview).toMatchObject({ requested: 20, actual: 20, fallback: 0 });
    expect(bucketCounts(run(pool, 'mix', 20, 5).items)).toEqual(preview.planned);
  });

  it('ALG-16: 5,000問から 100 問を 100ms 未満で選ぶ', () => {
    const pool = makePool({ weak: 1000, due: 1000, new: 1000, mastered: 1000, upcoming: 1000 });
    // 暖機（JIT）してから5回測り、最小値で判定する（ほかの処理と並行して動くときのぶれを除くため）
    for (let seed = 1; seed <= 3; seed += 1) run(pool, 'mix', 100, seed);
    const times: number[] = [];
    for (let seed = 10; seed < 15; seed += 1) {
      const start = performance.now();
      expect(run(pool, 'mix', 100, seed).items).toHaveLength(100);
      times.push(performance.now() - start);
    }
    expect(Math.min(...times)).toBeLessThan(100);
  });
});
