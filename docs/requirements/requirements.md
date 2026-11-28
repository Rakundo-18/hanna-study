# 要件定義書

> 目的: アプリが満たすべき機能要件・非機能要件を一覧化する。
> 記載すべき情報: 要件 ID、内容、ステータス、詳細ドキュメントへの参照。
> 確定仕様の一覧は `confirmed-specifications.md`、未決定事項は `undecided-items.md` が正。
>
> 出典: 2026-11-28 にユーザーから受け取った「開発マスタープロンプト」。

## 1. 機能要件

### F-1 問題データ
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-1-1 | 問題は開発時にファイルで受け取り、アプリに組み込む。初期版に管理画面は作らない | CONFIRMED | data/import-rules.md |
| F-1-2 | JSON を基本形式とする。受領ファイルが別形式なら変換処理を作る | CONFIRMED | data/import-rules.md |
| F-1-3 | 問題データをコードから分離する | CONFIRMED | architecture/system-architecture.md |
| F-1-4 | 問題の追加・更新で学習履歴が消えない | CONFIRMED | architecture/data-architecture.md |
| F-1-5 | 必須: 問題文・答え。任意: 解説・カテゴリー・タグ（提供データにある場合のみ） | CONFIRMED | data/question-schema.md |
| F-1-6 | 解説・カテゴリーを生成しない | CONFIRMED | |
| F-1-7 | ID 一意性、重複 ID 検出、形式不正検出、問題数・カテゴリー自動集計、元データとの対応維持 | CONFIRMED | data/import-rules.md |

### F-2 学習画面
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-2-1 | 表示 → 思考 → 答えを見る → 答え・解説 → 正誤 → 自信度 → 保存 → 次へ、の順序 | CONFIRMED | design/interaction-design.md |
| F-2-2 | 問題表示時に答えを出さない。答えを見る操作は明示的 | CONFIRMED | |
| F-2-3 | 解説がない場合は解説欄を表示しない | CONFIRMED | |
| F-2-4 | 正誤は「正解」「不正解」の2ボタンで自己判定。自動採点なし | CONFIRMED | |
| F-2-5 | 自信度は4段階（自信あり／少し不安／自信なし／全く分からない）。正誤に関係なく必須 | CONFIRMED | algorithms/confidence-model.md |
| F-2-6 | 自信度選択前に次へ進めない | CONFIRMED | |
| F-2-7 | 大きなタッチ領域、少ないタップ数、不要なアニメーションなし | CONFIRMED | design/ui-ux-guidelines.md |
| F-2-8 | 進捗（現在の問題番号・回答数）を表示 | CONFIRMED | design/screen-design.md |
| F-2-9 | 二重記録を防止 | CONFIRMED | design/interaction-design.md |
| F-2-10 | 自信度選択後に自動で次へ進むか | UNDECIDED (U-08) | |

### F-3 記録
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-3-1 | 回答ごとに問題 ID・回答日時・正誤・自信度・セッション ID を記録 | CONFIRMED | data/learning-history-schema.md |
| F-3-2 | 履歴は上書きせず時系列に蓄積 | CONFIRMED | |
| F-3-3 | 自信度の内部値は high / medium / low / unknown、UI は日本語 | CONFIRMED | |
| F-3-4 | 正誤と自信度を別データとして保存 | CONFIRMED | |

### F-4 おまかせ出題
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-4-1 | 3モード: ミックス型 / 苦手問題優先型 / 忘却対策型。実装優先順位もこの順 | CONFIRMED | algorithms/question-selection.md |
| F-4-2 | 問題ごとに優先度を計算し、それに基づいて抽出する（単純ランダム禁止） | CONFIRMED | |
| F-4-3 | セッション内の重複出題を原則禁止 | CONFIRMED（例外の有無は U-13） | |
| F-4-4 | 未学習問題も適切に出題。習得済みを完全除外しない。苦手ばかりにしない。適度なランダム性 | CONFIRMED | |
| F-4-5 | 対象が少ない場合、出題数を実際の問題数に調整 | CONFIRMED | |
| F-4-6 | 忘却対策は間隔反復（SM-2 等を参考）。正誤と4段階自信度の両方を使う | CONFIRMED | algorithms/forgetting-model.md |
| F-4-7 | アルゴリズムは UI/DB から独立したモジュール。パラメータは調整可能 | CONFIRMED | algorithms/overview.md |
| F-4-8 | 具体的な計算式・重み・復習間隔 | UNDECIDED (U-02, U-04)。PROPOSED 案あり | |

### F-5 習得状態
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-5-1 | 未学習 / 学習中 / 習得済みの3状態 | CONFIRMED | algorithms/mastery-model.md |
| F-5-2 | 1回の正解で習得済みにしない。複数回の正解・自信度・異なる日の正解を考慮 | CONFIRMED | |
| F-5-3 | 習得済みで不正解なら再評価し、必要なら学習中へ戻す | CONFIRMED | |
| F-5-4 | 判定基準は独立した設定値 | CONFIRMED | |
| F-5-5 | 具体的な判定基準 | UNDECIDED (U-03)。PROPOSED 案あり | |

### F-6 出題設定
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-6-1 | モード選択: 総合おまかせ / 苦手克服 / 忘却対策 | CONFIRMED | |
| F-6-2 | 出題数は固定選択肢（初期: 10/20/30/50/100）。設定ファイルで変更可能 | CONFIRMED | |
| F-6-3 | 出題範囲: 全問題 / カテゴリー別 / 複数カテゴリー | CONFIRMED | |
| F-6-4 | カテゴリーが存在しない場合は全問題出題のみ | CONFIRMED | |
| F-6-5 | 一部の問題だけカテゴリーがない場合の扱い | UNDECIDED (U-11) | |
| F-6-6 | 開始前画面にモード・出題数・カテゴリー・対象問題数・開始ボタン | CONFIRMED | design/screen-design.md |

### F-7 統計
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-7-1 | 基本: 総回答数・正答率・学習済み問題数・連続学習日数・自信度分布 | CONFIRMED（各指標の定義は U-14, U-10） | design/screen-design.md |
| F-7-2 | 詳細: カテゴリー別正答率・苦手度、問題別履歴、習得状態、学習日数、推移 | CONFIRMED | |
| F-7-3 | 正答率と自信度を混同しない。「正答率は高いが自信が低い」を分析できる | CONFIRMED | |
| F-7-4 | グラフで可視化。詰め込みすぎない | CONFIRMED | |

### F-8 データ保存・バックアップ
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-8-1 | 端末内保存（IndexedDB 推奨）。クラウド DB なし。LocalStorage に大量保存しない | CONFIRMED | architecture/data-architecture.md |
| F-8-2 | 問題データと学習履歴を分離 | CONFIRMED | |
| F-8-3 | 再読み込み・ブラウザ終了後も保持。スキーマ変更に備える。破損対策 | CONFIRMED | |
| F-8-4 | JSON バックアップ・復元。**実装前にユーザー確認が必要** | UNDECIDED (U-01)。PROPOSED 案あり | operations/backup.md |

### F-9 PWA
| ID | 要件 | ステータス | 詳細 |
|---|---|---|---|
| F-9-1 | Manifest・Service Worker・アイコン・起動画面・ホーム画面起動・オフライン | CONFIRMED | architecture/technical-stack.md |
| F-9-2 | 一度読み込んだ後はオフラインで学習可能 | CONFIRMED | |

## 2. 画面要件（CONFIRMED）

ホーム / 出題設定 / 問題表示 / 答え表示 / 正誤・自信度評価 / セッション結果 / 学習統計 / カテゴリー別統計 / 問題履歴 / 設定 の10画面。
学習開始までの操作を少なくし、学習中は余計なメニューを出さない。詳細は `design/screen-design.md`。

## 3. 非機能要件

| ID | 要件 | ステータス |
|---|---|---|
| N-1 | iPad Safari（ホーム画面 PWA）最優先。縦横両対応。PC・スマホでも利用可能 | CONFIRMED |
| N-2 | 無料。従量課金サービス不使用。依存は最小限 | CONFIRMED |
| N-3 | 問題数が増えても快適（目標値は PROPOSED: 5,000問で出題計算 100ms 未満、画面遷移の体感遅延なし） | PROPOSED |
| N-4 | 汎用的な AI 生成風デザイン（安易なグラデーション、均一カードの羅列、過剰装飾）を避ける | CONFIRMED |
| N-5 | 対応 iPadOS の下限 | UNDECIDED (U-07) |

## 4. 制約・スコープ外（CONFIRMED）

- 問題の管理画面、自動採点、クラウド DB は初期版では作らない
- 有料 API・従量課金サービスを使わない
