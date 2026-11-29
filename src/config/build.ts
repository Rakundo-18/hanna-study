/**
 * ビルド時に埋め込む情報（vite.config.ts の define）。設定画面に表示する。
 */
export const buildInfo = {
  /** package.json の version */
  appVersion: __APP_VERSION__,
  /** ビルドした日時（ISO 8601） */
  builtAt: __BUILD_TIME__,
} as const;
