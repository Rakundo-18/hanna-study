/**
 * IndexedDB のスキーマ（docs/architecture/data-architecture.md）。
 * ストアやインデックスを変えるときは DB_VERSION を上げ、migrations.ts に移行処理とテストを追加する。
 */
import type { DBSchema, IDBPDatabase } from 'idb';
import type { AnswerRecord, QuestionState, Session, SessionStatus } from '../types/learning';

/** 本番データ用の DB */
export const DB_NAME_MAIN = 'onequestion';
/** 開発用サンプル用の DB。サンプルで練習した履歴が本番の履歴に混ざらないよう分ける（PROPOSED） */
export const DB_NAME_DEV_SAMPLE = 'onequestion-dev-sample';

export interface KeyValueRecord {
  readonly key: string;
  readonly value: unknown;
}

export interface OneQuestionDBSchema extends DBSchema {
  /** 回答記録。正本・追記のみ */
  answers: {
    key: string;
    value: AnswerRecord;
    indexes: { questionId: string; sessionId: string; answeredAt: string; attemptKey: string };
  };
  /** 問題状態。回答記録から再計算できる派生データ */
  questionStates: {
    key: string;
    value: QuestionState;
    indexes: { mastery: string; dueAt: string };
  };
  sessions: {
    key: string;
    value: Session;
    indexes: { startedAt: string; status: SessionStatus };
  };
  settings: {
    key: string;
    value: KeyValueRecord;
  };
  meta: {
    key: string;
    value: KeyValueRecord;
  };
}

export type AppDatabase = IDBPDatabase<OneQuestionDBSchema>;

/** settings ストアのキー */
export const SETTING_KEYS = {
  /** 前回の出題設定（モード・出題数・範囲） */
  lastSelection: 'lastSelection',
} as const;

/** meta ストアのキー */
export const META_KEYS = {
  datasetId: 'datasetId',
  datasetVersion: 'datasetVersion',
  /** 問題状態の計算に使ったパラメータの版 */
  paramsVersion: 'paramsVersion',
} as const;
