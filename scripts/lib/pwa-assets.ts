/**
 * PWA の画像（アイコン・起動画面）の一覧。`scripts/generate-pwa-assets.ts` が画像を作り、
 * `vite.config.ts` が manifest と index.html の <link> を作る（両者で同じ一覧を使う）。
 * 実行時の import を持たない（Node と Vite の両方から読み込むため）。
 */

export const THEME = {
  /** 画面の地の色（--color-paper）。manifest の background_color / theme_color */
  paper: '#f6f4ef',
  /** アイコンの地の色（--color-accent-strong） */
  accentStrong: '#234a70',
  accent: '#2f5d8a',
  ink: '#1f2328',
  rule: '#dad6cc',
} as const;

export interface IconAsset {
  readonly file: string;
  readonly size: number;
  /** 'maskable' は Android などで円や角丸に切り抜かれる前提の画像（中央 80% に収める） */
  readonly purpose: 'any' | 'maskable' | 'apple';
}

export const ICONS: readonly IconAsset[] = [
  { file: 'icons/apple-touch-icon-180.png', size: 180, purpose: 'apple' },
  { file: 'icons/icon-192.png', size: 192, purpose: 'any' },
  { file: 'icons/icon-512.png', size: 512, purpose: 'any' },
  { file: 'icons/icon-maskable-512.png', size: 512, purpose: 'maskable' },
];

/** ブラウザのタブ用（PNG に変換しない） */
export const FAVICON_SVG = 'icons/icon.svg';

/**
 * iPad の画面サイズ（CSS ピクセル、縦向き）。起動画面は機種ごとの画像が必要（U-18）。
 * 端末のピクセル比はすべて 2。
 */
export const IPAD_SCREENS: ReadonlyArray<{ readonly width: number; readonly height: number; readonly models: string }> = [
  { width: 744, height: 1133, models: 'iPad mini（第6世代以降）' },
  { width: 768, height: 1024, models: 'iPad mini（第5世代）・iPad（第6世代まで）' },
  { width: 810, height: 1080, models: 'iPad（第7〜9世代）' },
  { width: 820, height: 1180, models: 'iPad（第10世代以降）・iPad Air（第4世代以降, 11インチ）' },
  { width: 834, height: 1112, models: 'iPad Air（第3世代）・iPad Pro 10.5' },
  { width: 834, height: 1194, models: 'iPad Pro 11（M2 まで）' },
  { width: 834, height: 1210, models: 'iPad Pro 11（M4 以降）' },
  { width: 1024, height: 1366, models: 'iPad Pro 12.9・iPad Air 13（M2/M3）' },
  { width: 1032, height: 1376, models: 'iPad Pro 13（M4 以降）' },
];

export const SPLASH_PIXEL_RATIO = 2;

export interface SplashAsset {
  readonly file: string;
  /** 画像のピクセル数 */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly media: string;
}

export function splashAssets(): SplashAsset[] {
  const result: SplashAsset[] = [];
  for (const screen of IPAD_SCREENS) {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const cssWidth = orientation === 'portrait' ? screen.width : screen.height;
      const cssHeight = orientation === 'portrait' ? screen.height : screen.width;
      result.push({
        file: `splash/splash-${screen.width}x${screen.height}-${orientation}.png`,
        pixelWidth: cssWidth * SPLASH_PIXEL_RATIO,
        pixelHeight: cssHeight * SPLASH_PIXEL_RATIO,
        media:
          `(device-width: ${screen.width}px) and (device-height: ${screen.height}px)` +
          ` and (-webkit-device-pixel-ratio: ${SPLASH_PIXEL_RATIO}) and (orientation: ${orientation})`,
      });
    }
  }
  return result;
}

/**
 * アイコンの絵（単語カード: 上に問題の線、点線の区切り、下に答えの線）。文字を使わない（フォントで結果が変わらないように）。
 * 角丸は iPadOS が付けるので、地は四角のまま。カードは中央 80% の円に収まる（maskable と共用）。
 */
export function iconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${THEME.accentStrong}"/>
  <rect x="104" y="144" width="304" height="224" rx="26" fill="${THEME.paper}"/>
  <rect x="148" y="194" width="216" height="26" rx="13" fill="${THEME.ink}"/>
  <line x1="148" y1="256" x2="364" y2="256" stroke="${THEME.rule}" stroke-width="6" stroke-dasharray="14 12" stroke-linecap="round"/>
  <rect x="148" y="292" width="128" height="26" rx="13" fill="${THEME.accent}"/>
</svg>
`;
}

/** 起動画面: 地の色の中央にアイコン（画面の短い辺の 22%） */
export function splashHtml(asset: SplashAsset): string {
  const iconPx = Math.round(Math.min(asset.pixelWidth, asset.pixelHeight) * 0.22);
  const radius = Math.round(iconPx * 0.22);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${asset.pixelWidth}px;height:${asset.pixelHeight}px;background:${THEME.paper};}
body{display:flex;align-items:center;justify-content:center;}
.icon{width:${iconPx}px;height:${iconPx}px;border-radius:${radius}px;overflow:hidden;}
.icon svg{display:block;width:100%;height:100%;}
</style></head><body><div class="icon">${iconSvg()}</div></body></html>`;
}
