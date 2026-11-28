import { describe, expect, it } from 'vitest';
import { algorithmConfig as config } from '../../../src/algorithms/config';
import { gradeOf, scoreOf } from '../../../src/algorithms/confidence';
import { unitFromString } from '../../../src/algorithms/hash';
import { forgettingOf, initialSchedule, nextSchedule, type ScheduleState } from '../../../src/algorithms/scheduling';
import { DAY_MS, studyDateOf, studyDayStartMs } from '../../../src/algorithms/study-day';

const JST = -540;
const T = Date.parse('2026-11-28T01:00:00.000Z'); // 2026-11-28 10:00 JST

describe('confidence-model', () => {
  it('ALG-01: 正誤 × 自信度 → グレードが表どおり', () => {
    expect(gradeOf(true, 'high', config)).toBe(5);
    expect(gradeOf(true, 'medium', config)).toBe(4);
    expect(gradeOf(true, 'low', config)).toBe(3);
    expect(gradeOf(true, 'unknown', config)).toBe(2);
    expect(gradeOf(false, 'unknown', config)).toBe(1);
    expect(gradeOf(false, 'low', config)).toBe(1);
    expect(gradeOf(false, 'medium', config)).toBe(1);
    expect(gradeOf(false, 'high', config)).toBe(0);
    expect([5, 4, 3, 2, 1, 0].map((grade) => scoreOf(grade, config))).toEqual([1, 0.8, 0.6, 0.4, 0.2, 0]);
  });
});

describe('学習日（U-10 の提案: 午前4時区切り）', () => {
  it('ローカル時刻の 4 時より前は前日の学習日になる', () => {
    expect(studyDateOf(T, JST, 4)).toBe('2026-11-28');
    expect(studyDateOf(Date.parse('2026-11-28T18:59:59.000Z'), JST, 4)).toBe('2026-11-28'); // 11-29 03:59 JST
    expect(studyDateOf(Date.parse('2026-11-28T19:00:00.000Z'), JST, 4)).toBe('2026-11-29'); // 11-29 04:00 JST
    expect(studyDateOf(Date.parse('2026-11-28T03:59:00.000Z'), 0, 4)).toBe('2026-11-27'); // UTC
  });

  it('学習日の始まりは、その日のローカル時刻 4 時', () => {
    expect(new Date(studyDayStartMs(T, JST, 4)).toISOString()).toBe('2026-11-27T19:00:00.000Z');
    expect(new Date(studyDayStartMs(Date.parse('2026-11-28T18:00:00.000Z'), JST, 4)).toISOString()).toBe('2026-11-27T19:00:00.000Z');
  });
});

describe('forgetting-model', () => {
  const at = (reps: number, intervalDays: number, ease = 2.5, lapses = 0): ScheduleState => ({ reps, ease, intervalDays, lapses });
  const next = (prev: ScheduleState, grade: number, fuzz = 0.5) => nextSchedule(prev, grade, T, JST, fuzz, config);

  it('ALG-02: グレード 5・4 は 1日 → 3日 → 前回間隔 × 易しさ係数（更新前の値）', () => {
    const first = next(initialSchedule(config), 5);
    expect(first).toMatchObject({ reps: 1, intervalDays: 1, lapses: 0, dueAt: '2026-11-28T19:00:00.000Z' });
    expect(first.ease).toBeCloseTo(2.6);
    expect(next(at(1, 1), 4)).toMatchObject({ reps: 2, intervalDays: 3 });
    expect(next(at(1, 1), 4).ease).toBeCloseTo(2.5);
    const third = next(at(2, 3, 2.5), 5);
    expect(third.reps).toBe(3);
    expect(third.intervalDays).toBeCloseTo(7.5);
    expect(third.ease).toBeCloseTo(2.6);
  });

  it('ALG-02: グレード 3（低自信の正解）は間隔を 1.2 倍（最低1日）、段階はそのまま', () => {
    const result = next(at(2, 5), 3);
    expect(result.reps).toBe(2);
    expect(result.intervalDays).toBeCloseTo(6);
    expect(result.ease).toBeCloseTo(2.36);
    expect(next(initialSchedule(config), 3).intervalDays).toBe(1);
  });

  it('ALG-02: グレード 2 は 1日に戻す。グレード 1・0 は 0日（次のセッションで対象）で誤答を数える', () => {
    expect(next(at(3, 20), 2)).toMatchObject({ reps: 0, intervalDays: 1, lapses: 0 });
    expect(next(at(3, 20), 2).ease).toBeCloseTo(2.18);
    const lapse = next(at(3, 20, 2.5, 1), 1);
    expect(lapse).toMatchObject({ reps: 0, intervalDays: 0, lapses: 2 });
    expect(lapse.ease).toBeCloseTo(1.96);
    // 間隔 0 日 → 今の学習日の始まり（＝すでに期限）
    expect(Date.parse(lapse.dueAt)).toBeLessThanOrEqual(T);
    expect(next(at(3, 20, 2.5), 0).ease).toBeCloseTo(1.7);
  });

  it('易しさ係数は 1.3〜3.0、間隔は最大 180日', () => {
    expect(next(at(0, 0, 1.3), 0).ease).toBe(1.3);
    expect(next(at(5, 30, 3.0), 5).ease).toBe(3.0);
    expect(next(at(9, 100, 3.0), 5, 1).intervalDays).toBe(180);
  });

  it('3日以上の間隔には ±5% の揺らぎを入れる。3日未満には入れない', () => {
    expect(next(at(2, 10, 2), 5, 0).intervalDays).toBeCloseTo(19);
    expect(next(at(2, 10, 2), 5, 0.999999).intervalDays).toBeCloseTo(21, 3);
    expect(next(at(0, 0), 5, 0).intervalDays).toBe(1);
    // 揺らぎの値は回答記録の ID から決まる（同じ ID → 同じ値、0 以上 1 未満）
    expect(unitFromString('answer-1')).toBe(unitFromString('answer-1'));
    for (const id of ['a', 'b', 'answer-1', '6b0f3c1e-0000-4000-8000-000000000000']) {
      expect(unitFromString(id)).toBeGreaterThanOrEqual(0);
      expect(unitFromString(id)).toBeLessThan(1);
    }
  });

  it('忘れかけ度: 復習予定の間隔ちょうどで想起確率 0.9、間隔 0 日は 0.5 日として扱う', () => {
    const lastAnsweredAt = new Date(T).toISOString();
    const onTime = forgettingOf({ lastAnsweredAt, intervalDays: 4 }, T + 4 * DAY_MS, config);
    expect(onTime.retention).toBeCloseTo(0.9);
    expect(onTime.forgetting).toBeCloseTo(0.1);
    expect(onTime.overdueRatio).toBeCloseTo(1);
    expect(forgettingOf({ lastAnsweredAt, intervalDays: 4 }, T, config).forgetting).toBe(0);
    expect(forgettingOf({ lastAnsweredAt, intervalDays: 0 }, T + DAY_MS, config).overdueRatio).toBeCloseTo(2);
  });
});
