import { describe, expect, it } from 'vitest';
import { selectQuestionsInterim } from '../../../src/algorithms/interim-selection';
import type { QuestionState } from '../../../src/types/learning';

function state(questionId: string, lastAnsweredAt: string): QuestionState {
  return {
    questionId,
    attempts: 1,
    correctCount: 1,
    correctStreak: 1,
    confidentErrors: 0,
    firstAnsweredAt: lastAnsweredAt,
    lastAnsweredAt,
    mastery: 'learning',
    paramsVersion: 1,
  };
}

const states = new Map([
  ['q-2', state('q-2', '2026-11-28T03:00:00.000Z')],
  ['q-4', state('q-4', '2026-11-28T01:00:00.000Z')],
  ['q-5', state('q-5', '2026-11-28T01:00:00.000Z')],
  ['orphan', state('orphan', '2026-11-01T00:00:00.000Z')],
]);
const candidates = ['q-1', 'q-2', 'q-3', 'q-4', 'q-5'];

describe('selectQuestionsInterim（Phase 1 の暫定の選び方）', () => {
  it('未回答の問題をデータの順に出し、その後は最終回答日時の古い順（同時刻はデータの順）', () => {
    const result = selectQuestionsInterim({ candidates, states, count: 5 });
    expect(result.items).toEqual([
      { questionId: 'q-1', bucket: 'new' },
      { questionId: 'q-3', bucket: 'new' },
      { questionId: 'q-4' },
      { questionId: 'q-5' },
      { questionId: 'q-2' },
    ]);
  });

  it('出題範囲外の問題（削除された問題の状態など）は出さない', () => {
    const result = selectQuestionsInterim({ candidates, states, count: 10 });
    expect(result.items.map((item) => item.questionId)).not.toContain('orphan');
  });

  it('C-409: 出題数が候補数を超えたら候補数に合わせる', () => {
    expect(selectQuestionsInterim({ candidates, states, count: 10 })).toMatchObject({ requested: 10, actual: 5 });
    expect(selectQuestionsInterim({ candidates, states, count: 2 }).items).toHaveLength(2);
  });

  it('C-407: 候補に重複があっても、結果に重複を出さない', () => {
    const result = selectQuestionsInterim({ candidates: ['q-1', 'q-1', 'q-2'], states, count: 10 });
    expect(result.items.map((item) => item.questionId)).toEqual(['q-1', 'q-2']);
    expect(result.actual).toBe(2);
  });

  it('候補が0件なら空。出題数が不正なら例外', () => {
    expect(selectQuestionsInterim({ candidates: [], states, count: 10 })).toEqual({ items: [], requested: 10, actual: 0 });
    expect(selectQuestionsInterim({ candidates, states, count: 0 }).items).toEqual([]);
    expect(() => selectQuestionsInterim({ candidates, states, count: -1 })).toThrow(RangeError);
    expect(() => selectQuestionsInterim({ candidates, states, count: 1.5 })).toThrow(RangeError);
  });
});
