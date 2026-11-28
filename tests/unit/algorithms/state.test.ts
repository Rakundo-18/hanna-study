import { describe, expect, it } from 'vitest';
import type { AlgorithmConfig } from '../../../src/algorithms/config';
import {
  compareAnswersChronologically,
  isConfidentError,
  rebuildStates,
  reduceState,
  type AnswerFact,
} from '../../../src/algorithms/state';
import type { AnswerRecord, Confidence, QuestionState } from '../../../src/types/learning';

const config: AlgorithmConfig = { paramsVersion: 1 };

function fact(isCorrect: boolean, confidence: Confidence, answeredAt: string, questionId = 'q-1'): AnswerFact {
  return { questionId, isCorrect, confidence, answeredAt };
}

function record(
  questionId: string,
  isCorrect: boolean,
  confidence: Confidence,
  answeredAt: string,
  position: number,
  sessionId = 's-1',
): AnswerRecord {
  return {
    id: `${sessionId}-${position}`,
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

describe('reduceState（Phase 1: 回数の集計）', () => {
  it('最初の回答で状態を作る', () => {
    expect(reduceState(undefined, fact(true, 'low', '2026-11-28T01:00:00.000Z'), config)).toEqual({
      questionId: 'q-1',
      attempts: 1,
      correctCount: 1,
      correctStreak: 1,
      confidentErrors: 0,
      firstAnsweredAt: '2026-11-28T01:00:00.000Z',
      lastAnsweredAt: '2026-11-28T01:00:00.000Z',
      mastery: 'learning',
      paramsVersion: 1,
    } satisfies QuestionState);
  });

  it('連続正解は不正解で 0 に戻り、正誤と自信度は別々に数える', () => {
    let state = reduceState(undefined, fact(true, 'high', '2026-11-28T01:00:00.000Z'), config);
    state = reduceState(state, fact(true, 'unknown', '2026-11-28T02:00:00.000Z'), config);
    expect(state.correctStreak).toBe(2);
    state = reduceState(state, fact(false, 'medium', '2026-11-28T03:00:00.000Z'), config);
    expect(state).toMatchObject({ attempts: 3, correctCount: 2, correctStreak: 0, confidentErrors: 0 });
    expect(state.firstAnsweredAt).toBe('2026-11-28T01:00:00.000Z');
    expect(state.lastAnsweredAt).toBe('2026-11-28T03:00:00.000Z');
  });

  it('確信的誤答（自信ありで不正解）だけを数える', () => {
    expect(isConfidentError({ isCorrect: false, confidence: 'high' })).toBe(true);
    expect(isConfidentError({ isCorrect: false, confidence: 'medium' })).toBe(false);
    expect(isConfidentError({ isCorrect: true, confidence: 'high' })).toBe(false);
    const state = reduceState(undefined, fact(false, 'high', '2026-11-28T01:00:00.000Z'), config);
    expect(state.confidentErrors).toBe(1);
  });

  it('習得済みの判定基準は Phase 2 のため、回答のある問題は学習中になる', () => {
    let state: QuestionState | undefined;
    for (let i = 0; i < 5; i += 1) {
      state = reduceState(state, fact(true, 'high', `2026-11-2${i}T01:00:00.000Z`), config);
    }
    expect(state?.mastery).toBe('learning');
  });

  it('別の問題の状態には畳み込まない', () => {
    const state = reduceState(undefined, fact(true, 'high', '2026-11-28T01:00:00.000Z', 'q-1'), config);
    expect(() => reduceState(state, fact(true, 'high', '2026-11-28T02:00:00.000Z', 'q-2'), config)).toThrow();
  });
});

describe('rebuildStates', () => {
  it('ALG-03（Phase 1 の範囲）: 回答記録を並べ替えて畳み込むと、1件ずつ記録したときと同じ状態になる', () => {
    const answers = [
      record('q-1', true, 'high', '2026-11-28T01:00:00.000Z', 0),
      record('q-2', false, 'high', '2026-11-28T01:01:00.000Z', 1),
      record('q-1', false, 'low', '2026-11-28T01:02:00.000Z', 2),
      record('q-1', true, 'medium', '2026-11-29T01:00:00.000Z', 0, 's-2'),
    ];
    const incremental = new Map<string, QuestionState>();
    for (const answer of answers) {
      incremental.set(answer.questionId, reduceState(incremental.get(answer.questionId), answer, config));
    }
    const shuffled = [answers[3], answers[1], answers[0], answers[2]].filter((a): a is AnswerRecord => a !== undefined);
    expect(rebuildStates(shuffled, config)).toEqual(incremental);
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
