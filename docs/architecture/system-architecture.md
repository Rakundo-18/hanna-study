# システム構成

> 目的: レイヤー構成・依存方向・ディレクトリ構成・各モジュールの責任範囲を定める。
> 記載すべき情報: 構成図、依存ルール、ディレクトリと責任、主要な処理の流れ。
> ステータス: **PROPOSED**（ADR-0002, ADR-0003）。Phase 1 で実装しながら確定させる。

## 全体像

サーバーを持たない静的サイト（SPA）＋ Service Worker。すべてのデータ処理は端末内で完結する。

```
┌──────────────── iPad Safari / ホーム画面 PWA ────────────────┐
│                                                              │
│  UI 層 (React)        features/*  components/*               │
│        │ 呼び出し                                            │
│        ▼                                                     │
│  アプリケーション層   services/*                               │
│   （ユースケース: セッション開始、回答記録、統計集計）          │
│        │                       │                             │
│        ▼                       ▼                             │
│  ドメイン層            データアクセス層                        │
│  algorithms/*          database/*  ──► IndexedDB              │
│  （純粋関数）           questions/loader ──► 問題 JSON（静的）  │
│                                                              │
│  Service Worker: アプリ本体・問題 JSON をプリキャッシュ          │
└──────────────────────────────────────────────────────────────┘
```

## 依存ルール

| 層 | 依存してよいもの | 禁止 |
|---|---|---|
| `features/`, `components/` | `services/`, `hooks/`, `types/`, `utils/` | `database/` を直接呼ばない。アルゴリズムの計算を UI に書かない |
| `services/` | `algorithms/`, `database/`, `types/`, `utils/` | React に依存しない |
| `algorithms/` | `types/`, 自身の `config.ts` のみ | DB・React・`Date.now()`・`Math.random()` の直接使用 |
| `database/` | `types/` | アルゴリズムの判断を入れない |

時刻（`now`）と乱数生成器（`rng`）は services 層で生成し、algorithms に引数で渡す。これによりアルゴリズムを決定的にテストできる。

追加のルール（2026-11-28、Phase 1 実装時。PROPOSED）:
- `features/` は `app/` に依存しない。画面遷移は `app/App.tsx` がコールバック（`onOpenSession`、`onExit` など）で画面に渡す
- 画面は `hooks/useAppContext` からサービス（`LearningService`）を受け取る。起動処理（`services/bootstrap.ts`）が問題データの検証・DB の準備・整合性確認を済ませてから画面を出す
- `src/questions/validate.ts` と `normalize.ts` は `scripts/` から Node で直接読み込むため、実行時の import を持たない（型の import のみ）

## ディレクトリ構成（計画）

Phase 0 時点ではドキュメントのみ作成済み。下記は Phase 1 以降に、必要になった時点で作る。

```
.
├── CLAUDE.md / README.md
├── docs/                      プロジェクト知識（索引: docs/README.md）
├── .claude/
│   ├── rules/                 パス別ルール（algorithms, learning-data）
│   └── skills/                再利用手順（import-questions, record-decision）
├── data/
│   └── questions/
│       ├── source/            受領した原本（改変禁止）
│       ├── dataset.json       変換・検証済みの問題データ（アプリが読む正本）
│       └── id-map.json        元データ ↔ 問題 ID の対応表
├── scripts/                   変換・検証スクリプト（Node で実行）
├── public/                    アイコン・起動画面画像など
├── src/
│   ├── app/                   ルート、画面遷移、全体レイアウト
│   ├── components/            汎用 UI 部品（ボタン、グラフ部品など）
│   ├── features/
│   │   ├── learning/          学習画面（問題・答え・評価・結果）
│   │   ├── selection/         出題設定画面
│   │   ├── statistics/        統計・カテゴリー別統計・問題履歴
│   │   ├── settings/          設定画面
│   │   └── home/              ホーム画面
│   ├── services/              ユースケース（session, answer, stats, backup）
│   ├── algorithms/            出題・評価・習得・忘却（純粋関数）＋ config.ts
│   ├── database/              IndexedDB スキーマ・マイグレーション・リポジトリ
│   ├── questions/             問題データの読み込み・索引（カテゴリー集計など）
│   ├── hooks/                 共通 React フック
│   ├── config/                アプリ設定値（出題数の選択肢など）
│   ├── types/                 共有型定義
│   ├── utils/                 日付（学習日計算）、乱数など
│   └── styles/                Tailwind エントリ・デザイントークン
└── tests/
    ├── unit/                  Vitest（algorithms, questions, database）
    ├── integration/           Vitest（services + fake-indexeddb）
    └── e2e/                   Playwright（WebKit + iPad エミュレーション）
```

Phase 1 で作成したもの（2026-11-28）:

| 場所 | 主なファイル |
|---|---|
| `data/questions/` | `inbox/`（新しい問題ファイルの受け取り口）、`source/<受領日>/`（原本）、`sets.json`（問題集の登録）、`dataset.json`・`id-map.json`（生成物）、`dev-sample.json`（開発用サンプル） |
| `scripts/` | `import-questions.ts`（取り込み）、`validate-questions.ts`（検証）、`lib/`（`xlsx.ts` 読み込み・`ichimon.ts` 変換・`build.ts` 組み立て） |
| `src/app/` | `App.tsx`（起動・画面切り替え・起動エラー表示）、`router.ts`（ハッシュルーター） |
| `src/components/` | `ui.tsx`（共通の表示・ボタンの見た目）、`labels.ts`（自信度の表示名と色） |
| `src/features/home/` | `HomeScreen.tsx` |
| `src/features/learning/` | `LearningScreen.tsx`（学習・終了画面）、`flow.ts`（状態遷移。純粋関数） |
| `src/features/selection/` | `SelectionScreen.tsx`（出題設定。2026-11-28, Phase 2） |
| `src/features/stats/` | `StatsScreen.tsx`・`CategoryStatsScreen.tsx`・`QuestionHistoryScreen.tsx`（Phase 3）。結果画面は `features/learning/SessionResultView.tsx` |
| Phase 4 | `src/app/pwa.ts`（Service Worker の登録）、`src/services/app-update.ts`（更新の検出・適用）・`storage-status.ts`（永続化・容量・開き方）・`system-service.ts`、`src/hooks/useAppUpdate.ts`、`src/components/UpdateNotice.tsx`、`src/features/settings/SettingsScreen.tsx`、`src/config/build.ts`（版・ビルド日時）、`public/`（アイコン・起動画面）、`scripts/generate-pwa-assets.ts`・`scripts/lib/pwa-assets.ts` |
| `src/services/`（Phase 3） | `statistics.ts`（集計の純粋関数）、`stats-service.ts`。`components/charts.tsx`・`TabBar.tsx`、`config/stats.ts` |
| `src/services/` | `bootstrap.ts`、`learning-service.ts`（出題設定の見積もり・セッション開始・回答記録）、`scope.ts`（出題範囲・前回の設定の検証）、`maintenance.ts`（起動時の整合性確認）、`errors.ts` |
| `src/algorithms/` | `config.ts`（全パラメータ）、`state.ts`（問題状態の畳み込み）、`confidence.ts`・`scheduling.ts`・`study-day.ts`・`mastery.ts`・`weakness.ts`・`selection.ts`・`hash.ts`（Phase 2。Phase 1 の `interim-selection.ts` は削除） |
| `src/database/` | `schema.ts`、`migrations.ts`、`connection.ts`、`repository.ts`、`errors.ts` |
| `src/questions/` | `validate.ts`、`normalize.ts`、`source.ts`（読み込み元の選択）、`question-index.ts` |
| `src/hooks/` | `useAppContext.ts`、`useInputGuard.ts`（連打対策） |
| `src/config/` | `app.ts`（出題数の選択肢・中断の期限・入力ロック時間） |
| `src/types/` / `src/utils/` / `src/styles/` | 型、ID 生成・種付きの乱数（`random.ts`）、Tailwind とデザイントークン |
| `tests/` | `unit/`、`integration/`（fake-indexeddb）、`e2e/`（Playwright） |

`public/` は Phase 4 で作った（アイコン・起動画面。生成は `npm run generate:pwa-assets`）。

マスタープロンプトの推奨構造から変えた点:
- `src/features/questions/` → `src/questions/`（問題データの読み込みは UI 機能ではなくデータアクセスのため）
- `src/features/home/` を追加（ホーム画面）
- `data/questions/initial/` → `source/`（原本）と `dataset.json`（変換後）に分離（C-105 の対応関係維持のため）
- `data/schemas/` は作らず、スキーマは TypeScript の型＋検証関数で一元管理（二重管理を避ける。ADR-0002）

## 主要な処理の流れ

### 起動
1. Service Worker がキャッシュからアプリ本体を返す（オフラインでも起動）
2. `database/` が DB を開き、必要ならマイグレーション
3. `questions/` が問題データを読み込み、データセットのバージョンを DB の記録と比較
4. 変わっていれば問題状態キャッシュを照合（新規問題は未学習、削除された問題の履歴は孤立履歴として保持）

### セッション開始
1. 設定画面で モード・出題数・カテゴリー を選ぶ
2. `services/session` が対象問題と問題状態を集め、`algorithms/selection` に渡す
3. 出題順が決まったらセッションを DB に保存（中断再開用）

### 回答記録
1. 自信度の選択で `services/answer` を呼ぶ
2. 1つのトランザクションで「回答記録の追記」「問題状態の更新」「セッション進捗の更新」を行う
3. 完了後に次の問題を表示（保存中は入力を受け付けない）
