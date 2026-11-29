/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { FAVICON_SVG, ICONS, THEME, splashAssets } from './scripts/lib/pwa-assets.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * 配信先のパス（U-15）。ルート以外に置く場合だけ `APP_BASE=/onequestion/ npm run build` のように指定する。
 * 画面遷移はハッシュ（#/...）なので、配信先でのパスの書き換え設定は要らない。
 */
const base = process.env.APP_BASE ?? '/';

/** iPadOS 向けの <link>/<meta>（manifest だけでは足りないもの） */
function appleWebAppTags(): Plugin {
  return {
    name: 'onequestion:apple-web-app',
    transformIndexHtml() {
      const apple = ICONS.find((icon) => icon.purpose === 'apple');
      return [
        { tag: 'link', attrs: { rel: 'icon', type: 'image/svg+xml', href: `${base}${FAVICON_SVG}` }, injectTo: 'head' },
        ...(apple === undefined ? [] : [{ tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${base}${apple.file}` }, injectTo: 'head' as const }]),
        { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'OneQuestion' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'default' }, injectTo: 'head' },
        // 起動画面（U-18 の提案: iPad の機種・向きごとの画像）
        ...splashAssets().map((splash) => ({
          tag: 'link',
          attrs: { rel: 'apple-touch-startup-image', href: `${base}${splash.file}`, media: splash.media },
          injectTo: 'head' as const,
        })),
      ];
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    tailwindcss(),
    appleWebAppTags(),
    VitePWA({
      // 新しい版は待機させ、ユーザーが「更新する」を押したときだけ適用する（学習中に再読み込みしない）
      registerType: 'prompt',
      // 登録は src/app/pwa.ts で自前で行う（workbox-window を実行時に読み込まない）
      injectRegister: false,
      // 開発サーバーでは Service Worker を使わない
      devOptions: { enabled: false },
      // アイコンは下の globPatterns で入れる（二重に入れない）
      includeManifestIcons: false,
      manifest: {
        name: 'OneQuestion',
        short_name: 'OneQuestion',
        description: '一問一答・適応型学習',
        lang: 'ja',
        id: base,
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: THEME.paper,
        theme_color: THEME.paper,
        icons: ICONS.filter((icon) => icon.purpose !== 'apple').map((icon) => ({
          src: icon.file,
          sizes: `${icon.size}x${icon.size}`,
          type: 'image/png',
          purpose: icon.purpose,
        })),
      },
      workbox: {
        // アプリ本体（問題データは JS に含まれる）とアイコンをプリキャッシュする。
        // 起動画面の画像は iPadOS がホーム画面に追加するときに取得するので、キャッシュしない
        globPatterns: ['**/*.{js,css,html,svg}', 'icons/*.png'],
        globIgnores: ['splash/**'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        // 問題データが増えても本体がキャッシュから漏れないように（超えたらビルドを失敗させて気づく）
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  build: {
    // Tailwind CSS v4 の動作条件（Safari 16.4+ など）に合わせる。対応 OS の下限は U-07。
    target: ['es2022', 'safari16.4', 'chrome111', 'firefox128', 'edge111'],
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    // テストの日時は日本時間で書いている。CI（UTC）でも同じ結果になるよう、時差を固定する
    env: { TZ: 'Asia/Tokyo' },
  },
});
