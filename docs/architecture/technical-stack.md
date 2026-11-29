# 技術スタック

> 目的: 採用する技術・バージョン・選定理由・Safari との互換性を記録する。
> 記載すべき情報: パッケージと用途、確認日と確認したバージョン、不採用にした選択肢と理由、Safari 制約。
> ステータス: **PROPOSED**（ADR-0002）。候補（C-951）はユーザー指定、具体的な構成は AI の提案。

## 採用予定の構成

バージョンは 2026-11-28 に npm レジストリで確認した最新版。Phase 1 で導入時に再確認する。

### 実行時の依存（アプリに含まれるもの）

| パッケージ | 版 | 用途 | 理由 |
|---|---|---|---|
| react / react-dom | 19.3 | UI | ユーザー指定候補 |
| idb | 8.0 | IndexedDB の薄いラッパー | 約1KB。Promise 化とトランザクションの扱いが楽になる。Dexie（機能多・大きい）より最小限の方針に合う |

**実行時の依存はこの2つだけにする方針。** 画面遷移とグラフは自作する。

| 機能 | 方針 | 理由 |
|---|---|---|
| 画面遷移 | 自作の小さなハッシュルーター（`#/learn` など） | 10画面程度で十分。ホーム画面アプリは戻るボタンがないため、アプリ内ナビゲーションを自前で持つ |
| グラフ | SVG を React で直接描く | 必要なのは棒・折れ線・帯グラフ程度。グラフライブラリは大きい |
| 状態管理 | React の state / context | 画面間で共有する状態が少ない |

### 開発時の依存

| パッケージ | 版 | 用途 |
|---|---|---|
| vite | 8.4 | ビルド・開発サーバー（Node 20.19+ / 22.12+ が必要。手元は Node 22.23） |
| @vitejs/plugin-react | 6.3 | React 対応（Vite 8 用） |
| typescript | 7.0 | 型チェック（`tsc --noEmit`）。周辺ツールが未対応なら 6 系に下げる |
| tailwindcss / @tailwindcss/vite | 4.3 | スタイル（**Safari 16.4 以上が必要**） |
| vite-plugin-pwa | 2.0 | Manifest・Service Worker（Workbox）生成。Vite 8 対応を確認済み |
| vitest | 5.1 | 単体・結合テスト（Vite 8 対応を確認済み） |
| fake-indexeddb | 6.2 | テストで IndexedDB を再現 |
| @playwright/test | 1.65 | E2E（WebKit エンジン + iPad 端末エミュレーション） |

リンターは当面 `tsc --strict` のみ。必要になったら ESLint（react-hooks ルール）を追加する。

### 導入状況（2026-11-28, Phase 1）

- 上表の版で導入した（`package.json`。`vite-plugin-pwa` だけは Phase 4 で導入する）。追加で `@types/node`（型のみ。scripts とテスト用）、`@types/react` / `@types/react-dom`
- **TypeScript 7.0.2 で問題なく型チェックできた**ため 6 系には下げていない。トランスパイルは Vite（Rolldown / Oxc）が行い、`tsc` は `--noEmit` の型チェックだけに使う
- 型チェックの設定: `strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`（「ない情報は項目ごと省略」を型で守る）、`verbatimModuleSyntax`、`erasableSyntaxOnly`
- `scripts/*.ts` は Node 22 の型除去機能でそのまま実行する（`tsx` などは入れない）。そのため enum・コンストラクタ引数のプロパティ宣言は使わない（`erasableSyntaxOnly` で検出）
- ビルドの対象: `es2022` / `safari16.4` / `chrome111` / `firefox128` / `edge111`（Tailwind v4 の条件に合わせた。下限 OS は U-07）
- サイズ（Phase 1）: JS 254KB（gzip 80KB。大半は React）、CSS 12KB。開発用サンプルは別チャンク
- 問題データ（500問）は別チャンクで 131KB（gzip 22KB）。起動時に読み込む（2026-11-28）

### 導入状況（2026-11-28, Phase 4）

- `vite-plugin-pwa` 2.0.0 を開発用の依存として導入（generateSW, registerType: 'prompt'）。登録と更新の検出は自前（`src/app/pwa.ts`・`src/services/app-update.ts`）で、**実行時の依存は増やしていない**（workbox-window は読み込まない: ADR-0007）
- プリキャッシュ: 11 件・約 487KB（JS・CSS・HTML・問題データ・アイコン・manifest）。起動画面の画像（約 1.5MB）はキャッシュしない
- アイコン・起動画面の PNG は `npm run generate:pwa-assets`（E2E 用の Playwright WebKit で SVG を描画）で作り、Git に入れる。画像処理の依存（sharp など）は入れない
- `npm audit` で moderate 4件（workbox-build の glob・minimatch。ビルド時のみ: K-10）

### xlsx の読み込み（2026-11-28）

問題ファイルの xlsx は、依存パッケージを使わず Node 標準の `zlib` で読む自作の処理（`scripts/lib/xlsx.ts`）で読む。取り込み時にだけ使い、アプリには含まれない。

| 選択肢 | 判断 | 理由 |
|---|---|---|
| 自作（zlib + 最小限の XML 解析） | 採用 | 依存を増やさない。問題ファイルに必要なのは文字列のセルだけ。想定外の内容（暗号化・エラー値・日付型など）は推測せず止められる |
| SheetJS（xlsx） | 不採用 | npm 上の最新版は 0.18.5 のまま（2026-11-28 確認）で、既知の脆弱性（CVE-2023-30533 など）がある。新しい版は独自の配布元からの導入になる |
| ExcelJS | 不採用 | 直接の依存パッケージが9個（4.4.0、2026-11-28 確認） |
| Python + openpyxl | 照合にだけ使う | プロジェクトの実行環境を Node に揃えるため。取り込みのたびに、別の実装として結果の照合に使う（DATA-06） |

## 不採用・保留にした選択肢

| 選択肢 | 判断 | 理由 |
|---|---|---|
| Dexie | 不採用 | 機能は豊富だが、本アプリのクエリは単純で idb で足りる |
| React Router | 不採用 | 10画面に対して大きい。必要になれば再検討 |
| Chart.js / Recharts | 不採用 | サイズが大きい。必要なグラフが単純 |
| 状態管理ライブラリ（Zustand 等） | 不採用 | 共有状態が少ない |
| JSON Schema（data/schemas/） | 不採用 | 型定義と二重管理になる。検証は TypeScript の検証関数で行う |
| Service Worker の手書き | 保留 | vite-plugin-pwa で不足があれば `injectManifest` 方式で自作部分を足す |

## Safari / iPadOS の制約と対応

| 項目 | 制約 | 対応 |
|---|---|---|
| 対応 OS | Tailwind v4 は Safari 16.4+。ストレージ方針は iPadOS 17 で改善 | 下限 iPadOS 17 を提案（U-07） |
| Service Worker | HTTPS 必須（localhost を除く）。iPad 実機確認には HTTPS の公開先が必要 | U-15 |
| ホーム画面起動 | iPadOS 26 以降、ホーム画面に追加したサイトは既定で Web アプリとして開く。manifest の `display: standalone` も設定する | — |
| アイコン | iPadOS は `apple-touch-icon` を使う | 180×180 の PNG を用意 |
| 起動画面 | manifest からは生成されない。端末サイズ別の `apple-touch-startup-image` が必要 | U-18 |
| ストレージ | ホーム画面アプリと Safari は別領域。persist() は許可されないことがある | data-architecture.md |
| Worker 内 IndexedDB | iPadOS 26 で不具合報告あり | メインスレッドのみで使う |
| 更新 | SW の更新でページが急に再読み込みされると学習が中断する | 学習中は更新しない。ホーム画面で「更新があります」を表示し、ユーザー操作で適用 |
| タッチ | ダブルタップ拡大・長押しメニュー・慣性スクロールのはみ出し | `touch-action: manipulation`、ボタンは `user-select: none`、`overscroll-behavior` を設定 |
| 画面 | ノッチ・ホームインジケーター、Split View / Stage Manager で幅が変わる | `viewport-fit=cover` + `env(safe-area-inset-*)`。幅はブレークポイントでなく利用可能幅で判断 |
| `crypto.randomUUID` | Safari 15.4+。ただし**安全なコンテキスト（HTTPS / localhost）でしか使えない** | 使わない。`crypto.getRandomValues` で UUID を作る（K-05） |

## 確認方法

- 互換性: Playwright の WebKit で自動テスト、iPad 実機で手動確認（`testing/test-strategy.md`）
- 依存追加時: このファイルに用途と理由を追記する。実行時依存を増やす場合は ADR を書く
