/**
 * Service Worker の登録（Phase 4）。起動処理（DB・問題データ）より前に行い、
 * 起動に失敗する版でも修正版を受け取れるようにする。
 * 開発サーバーでは登録しない（vite-plugin-pwa の devOptions は使わない）。
 */
import { createDisabledUpdater, startAppUpdater, type AppUpdater, type ContainerLike } from '../services/app-update';
import { appConfig } from '../config/app';

let updater: AppUpdater | null = null;

export function getAppUpdater(): AppUpdater {
  if (updater !== null) return updater;
  if (!import.meta.env.PROD) {
    updater = createDisabledUpdater('disabled');
    return updater;
  }
  const container: ContainerLike | undefined =
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
  const base = import.meta.env.BASE_URL;
  updater = startAppUpdater({
    container,
    swUrl: `${base}sw.js`,
    scope: base,
    reload: () => window.location.reload(),
    onResume: (callback) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') callback();
      });
    },
    now: () => Date.now(),
    resumeCheckIntervalMs: appConfig.updateCheckIntervalMinutes * 60_000,
  });
  return updater;
}
