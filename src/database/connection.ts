/**
 * DB 接続の管理。IndexedDB はメインスレッドからのみ使う（K-04）。
 *
 * Safari では、アプリがバックグラウンドから戻ったときなどに接続が切れることがある。
 * 切れた接続は捨て、次の操作で開き直す（自動の再試行はしない。失敗はそのまま呼び出し元に返す）。
 */
import { openDB } from 'idb';
import { DB_VERSION, runMigrations } from './migrations';
import type { AppDatabase, OneQuestionDBSchema } from './schema';

export interface ConnectionEvents {
  /** 別のタブが古い版の DB を開いていて、版の更新が待たされている */
  readonly onBlocked?: () => void;
  /** 別のタブで新しい版の DB が開かれたため、この接続を閉じた */
  readonly onVersionChange?: () => void;
  /** ブラウザ側の都合で接続が切れた */
  readonly onTerminated?: () => void;
}

export interface DatabaseConnection {
  readonly name: string;
  get(): Promise<AppDatabase>;
  close(): void;
}

export async function openAppDatabase(name: string, events: ConnectionEvents = {}): Promise<AppDatabase> {
  return openDB<OneQuestionDBSchema>(name, DB_VERSION, {
    upgrade(db, oldVersion, newVersion, tx) {
      runMigrations(db, oldVersion, newVersion ?? DB_VERSION, tx);
    },
    blocked() {
      events.onBlocked?.();
    },
    blocking(_currentVersion, _blockedVersion, event) {
      (event.target as IDBDatabase).close();
      events.onVersionChange?.();
    },
    terminated() {
      events.onTerminated?.();
    },
  });
}

/** 必要になった時点で開き、切れていたら開き直す接続 */
export function createDatabaseConnection(name: string, events: ConnectionEvents = {}): DatabaseConnection {
  let current: Promise<AppDatabase> | null = null;

  const open = (): Promise<AppDatabase> => {
    const opening: Promise<AppDatabase> = openAppDatabase(name, {
      ...events,
      onVersionChange: () => {
        if (current === opening) current = null;
        events.onVersionChange?.();
      },
      onTerminated: () => {
        if (current === opening) current = null;
        events.onTerminated?.();
      },
    });
    opening.catch(() => {
      if (current === opening) current = null;
    });
    return opening;
  };

  return {
    name,
    get() {
      current ??= open();
      return current;
    },
    close() {
      const closing = current;
      current = null;
      void closing?.then((db) => db.close()).catch(() => undefined);
    },
  };
}
