import { describe, expect, it } from 'vitest';
import { flowReducer, initialFlowState, type FlowAction, type FlowState } from '../../../src/features/learning/flow';

const T0 = '2026-11-28T01:00:00.000Z';
const T1 = '2026-11-28T01:00:10.000Z';
const T2 = '2026-11-28T01:00:20.000Z';

function run(state: FlowState, ...actions: FlowAction[]): FlowState {
  return actions.reduce(flowReducer, state);
}

describe('学習画面の状態遷移', () => {
  it('問題 → 答えを見る → 正誤 → 自信度 → 保存 → 次の問題', () => {
    let state = initialFlowState(0, T0);
    expect(state.phase).toBe('question');

    state = flowReducer(state, { type: 'reveal', at: T1 });
    expect(state).toMatchObject({ phase: 'revealed', revealedAt: T1, shownAt: T0 });

    state = flowReducer(state, { type: 'judge', isCorrect: false });
    expect(state).toMatchObject({ phase: 'judged', isCorrect: false });

    state = flowReducer(state, { type: 'chooseConfidence', confidence: 'high' });
    expect(state).toMatchObject({ phase: 'saving', confidence: 'high' });

    state = flowReducer(state, { type: 'saveSucceeded', nextPosition: 1, at: T2 });
    expect(state).toEqual(initialFlowState(1, T2));
  });

  it('C-202: 答えを見る前に正誤・自信度を選べない', () => {
    const state = initialFlowState(0, T0);
    expect(run(state, { type: 'judge', isCorrect: true })).toBe(state);
    expect(run(state, { type: 'chooseConfidence', confidence: 'high' })).toBe(state);
  });

  it('LEARN-05: 自信度を選ぶ前に次へ進めない', () => {
    const revealed = run(initialFlowState(0, T0), { type: 'reveal', at: T1 });
    expect(run(revealed, { type: 'chooseConfidence', confidence: 'high' })).toBe(revealed);
    expect(run(revealed, { type: 'saveSucceeded', nextPosition: 1, at: T2 })).toBe(revealed);

    const judged = run(revealed, { type: 'judge', isCorrect: true });
    expect(run(judged, { type: 'saveSucceeded', nextPosition: 1, at: T2 })).toBe(judged);
  });

  it('LEARN-04: 自信度を選ぶ前なら正誤を選び直せる', () => {
    const judged = run(initialFlowState(0, T0), { type: 'reveal', at: T1 }, { type: 'judge', isCorrect: true });
    const rejudged = run(judged, { type: 'rejudge' });
    expect(rejudged).toMatchObject({ phase: 'revealed', isCorrect: null, revealedAt: T1 });
    expect(run(rejudged, { type: 'judge', isCorrect: false })).toMatchObject({ phase: 'judged', isCorrect: false });
  });

  it('LEARN-07: 保存中の操作（自信度の連打・選び直し）は無視する', () => {
    const saving = run(
      initialFlowState(0, T0),
      { type: 'reveal', at: T1 },
      { type: 'judge', isCorrect: true },
      { type: 'chooseConfidence', confidence: 'medium' },
    );
    expect(run(saving, { type: 'chooseConfidence', confidence: 'low' })).toBe(saving);
    expect(run(saving, { type: 'rejudge' })).toBe(saving);
    expect(run(saving, { type: 'reveal', at: T2 })).toBe(saving);
  });

  it('LEARN-09: 保存に失敗したら次へ進まず、エラーを持って評価に戻る。もう一度選べる', () => {
    const saving = run(
      initialFlowState(3, T0),
      { type: 'reveal', at: T1 },
      { type: 'judge', isCorrect: true },
      { type: 'chooseConfidence', confidence: 'high' },
    );
    const failed = flowReducer(saving, { type: 'saveFailed', message: '容量不足' });
    expect(failed).toMatchObject({ phase: 'judged', position: 3, isCorrect: true, confidence: null, error: '容量不足' });

    const retry = flowReducer(failed, { type: 'chooseConfidence', confidence: 'high' });
    expect(retry).toMatchObject({ phase: 'saving', error: null });
  });

  it('答えを見る操作を2回送っても、表示日時は最初のまま', () => {
    const revealed = run(initialFlowState(0, T0), { type: 'reveal', at: T1 });
    expect(run(revealed, { type: 'reveal', at: T2 })).toBe(revealed);
  });
});
