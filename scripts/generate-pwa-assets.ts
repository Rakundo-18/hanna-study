/**
 * PWA のアイコンと iPad の起動画面を `public/` に作る（Phase 4, U-18 の提案）。
 * 絵は scripts/lib/pwa-assets.ts。画像は Git に入れるので、絵や一覧を変えたときだけ実行する。
 *
 *   npm run generate:pwa-assets
 *
 * 描画には E2E テスト用の Playwright（WebKit）を使う（新しい依存を増やさない）。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from '@playwright/test';
import { FAVICON_SVG, ICONS, iconSvg, splashAssets, splashHtml } from './lib/pwa-assets.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');

async function main(): Promise<void> {
  const browser = await webkit.launch();
  try {
    const svg = iconSvg();
    await mkdir(join(publicDir, 'icons'), { recursive: true });
    await writeFile(join(publicDir, FAVICON_SVG), svg, 'utf8');

    for (const icon of ICONS) {
      const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size }, deviceScaleFactor: 1 });
      await page.setContent(
        `<!doctype html><html><head><style>html,body{margin:0}svg{display:block;width:${icon.size}px;height:${icon.size}px}</style></head><body>${svg}</body></html>`,
      );
      await page.screenshot({ path: join(publicDir, icon.file), omitBackground: false });
      await page.close();
      console.log(`  ${icon.file}`);
    }

    const splashes = splashAssets();
    await mkdir(join(publicDir, 'splash'), { recursive: true });
    for (const splash of splashes) {
      const page = await browser.newPage({
        viewport: { width: splash.pixelWidth, height: splash.pixelHeight },
        deviceScaleFactor: 1,
      });
      await page.setContent(splashHtml(splash));
      await page.screenshot({ path: join(publicDir, splash.file) });
      await page.close();
      console.log(`  ${splash.file}`);
    }
    console.log(`✔ アイコン ${ICONS.length + 1} 個・起動画面 ${splashes.length} 枚を public/ に書き出しました`);
  } finally {
    await browser.close();
  }
}

await main();
