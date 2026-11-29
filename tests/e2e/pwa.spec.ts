/**
 * PWA の E2E（Phase 4）。testing/test-cases.md の PWA-*。
 * Playwright の WebKit は Safari そのものではない。ホーム画面への追加・起動画面・永続化の許可は実機で確認する（DEV-*）。
 */
import { expect, test, type Page } from '@playwright/test';
import { answerCurrent, sample, startLearning, storedAnswers } from './helpers';

/** Service Worker が有効になり、このページを制御するまで待つ */
async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // 初めての導入では、再読み込みしたページから制御される
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 20_000 })
    .toBe(true);
}

test('PWA-07: manifest・アイコン・iPad 用の起動画面の指定がある', async ({ page, request }) => {
  await page.goto('/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).not.toBeNull();
  const manifest = (await (await request.get(manifestHref!)).json()) as {
    display: string;
    lang: string;
    icons: Array<{ src: string; sizes: string; purpose: string }>;
  };
  expect(manifest.display).toBe('standalone');
  expect(manifest.lang).toBe('ja');
  expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
  for (const icon of manifest.icons) {
    const response = await request.get(`/${icon.src}`);
    expect(response.status(), icon.src).toBe(200);
    expect(response.headers()['content-type']).toContain('image/png');
  }

  const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await request.get(appleIcon!)).status()).toBe(200);
  const splashes = page.locator('link[rel="apple-touch-startup-image"]');
  await expect(splashes).toHaveCount(18);
  // いま使っている端末（iPad Pro 11 の縦か横）に合う起動画面が1枚ある。
  // 実機の iPadOS は向きによらず device-width に縦向きの幅を返すが、Playwright のエミュレーションは横向きで幅と高さが入れ替わる。
  // そのため matchMedia ではなく、画面の短い辺・長い辺と向きから期待する指定を求めて確かめる
  const screenInfo = await page.evaluate(() => ({
    short: Math.min(screen.width, screen.height),
    long: Math.max(screen.width, screen.height),
    orientation: window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape',
    ratio: window.devicePixelRatio,
  }));
  const expectedMedia =
    `(device-width: ${screenInfo.short}px) and (device-height: ${screenInfo.long}px)` +
    ` and (-webkit-device-pixel-ratio: ${screenInfo.ratio}) and (orientation: ${screenInfo.orientation})`;
  const matching = await splashes.evaluateAll(
    (links, media) => links.filter((link) => (link as HTMLLinkElement).media === media).map((link) => (link as HTMLLinkElement).href),
    expectedMedia,
  );
  expect(matching, expectedMedia).toHaveLength(1);
  expect((await request.get(matching[0]!)).status()).toBe(200);
});

test('PWA-08: 一度開いたあとは、オフラインでも起動・学習・保存ができる', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await waitForServiceWorker(page);

  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await startLearning(page);
    await answerCurrent(page, { correct: true, confidence: 'high' });
    await expect.poll(async () => (await storedAnswers(page)).length).toBe(1);

    // 学習の途中で再読み込みしても続きから再開できる（オフラインのまま）
    await page.reload();
    await expect(page.getByTestId('learning-screen')).toBeVisible();
    await expect(page.getByTestId('progress')).toHaveText(/^2 \//);
  } finally {
    await context.setOffline(false);
  }
});

test('PWA-09: 設定画面に開き方・保存状態・データの件数・版を出す', async ({ page }) => {
  await page.goto('/');
  await startLearning(page);
  await answerCurrent(page, { correct: false, confidence: 'unknown' });
  await page.getByTestId('interrupt-button').tap();
  await page.getByTestId('tab-settings').tap();

  await expect(page.getByTestId('settings-screen')).toBeVisible();
  await expect(page.getByTestId('tab-settings')).toHaveAttribute('aria-current', 'page');
  // テストのブラウザはホーム画面アプリではない → Safari のタブとしての注意を出す
  await expect(page.getByTestId('display-mode')).toHaveAttribute('data-mode', 'browser');
  await expect(page.getByTestId('display-mode')).toContainText('別々に保存されます');
  await expect(page.getByTestId('persistence')).not.toHaveAttribute('data-state', 'loading');
  await expect(page.getByTestId('data-questions')).toHaveText(`${sample.questions.length} 問`);
  await expect(page.getByTestId('data-answers')).toHaveText('1 件');
  await expect(page.getByTestId('data-sessions')).toHaveText('1 回');
  await expect(page.getByTestId('dataset-version')).toHaveText(sample.version);
  await expect(page.getByTestId('app-version')).toContainText('0.1.0');
  await expect(page.getByTestId('update-status')).toHaveAttribute('data-status', /^(checking|current)$/);

  // 設定画面を見ても記録は変わらない
  expect(await storedAnswers(page)).toHaveLength(1);

  await page.getByTestId('tab-home').tap();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  // 新しい版はないので、更新の案内は出ない
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
});
