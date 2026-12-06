# OneQuestion

iPad Safari 向けの一問一答・適応型学習 Web アプリ（PWA）。

問題を読み、頭の中で答え、答えを確認してから「正解／不正解」と「自信度」を自分で評価します。
その履歴をもとに、苦手な問題・忘れかけた問題・まだ解いていない問題を自動で混ぜて出題します。

- 端末内保存（IndexedDB）・オフライン対応・無料で動作
- 出題モード: 総合おまかせ / 苦手克服 / 忘却対策

## 現在の状態

**Phase 4（PWA 対応）が完了し、https://rakundo-18.github.io/hanna-study/ で公開している。** 学習の流れ、3つの出題モード（総合おまかせ・苦手克服・忘却対策）、習得判定・間隔反復、
出題設定画面、統計（セッション結果・学習統計・カテゴリー別統計・問題ごとの履歴）に加え、オフライン起動・ホーム画面への追加・更新の案内・設定画面ができた。
数値と指標の定義は提案のままで、使いながら調整する。

iPad での使い方: Safari で上の URL を開き、共有ボタン →「ホーム画面に追加」。学習はホーム画面のアプリから行う（Safari のタブとは記録が別々に保存される）。
`main` に push すると自動で配信される（[docs/operations/deployment.md](docs/operations/deployment.md)）。
問題データ: 900問（小6社会 歴史500問、地理300問＋公民100問）を取り込み済み（`data/questions/dataset.json`）。進捗は [docs/development/progress.md](docs/development/progress.md) を参照。

## 問題の追加方法

1. 新しい問題ファイル（.xlsx）を [`data/questions/inbox/`](data/questions/inbox/README.md) に入れる
2. Claude Code に「問題を取り込んで」と伝える（自分で行う場合は `npm run import:questions`）

確認が必要な点（新しい問題集の名前、表記揺れ、前回から消えた・変わった問題など）があれば、取り込む前に Claude が質問します。
原本は `data/questions/source/<受け取った日>/` に保存され、変更されません。

## ドキュメント

- 開発者・AI 向けの入口: [CLAUDE.md](CLAUDE.md)
- ドキュメント索引: [docs/README.md](docs/README.md)

## 開発コマンド

前提: Node.js 22.12 以上（確認済み: 22.23）。初回は `npm install`、E2E を初めて動かす前に `npx playwright install webkit`。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー（http://localhost:5173）。iPad から試すときは `npm run dev -- --host` で PC の IP に接続（Service Worker・オフラインは HTTPS が必要なため動かない: U-15） |
| `npm run build` | 型チェック＋本番ビルド（`dist/`。Service Worker を含む）。ルート以外に置くときは `APP_BASE=/パス/ npm run build` |
| `npm run typecheck` | 型チェックのみ |
| `npm test` | 単体・結合テスト（Vitest + fake-indexeddb） |
| `npm run test:e2e` | E2E テスト（Playwright の WebKit、iPad 縦・横）。常に開発用サンプルで動く |
| `npm run import:questions` | 問題ファイルの取り込み（`inbox/` → `source/<日付>/`、変換・検証・差分表示、`dataset.json` の書き出し）。`-- --check` で確認のみ |
| `npm run validate:questions` | 問題データの検証（`-- <file.json>` で任意のファイル） |
| `npm run generate:pwa-assets` | アイコンと iPad の起動画面を `public/` に作り直す（絵を変えたときだけ） |
