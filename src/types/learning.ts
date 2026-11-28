/**
 * 学習履歴の型（docs/data/learning-history-schema.md）。
 * AnswerRecord の最低限の項目は CONFIRMED（C-301）。それ以外のフィールドは PROPOSED。
 */

/** 自信度の内部値（C-304）。UI 表示名は features 側で持つ */
export const CONFIDENCE_LEVELS = ['high', 'medium', 'low', 'unknown'] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

/** 出題モード（C-401） */
export type SelectionMode = 'mix' | 'weak' | 'review';

/** 出題時に問題が選ばれた理由（docs/algorithms/question-selection.md） */
export type Bucket = 'new' | 'weak' | 'due' | 'mastered' | 'upcoming';

/** 習得状態（C-501）。'new' はレコードが存在しないことで表す */
export type MasteryState = 'new' | 'learning' | 'mastered';

/** 回答記録。正本・追記のみ（C-302, ADR-0003） */
export interface AnswerRecord {
  readonly id: string;
  readonly questionId: string;
  readonly isCorrect: boolean;
  readonly confidence: Confidence;
  /** 自信度を選んだ（記録した）日時。ISO 8601（UTC） */
  readonly answeredAt: string;
  readonly sessionId: string;
  /** "<sessionId>:<position>"。一意制約で二重記録を防ぐ（C-209） */
  readonly attemptKey: string;
  /** セッション内の出題順（0 始まり） */
  readonly position: number;
  readonly mode: SelectionMode;
  readonly bucket?: Bucket;
  readonly shownAt?: string;
  readonly revealedAt?: string;
  readonly datasetVersion: string;
  /** 回答時の端末のタイムゾーン差（分）。Date#getTimezoneOffset の値（JST は -540） */
  readonly timezoneOffsetMin: number;
}

/**
 * 問題ごとの状態。回答記録から再計算できる派生データ（ADR-0003）。
 * Phase 1 は回数の集計のみ。復習間隔・苦手度・習得判定の項目は Phase 2 で追加する。
 */
export interface QuestionState {
  readonly questionId: string;
  readonly attempts: number;
  readonly correctCount: number;
  /** 連続正解回数（自信度は問わない） */
  readonly correctStreak: number;
  /** 確信的誤答（自信ありで不正解）の回数 */
  readonly confidentErrors: number;
  readonly firstAnsweredAt: string;
  readonly lastAnsweredAt: string;
  readonly mastery: Exclude<MasteryState, 'new'>;
  /** 計算に使ったパラメータの版（src/algorithms/config.ts） */
  readonly paramsVersion: number;
}

export type SessionScope =
  | { readonly type: 'all' }
  | { readonly type: 'categories'; readonly categories: readonly string[] };

export interface SessionItem {
  readonly questionId: string;
  readonly bucket?: Bucket;
}

export type SessionStatus = 'active' | 'completed' | 'abandoned';

/** 学習セッション。正本 */
export interface Session {
  readonly id: string;
  readonly mode: SelectionMode;
  readonly requestedCount: number;
  readonly actualCount: number;
  readonly scope: SessionScope;
  /** 出題順。中断からの再開に使う */
  readonly items: readonly SessionItem[];
  readonly answeredCount: number;
  readonly status: SessionStatus;
  readonly startedAt: string;
  /** 最後に回答（または状態変更）した日時。中断セッションの期限判定に使う（PROPOSED） */
  readonly updatedAt: string;
  readonly endedAt?: string;
  readonly datasetVersion: string;
  readonly paramsVersion: number;
  /** 出題の選び方の識別子（PROPOSED）。Phase 1 は暫定の選び方 'interim-v1' */
  readonly selectionStrategy: string;
}
