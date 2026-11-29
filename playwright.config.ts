import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // PC の負荷が高いときにも時間切れにならないよう、既定（30秒）より長くする
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // 単体テストと同じく日本時間に固定する（学習日の区切りが時差で変わるため）
    timezoneId: 'Asia/Tokyo',
  },
  projects: [
    { name: 'ipad-portrait', use: { ...devices['iPad Pro 11'] } },
    { name: 'ipad-landscape', use: { ...devices['iPad Pro 11 landscape'] } },
  ],
  webServer: {
    // E2E は本番ビルドを対象にする。問題データは常に開発用サンプルを使う（結果を安定させるため）。
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    env: { VITE_USE_DEV_SAMPLE: 'true' },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
