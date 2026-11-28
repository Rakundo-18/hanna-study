/**
 * 問題データの型（docs/data/question-schema.md）。
 * 必須: id / question / answer（C-103）。解説・カテゴリー・タグなどは提供データにある場合のみ存在する（C-104）。
 */

/** 問題文が前提にしている、同じデータセット内の別の問題（例: 問題文中の「(42)」） */
export interface QuestionReference {
  /** 参照先の問題 ID */
  readonly id: string;
  /** 問題文の中での呼び方（例: "(42)"） */
  readonly label: string;
}

export interface Question {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly explanation?: string;
  /**
   * カテゴリー。軸 → 値（例: { 時代: "飛鳥", 分野: "政治" }）。
   * 軸の一覧と並び順はデータセットの categoryAxes。提供データにある軸だけを持つ（ADR-0006）
   */
  readonly categories?: Readonly<Record<string, string>>;
  readonly tags?: readonly string[];
  /** 参照先の問題。学習画面では参照先の問題文と答えを添えて表示する（ADR-0006） */
  readonly references?: readonly QuestionReference[];
  /** 出題・表示には使わない原本の補足情報（例: { 問題文中の年: "607年" }） */
  readonly attributes?: Readonly<Record<string, string>>;
}

/** 問題データセット（data/questions/dataset.json の構造。PROPOSED） */
export interface QuestionDataset {
  readonly datasetId: string;
  readonly version: string;
  readonly source: string;
  /** 開発用サンプルにだけ true を付ける（PROPOSED）。本番データには付けない（C-107） */
  readonly isSample?: boolean;
  /** カテゴリーの軸（表示・選択の順）。categories を持つ問題があれば必須 */
  readonly categoryAxes?: readonly string[];
  readonly questions: readonly Question[];
}
