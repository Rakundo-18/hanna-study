/**
 * DB スキーマの移行処理。配列の i 番目が「版 i → 版 i+1」の移行。
 *
 * - 既存ストアを削除・作り直す移行は書かない（データ退避の手順と ADR がある場合を除く）
 * - 移行を追加したら tests/integration/database.test.ts に「旧版のデータを新版で読める」テストを追加する
 * - 版の履歴は docs/architecture/data-architecture.md に記録する
 */
import type { IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';
import type { OneQuestionDBSchema } from './schema';

type UpgradeTransaction = IDBPTransaction<
  OneQuestionDBSchema,
  ArrayLike<StoreNames<OneQuestionDBSchema>>,
  'versionchange'
>;

type Migration = (db: IDBPDatabase<OneQuestionDBSchema>, tx: UpgradeTransaction) => void;

export const migrations: readonly Migration[] = [
  // 版 0 → 1: 初版（2026-11-28）
  (db) => {
    const answers = db.createObjectStore('answers', { keyPath: 'id' });
    answers.createIndex('questionId', 'questionId');
    answers.createIndex('sessionId', 'sessionId');
    answers.createIndex('answeredAt', 'answeredAt');
    answers.createIndex('attemptKey', 'attemptKey', { unique: true });

    const states = db.createObjectStore('questionStates', { keyPath: 'questionId' });
    states.createIndex('mastery', 'mastery');
    states.createIndex('dueAt', 'dueAt');

    const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
    sessions.createIndex('startedAt', 'startedAt');
    sessions.createIndex('status', 'status');

    db.createObjectStore('settings', { keyPath: 'key' });
    db.createObjectStore('meta', { keyPath: 'key' });
  },
];

export const DB_VERSION = migrations.length;

export function runMigrations(
  db: IDBPDatabase<OneQuestionDBSchema>,
  oldVersion: number,
  newVersion: number,
  tx: UpgradeTransaction,
): void {
  for (let version = oldVersion; version < newVersion; version += 1) {
    const migrate = migrations[version];
    if (migrate === undefined) {
      throw new Error(`DB の版 ${version} → ${version + 1} の移行処理がありません`);
    }
    migrate(db, tx);
  }
}
