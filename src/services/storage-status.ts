/**
 * 端末内の保存状態（data-architecture.md「Safari 固有の注意」）。
 *
 * - `navigator.storage.persist()` は iPadOS 17 以降で使えるが、許可はブラウザが決める（false もありうる）。
 *   結果は設定画面に表示する（DEV-07）。
 * - ホーム画面アプリと Safari のタブは保存場所が別。どちらで開いているかを表示する。
 * - React に依存しない。ブラウザの API は引数で受け取る。
 */

export interface StorageManagerLike {
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
}

export interface PlatformEnv {
  /** `navigator.storage`。使えない環境では undefined */
  readonly storage: StorageManagerLike | undefined;
  /** `window.matchMedia(query).matches` */
  readonly matchesMedia: (query: string) => boolean;
  /** iOS の Safari 独自の `navigator.standalone` */
  readonly navigatorStandalone: boolean | undefined;
}

/** 'unsupported' = この環境では確認できない */
export type PersistenceState = 'granted' | 'denied' | 'unsupported';

export interface StorageStatus {
  readonly persistence: PersistenceState;
  /** 使用量と上限（バイト）。取れなければ null */
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
}

export type DisplayMode = 'standalone' | 'browser';

export function browserPlatformEnv(): PlatformEnv {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  return {
    storage: nav?.storage,
    matchesMedia: (query) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    navigatorStandalone: (nav as { standalone?: boolean } | undefined)?.standalone,
  };
}

export function displayModeOf(env: PlatformEnv): DisplayMode {
  if (env.navigatorStandalone === true) return 'standalone';
  if (env.matchesMedia('(display-mode: standalone)') || env.matchesMedia('(display-mode: fullscreen)')) return 'standalone';
  return 'browser';
}

/**
 * 永続化を求める。すでに許可されていれば求め直さない。失敗しても例外は投げない（起動を止めない）。
 */
export async function requestPersistence(env: PlatformEnv): Promise<PersistenceState> {
  const storage = env.storage;
  if (storage?.persist === undefined) return 'unsupported';
  try {
    if (storage.persisted !== undefined && (await storage.persisted())) return 'granted';
    return (await storage.persist()) ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export async function readStorageStatus(env: PlatformEnv): Promise<StorageStatus> {
  const storage = env.storage;
  let persistence: PersistenceState = 'unsupported';
  if (storage?.persisted !== undefined) {
    try {
      persistence = (await storage.persisted()) ? 'granted' : 'denied';
    } catch {
      persistence = 'unsupported';
    }
  }
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  if (storage?.estimate !== undefined) {
    try {
      const estimate = await storage.estimate();
      usageBytes = estimate.usage ?? null;
      quotaBytes = estimate.quota ?? null;
    } catch {
      // 取れなければ表示しない
    }
  }
  return { persistence, usageBytes, quotaBytes };
}

/** 表示用: 1,234,567 → "1.2 MB" */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value).toString()} ${units[unit]}`;
}
