# ADR-0002: 技術スタックと最小依存方針

- ステータス: Proposed
- 日付: 2026-11-28
- 関連: C-951, architecture/technical-stack.md, U-07

## 背景
ユーザー指定の候補（React / TypeScript / Vite / Tailwind CSS / IndexedDB / Service Worker / Manifest / Vitest / Playwright）について、現在の版と Safari 互換性を確認し、具体的な構成を決める必要がある。依存は最小限にする方針（C-004, MP 14）。

## 確認結果（2026-11-28）
- 候補はすべて最新版同士で互換性あり（vite-plugin-pwa 2.0 / Vitest 5.1 / @vitejs/plugin-react 6.3 が Vite 8 に対応）。
- Tailwind CSS v4 は Safari 16.4 以上が必要。
- Service Worker は HTTPS が必要。
- ホーム画面アプリと Safari のストレージは別。

## 決定（提案）
- 候補をそのまま採用し、補助として `idb`（IndexedDB ラッパー）、`vite-plugin-pwa`（SW 生成）、`fake-indexeddb`（テスト）を加える。
- 実行時依存は react / react-dom / idb の3つに限定。ルーターとグラフは自作。
- 問題データの検証は JSON Schema ではなく TypeScript の検証関数で一元管理。
- 対応 OS の下限は iPadOS 17 を提案（U-07 でユーザー確認）。

## 理由
- 10画面・単純なグラフ・単純なクエリという規模に対して、ルーター・グラフ・DB の高機能ライブラリは過剰。
- `idb` は約1KBで、IndexedDB の扱いにくさ（コールバック・トランザクションの自動終了）を軽減できる。
- SW を手書きするとキャッシュ更新の不具合を作りやすい。Workbox ベースの生成に任せる。

## 影響
- グラフ部品の実装コストが少し増える。
- TypeScript 7 で周辺ツールが動かない場合は 6 系に下げる（Phase 1 で確認）。
- 実行時依存を追加するときは新しい ADR を書く。
