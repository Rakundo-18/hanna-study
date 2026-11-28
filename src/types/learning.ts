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

/** 問題状態に残す直近の回答（新しい順。苦手度・習得判定に使う） */
export interface RecentAnswer {
  readonly grade: number;
  readonly isCorrect: boolean;
  readonly confidence: Confidence;
  readonly answeredAt: string;
  /** 学習日（端末のローカル時刻、区切りは U-10）。YYYY-MM-DD */
  readonly studyDate: string;
}

/**
 * 問題ごとの状態。回答記録から再計算できる派生データ（ADR-0003）。
 * 計算は src/algorithms/state.ts。項目の意味は docs/data/learning-history-schema.md。
 */
export interface QuestionState {
  readonly questionId: string;
  readonly attempts: number;
  readonly correctCount: number;
  /** 連続正解回数（自信度は問わない） */
  readonly correctStreak: number;
  /** 誤答（グレード 0〜1）の回数 */
  readonly lapses: number;
  /** 確信的誤答（自信ありで不正解）の回数 */
  readonly confidentErrors: number;
  /** 直近の回答（新しい順、最大 selection.weaknessHistoryLimit 件） */
  readonly recent: readonly RecentAnswer[];
  readonly firstAnsweredAt: string;
  readonly lastAnsweredAt: string;
  /** 連続して想起に成功した段階数（forgetting-model.md） */
  readonly reps: number;
  /** 易しさ係数 */
  readonly ease: number;
  /** 現在の復習間隔（日） */
  readonly intervalDays: number;
  /** 復習予定日時（ISO 8601） */
  readonly dueAt: string;
  readonly mastery: Exclude<MasteryState, 'new'>;
  /** 直近で習得済みになった日時（学習中に戻っても残す） */
  readonly masteredAt?: string;
  /** 計算に使ったパラメータの版（src/algorithms/config.ts） */
  readonly paramsVersion: number;
}

/** 出題範囲（C-602）。カテゴリーは1つの軸の中で複数の値を選ぶ（PROPOSED: U-20） */
export type SessionScope =
  | { readonly type: 'all' }
  | {
      readonly type: 'categories';
      readonly axis: string;
      readonly values: readonly string[];
      /** この軸の値がない問題（未分類）も含める（PROPOSED: U-11） */
      readonly includeUncategorized?: boolean;
    };

/** 出題設定（前回の設定として settings ストアに保存する） */
export interface SelectionSettings {
  readonly mode: SelectionMode;
  readonly count: number;
  readonly scope: SessionScope;
}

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
  /** 出題の選び方の識別子（PROPOSED）。Phase 1 は暫定の 'interim-v1'、Phase 2 は 'bucket-weighted-v1' */
  readonly selectionStrategy: string;
  /** 出題の抽出に使った乱数の種（同じ状態・同じ種なら同じ出題になる。PROPOSED） */
  readonly selectionSeed?: number;
}
