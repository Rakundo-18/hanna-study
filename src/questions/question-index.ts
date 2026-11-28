import type { Question, QuestionDataset } from '../types/question';

/** 検証済みデータセットを、画面・サービスから引きやすい形にしたもの */
export interface QuestionIndex {
  readonly dataset: QuestionDataset;
  /** 開発用サンプルで動いているか（画面に明示する） */
  readonly isSample: boolean;
  /** データの並び順の問題 ID */
  readonly ids: readonly string[];
  readonly byId: ReadonlyMap<string, Question>;
  /** カテゴリーの軸（categoryAxes の順） → 値（データに現れた順） */
  readonly categoryValues: ReadonlyMap<string, readonly string[]>;
}

export function buildQuestionIndex(dataset: QuestionDataset): QuestionIndex {
  const byId = new Map<string, Question>();
  const values = new Map<string, Set<string>>((dataset.categoryAxes ?? []).map((axis) => [axis, new Set<string>()]));
  for (const question of dataset.questions) {
    byId.set(question.id, question);
    for (const [axis, value] of Object.entries(question.categories ?? {})) {
      values.get(axis)?.add(value);
    }
  }
  return {
    dataset,
    isSample: dataset.isSample === true,
    ids: dataset.questions.map((question) => question.id),
    byId,
    categoryValues: new Map([...values].map(([axis, set]) => [axis, [...set]])),
  };
}
