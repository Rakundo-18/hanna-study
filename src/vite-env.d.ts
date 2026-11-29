/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" なら本番データがあっても開発用サンプルを使う（E2E テスト用） */
  readonly VITE_USE_DEV_SAMPLE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** vite.config.ts の define で埋め込む */
declare const __APP_VERSION__: string;
declare const __BUILD_TIME__: string;
