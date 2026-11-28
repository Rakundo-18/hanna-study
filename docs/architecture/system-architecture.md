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
