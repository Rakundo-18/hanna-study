import { describe, expect, it } from 'vitest';
import {
  displayModeOf,
  formatBytes,
  readStorageStatus,
  requestPersistence,
  type PlatformEnv,
  type StorageManagerLike,
} from '../../../src/services/storage-status';

function env(storage: StorageManagerLike | undefined, options: Partial<PlatformEnv> = {}): PlatformEnv {
  return { storage, matchesMedia: () => false, navigatorStandalone: undefined, ...options };
}

describe('保存状態（PWA-04, PWA-05）', () => {
  it('すでに保護されていれば persist を呼び直さない', async () => {
    let persistCalls = 0;
    const storage: StorageManagerLike = {
      persisted: async () => true,
      persist: async () => {
        persistCalls += 1;
        return true;
      },
    };
    expect(await requestPersistence(env(storage))).toBe('granted');
    expect(persistCalls).toBe(0);
  });

  it('persist の結果（許可・不許可）をそのまま返す。使えない・失敗は unsupported', async () => {
    expect(await requestPersistence(env({ persisted: async () => false, persist: async () => true }))).toBe('granted');
    expect(await requestPersistence(env({ persisted: async () => false, persist: async () => false }))).toBe('denied');
    expect(await requestPersistence(env(undefined))).toBe('unsupported');
    expect(await requestPersistence(env({ persist: async () => Promise.reject(new Error('x')) }))).toBe('unsupported');
  });

  it('保護の状態と使用量を読む。取れない値は null', async () => {
    expect(
      await readStorageStatus(env({ persisted: async () => false, estimate: async () => ({ usage: 2048, quota: 10_000_000 }) })),
    ).toEqual({ persistence: 'denied', usageBytes: 2048, quotaBytes: 10_000_000 });
    expect(await readStorageStatus(env(undefined))).toEqual({ persistence: 'unsupported', usageBytes: null, quotaBytes: null });
    expect(
      await readStorageStatus(env({ persisted: async () => true, estimate: async () => Promise.reject(new Error('x')) })),
    ).toEqual({ persistence: 'granted', usageBytes: null, quotaBytes: null });
  });

  it('ホーム画面アプリかどうか: navigator.standalone または display-mode', () => {
    expect(displayModeOf(env(undefined, { navigatorStandalone: true }))).toBe('standalone');
    expect(displayModeOf(env(undefined, { matchesMedia: (q) => q === '(display-mode: standalone)' }))).toBe('standalone');
    expect(displayModeOf(env(undefined, { navigatorStandalone: false }))).toBe('browser');
  });

  it('容量の表示', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25 MB');
    expect(formatBytes(3.2 * 1024 ** 3)).toBe('3.2 GB');
  });
});
