/**
 * 【暫定・Phase 1 のみ】出題の選び方。
 *
 * Phase 2 で docs/algorithms/question-selection.md の selectQuestions（3モード・優先度・重み付き抽出）に置き換える
 * （docs/development/roadmap.md「Phase 1 補足」）。C-406（優先度に基づく抽出）を満たすのは Phase 2 の実装。
 *
 * 選び方: まだ回答していない問題をデータの順に出し、その後は最終回答日時の古い順に出す。乱数は使わない。
 * 重複は出さない（C-407）。要求数が候補数を超えたら候補数に合わせる（C-409）。
 */
import type { QuestionState, SessionItem } from '../types/learning';

export const INTERIM_SELECTION_STRATEGY = 'interim-v1';

export interface InterimSelectionInput {
  /** 出題範囲内の問題 ID（データの並び順） */
  readonly candidates: readonly string[];
  readonly states: ReadonlyMap<string, QuestionState>;
  readonly count: number;
}

export interface SelectionResult {
  readonly items: readonly SessionItem[];
  readonly requested: number;
  readonly actual: number;
}

export function selectQuestionsInterim({ candidates, states, count }: InterimSelectionInput): SelectionResult {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`出題数は 0 以上の整数にしてください: ${count}`);
  }
  const unique = [...new Set(candidates)];
  const unanswered: SessionItem[] = [];
  const answered: { item: SessionItem; lastAnsweredAt: string; order: number }[] = [];

  unique.forEach((questionId, order) => {
    const state = states.get(questionId);
    if (state === undefined) {
      unanswered.push({ questionId, bucket: 'new' });
    } else {
      answered.push({ item: { questionId }, lastAnsweredAt: state.lastAnsweredAt, order });
    }
  });
  answered.sort((a, b) =>
    a.lastAnsweredAt !== b.lastAnsweredAt ? (a.lastAnsweredAt < b.lastAnsweredAt ? -1 : 1) : a.order - b.order,
  );

  const actual = Math.min(count, unique.length);
  const items = [...unanswered, ...answered.map((entry) => entry.item)].slice(0, actual);
  return { items, requested: count, actual };
}
