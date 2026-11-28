import { describe, expect, it } from 'vitest';
import { algorithmConfig as config } from '../../../src/algorithms/config';
import { compareAnswersChronologically, isConfidentError, rebuildStates, reduceState } from '../../../src/algorithms/state';
import type { AnswerRecord, Confidence, QuestionState } from '../../../src/types/learning';

let counter = 0;
/** JST（-540）の回答記録 */
function record(
  questionId: string,
  isCorrect: boolean,
  confidence: Confidence,
  answeredAt: string,
  position = counter,
  sessionId = 's-1',
): AnswerRecord {
  counter += 1;
  return {
    id: `answer-${counter}`,
    questionId,
    isCorrect,
    confidence,
    answeredAt,
    sessionId,
    attemptKey: `${sessionId}:${position}`,
    position,
    mode: 'mix',
    datasetVersion: 'v1',
    timezoneOffsetMin: -540,
  };
}

function fold(answers: readonly AnswerRecord[]): QuestionState {
  let state: QuestionState | undefined;
  for (const answer of answers) state = reduceState(state, answer, config);
  if (state === undefined) throw new Error('回答がありません');
  return state;
}

describe('reduceState', () => {
  it('最初の回答（正解・自信あり）で状態を作る', () => {
    // 2026-11-28 10:00 JST
    const state = reduceState(undefined, record('q-1', true, 'high', '2026-11-28T01:00:00.000Z'), config);
    expect(state).toMatchObject({
      questionId: 'q-1',
      attempts: 1,
      correctCount: 1,
      correctStreak: 1,
      lapses: 0,
      confidentErrors: 0,
      firstAnsweredAt: '2026-11-28T01:00:00.000Z',
      lastAnsweredAt: '2026-11-28T01:00:00.000Z',
      reps: 1,
      intervalDays: 1,
      // 翌学習日（11-29）の 4:00 JST
      dueAt: '2026-11-28T19:00:00.000Z',
      mastery: 'learning',
      paramsVersion: config.paramsVersion,
    });
    expect(state.ease).toBeCloseTo(2.6);
    expect(state.recent).toEqual([
      { grade: 5, isCorrect: true, confidence: 'high', answeredAt: '2026-11-28T01:00:00.000Z', studyDate: '2026-11-28' },
    ]);
    expect(state.masteredAt).toBeUndefined();
  });

  it('連続正解は不正解で 0 に戻る。誤答（グレード0〜1）は lapses、自信ありの誤答は確信的誤答として数える', () => {
    const state = fold([
      record('q-1', true, 'high', '2026-11-28T01:00:00.000Z'),
      record('q-1', true, 'unknown', '2026-11-28T02:00:00.000Z'),
      record('q-1', false, 'medium', '2026-11-28T03:00:00.000Z'),
      record('q-1', false, 'high', '2026-11-28T04:00:00.000Z'),
    ]);
    expect(state).toMatchObject({ attempts: 4, correctCount: 2, correctStreak: 0, lapses: 2, confidentErrors: 1, reps: 0, intervalDays: 0 });
    expect(state.recent.map((answer) => answer.grade)).toEqual([0, 1, 2, 5]);
    expect(isConfidentError({ isCorrect: false, confidence: 'high' })).toBe(true);
    expect(isConfidentError({ isCorrect: true, confidence: 'high' })).toBe(false);
  });

  it('直近の回答は weaknessHistoryLimit 件まで、新しい順に残す', () => {
    const answers = Array.from({ length: 12 }, (_, i) =>
      record('q-1', i % 2 === 0, 'medium', `2026-11-${String(10 + i).padStart(2, '0')}T01:00:00.000Z`),
    );
    const state = fold(answers);
    expect(state.recent).toHaveLength(config.selection.weaknessHistoryLimit);
    expect(state.recent[0]?.answeredAt).toBe('2026-11-21T01:00:00.000Z');
  });

  it('習得済みになった日時を記録し、学習中に戻っても残す', () => {
    const mastered = fold([
      record('q-1', true, 'high', '2026-11-27T01:00:00.000Z'),
      record('q-1', true, 'high', '2026-11-27T02:00:00.000Z'),
      record('q-1', true, 'medium', '2026-11-28T01:00:00.000Z'),
    ]);
    expect(mastered).toMatchObject({ mastery: 'mastered', masteredAt: '2026-11-28T01:00:00.000Z' });
    const demoted = reduceState(mastered, record('q-1', false, 'low', '2026-11-29T01:00:00.000Z'), config);
    expect(demoted).toMatchObject({ mastery: 'learning', masteredAt: '2026-11-28T01:00:00.000Z' });
  });

  it('別の問題の状態には畳み込まない', () => {
    const state = reduceState(undefined, record('q-1', true, 'high', '2026-11-28T01:00:00.000Z'), config);
    expect(() => reduceState(state, record('q-2', true, 'high', '2026-11-28T02:00:00.000Z'), config)).toThrow();
  });
});

describe('rebuildStates', () => {
  it('ALG-03: 回答記録を並べ替えて畳み込むと、1件ずつ記録したときと同じ状態になる', () => {
    const answers = [
      record('q-1', true, 'high', '2026-11-20T01:00:00.000Z', 0),
      record('q-2', false, 'high', '2026-11-20T01:01:00.000Z', 1),
      record('q-1', true, 'medium', '2026-11-21T01:02:00.000Z', 2),
      record('q-1', true, 'high', '2026-11-24T01:00:00.000Z', 0, 's-2'),
      record('q-1', true, 'high', '2026-11-30T01:00:00.000Z', 0, 's-3'),
      record('q-2', true, 'low', '2026-11-30T01:01:00.000Z', 1, 's-3'),
    ];
    const incremental = new Map<string, QuestionState>();
    for (const answer of answers) {
      incremental.set(answer.questionId, reduceState(incremental.get(answer.questionId), answer, config));
    }
    const shuffled = [3, 1, 5, 0, 4, 2].map((i) => answers[i] as AnswerRecord);
    expect(rebuildStates(shuffled, config)).toEqual(incremental);
    // 3日以上の間隔には揺らぎが入るが、回答記録から決まるので再計算しても同じ
    expect(rebuildStates(answers, config)).toEqual(rebuildStates(shuffled, config));
  });

  it('同じ日時なら セッション ID → 出題順 の順に並べる', () => {
    const a = record('q-1', true, 'high', '2026-11-28T01:00:00.000Z', 1, 's-1');
    const b = record('q-1', true, 'high', '2026-11-28T01:00:00.000Z', 0, 's-1');
    const c = record('q-1', true, 'high', '2026-11-28T01:00:00.000Z', 0, 's-0');
    expect([a, b, c].sort(compareAnswersChronologically)).toEqual([c, b, a]);
  });

  it('回答記録がなければ空', () => {
    expect(rebuildStates([], config).size).toBe(0);
  });
});
