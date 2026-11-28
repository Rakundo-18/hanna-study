import { describe, expect, it } from 'vitest';
import { algorithmConfig as config } from '../../../src/algorithms/config';
import { evaluateMastery } from '../../../src/algorithms/mastery';
import { weaknessOf } from '../../../src/algorithms/weakness';
import type { Confidence, RecentAnswer } from '../../../src/types/learning';

const GRADE: Record<string, number> = { 'true:high': 5, 'true:medium': 4, 'true:low': 3, 'true:unknown': 2, 'false:high': 0 };

/** 新しい順の回答。day は学習日 */
function answer(isCorrect: boolean, confidence: Confidence, day = '2026-11-28'): RecentAnswer {
  return {
    grade: GRADE[`${isCorrect}:${confidence}`] ?? 1,
    isCorrect,
    confidence,
    answeredAt: `${day}T01:00:00.000Z`,
    studyDate: day,
  };
}

describe('mastery-model', () => {
  it('ALG-04: 1回の正解では習得済みにならない', () => {
    expect(evaluateMastery([answer(true, 'high')], config)).toBe('learning');
    expect(evaluateMastery([answer(true, 'high', '2026-11-29'), answer(true, 'high')], config)).toBe('learning');
  });

  it('ALG-04: 同じ学習日だけの正解では習得済みにならない', () => {
    expect(evaluateMastery([answer(true, 'high'), answer(true, 'high'), answer(true, 'high')], config)).toBe('learning');
  });

  it('ALG-04: 直近3件が「少し不安」以上の正解・うち2件が「自信あり」・2日以上にまたがると習得済み', () => {
    const recent = [answer(true, 'medium', '2026-11-29'), answer(true, 'high'), answer(true, 'high')];
    expect(evaluateMastery(recent, config)).toBe('mastered');
    // 「自信あり」が1件だけなら学習中
    expect(evaluateMastery([answer(true, 'medium', '2026-11-29'), answer(true, 'medium'), answer(true, 'high')], config)).toBe(
      'learning',
    );
    // 4件目以前の誤答は判定に使わない
    expect(evaluateMastery([...recent, answer(false, 'high', '2026-11-20')], config)).toBe('mastered');
  });

  it('ALG-05: 習得済みでも、誤答や低自信の正解が入ると学習中に戻る', () => {
    const mastered = [answer(true, 'high', '2026-11-29'), answer(true, 'high'), answer(true, 'medium')];
    expect(evaluateMastery(mastered, config)).toBe('mastered');
    expect(evaluateMastery([answer(false, 'medium', '2026-11-30'), ...mastered], config)).toBe('learning');
    expect(evaluateMastery([answer(true, 'low', '2026-11-30'), ...mastered], config)).toBe('learning');
    // 「少し不安」の正解が1回入っただけなら、「自信あり」が2件残る限り習得済みのまま
    expect(evaluateMastery([answer(true, 'medium', '2026-11-30'), ...mastered], config)).toBe('mastered');
  });
});

describe('苦手度 weakness', () => {
  it('ALG-06: 正解・自信なし（低自信の正解）は苦手度 0.4 で苦手候補になる', () => {
    const weakness = weaknessOf({ recent: [answer(true, 'low')], lapses: 0 }, config);
    expect(weakness).toBeCloseTo(0.4);
    expect(weakness).toBeGreaterThanOrEqual(config.selection.weakThreshold);
    expect(weaknessOf({ recent: [answer(true, 'high')], lapses: 0 }, config)).toBe(0);
  });

  it('ALG-06: 確信的誤答（自信ありの不正解）には加点する', () => {
    const plain = weaknessOf({ recent: [answer(true, 'high'), answer(true, 'high'), answer(false, 'medium')], lapses: 1 }, config);
    const confident = weaknessOf({ recent: [answer(true, 'high'), answer(true, 'high'), answer(false, 'high')], lapses: 1 }, config);
    expect(confident).toBeGreaterThan(plain + config.selection.confidentErrorBonus - 0.05);
  });

  it('ALG-06: 誤答の回数が多いほど上がり（上限あり）、古い誤答ほど影響が小さい', () => {
    const recent = [answer(true, 'high'), answer(true, 'high')];
    const few = weaknessOf({ recent, lapses: 1 }, config);
    const many = weaknessOf({ recent, lapses: 10 }, config);
    expect(many - few).toBeCloseTo(config.selection.lapseBonusMax - config.selection.lapseBonusPer);
    const recentError = weaknessOf({ recent: [answer(false, 'medium'), answer(true, 'high'), answer(true, 'high')], lapses: 1 }, config);
    const oldError = weaknessOf({ recent: [answer(true, 'high'), answer(true, 'high'), answer(false, 'medium')], lapses: 1 }, config);
    expect(recentError).toBeGreaterThan(oldError);
    expect(weaknessOf({ recent: [answer(false, 'high')], lapses: 5 }, config)).toBe(1);
  });
});
