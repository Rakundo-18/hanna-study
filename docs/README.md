# ドキュメント索引

このファイルはプロジェクト知識の索引です。作業内容に応じて必要なファイルだけを読んでください。

## ステータス表記（全ドキュメント共通）

| 表記 | 意味 | 扱い |
|---|---|---|
| `CONFIRMED` | ユーザーが確定した仕様 | 変更にはユーザーの確認が必須 |
| `PROPOSED` | AI が提案し、まだ承認されていない仕様 | 実装してよいが、確定扱いしない。承認されたら CONFIRMED へ |
| `IMPLEMENTED` | 実装済み（CONFIRMED または PROPOSED のどちらに基づくかを併記） | 例: `IMPLEMENTED (CONFIRMED)` |
| `UNDECIDED` | 未決定 | 独断で決めない。`requirements/undecided-items.md` で管理 |
| `DEPRECATED` | 廃止 | 削除せず残し、廃止日と理由を書く |

仕様の「正」は `requirements/confirmed-specifications.md`（確定）と `requirements/undecided-items.md`（未決定）。
他のドキュメントの記述と食い違う場合は、この2つを優先し、食い違いを修正する。

## 索引

### プロジェクト
| ファイル | 目的 | いつ読むか |
|---|---|---|
| [project/overview.md](project/overview.md) | プロジェクト概要・対象環境 | 初めて触るとき |
| [project/vision.md](project/vision.md) | 目的・最終目標・判断に迷ったときの指針 | 仕様判断で迷ったとき |
| [project/glossary.md](project/glossary.md) | 用語定義（自信度・習得状態など） | 用語が曖昧なとき |

### 要件
| ファイル | 目的 | いつ読むか |
|---|---|---|
| [requirements/requirements.md](requirements/requirements.md) | 要件定義書（機能・非機能） | 機能の全体像を知りたいとき |
| [requirements/confirmed-specifications.md](requirements/confirmed-specifications.md) | **確定仕様一覧**と変更履歴 | 仕様に触れる作業の前 |
| [requirements/undecided-items.md](requirements/undecided-items.md) | **未決定事項・質問事項** | 仕様に触れる作業の前 |

### アーキテクチャ
| ファイル | 目的 | いつ読むか |
|---|---|---|
| [architecture/system-architecture.md](architecture/system-architecture.md) | レイヤー構成・ディレクトリ構成・責任範囲 | コードを書く前 |
| [architecture/data-architecture.md](architecture/data-architecture.md) | IndexedDB 設計・マイグレーション・データ保護 | DB 層を触るとき |
| [architecture/technical-stack.md](architecture/technical-stack.md) | 技術スタックと選定理由・Safari 制約 | 依存追加・ビルド設定時 |

### デザイン
| ファイル | 目的 | いつ読むか |
|---|---|---|
| [design/ui-ux-guidelines.md](design/ui-ux-guidelines.md) | デザイン原則・トークン・禁止事項 | UI 実装時 |
| [design/screen-design.md](design/screen-design.md) | 10画面の構成と遷移 | 画面実装時 |
| [design/interaction-design.md](design/interaction-design.md) | 学習フローの状態遷移・誤操作防止 | 学習画面実装時 |

### アルゴリズム
| ファイル | 目的 | いつ読むか |
|---|---|---|
| [algorithms/overview.md](algorithms/overview.md) | アルゴリズム全体像・パラメータ管理方針 | 最初に |
| [algorithms/confidence-model.md](algorithms/confidence-model.md) | 正誤×自信度 → 評価値（グレード） | 評価の扱いを変えるとき |
| [algorithms/forgetting-model.md](algorithms/forgetting-model.md) | 復習間隔・復習予定日時の計算 | 忘却対策・スケジューリング |
| [algorithms/mastery-model.md](algorithms/mastery-model.md) | 未学習/学習中/習得済みの判定 | 習得判定を触るとき |
| [algorithms/question-selection.md](algorithms/question-selection.md) | 3モードの優先度計算と抽出方法 | 出題ロジックを触るとき |

### データ
| ファイル | 目的 | いつ読むか |
|---|---|---|
| [data/question-schema.md](data/question-schema.md) | 問題データのスキーマ | 問題データを扱うとき |
| [data/learning-history-schema.md](data/learning-history-schema.md) | 回答履歴・セッション・状態のスキーマ | 履歴を扱うとき |
| [data/import-rules.md](data/import-rules.md) | 問題ファイル取り込み・検証・ID 管理の規則 | 問題ファイル受領時 |

### 判断記録
| ファイル | 目的 |
|---|---|
| [decisions/README.md](decisions/README.md) | ADR の一覧と書き方 |

### 開発管理
| ファイル | 目的 |
|---|---|
| [development/roadmap.md](development/roadmap.md) | フェーズ計画と完了条件 |
| [development/progress.md](development/progress.md) | **現在地**・フェーズごとの完了記録 |
| [development/tasks.md](development/tasks.md) | 次にやるタスク |
| [development/known-issues.md](development/known-issues.md) | 既知の問題・制約・解決済みの問題 |

### テスト・運用
| ファイル | 目的 |
|---|---|
| [testing/test-strategy.md](testing/test-strategy.md) | テスト方針・ツール・実機確認手順 |
| [testing/test-cases.md](testing/test-cases.md) | テストケース一覧と実施結果 |
| [operations/backup.md](operations/backup.md) | バックアップ・復元（提案段階） |
| [operations/deployment.md](operations/deployment.md) | 配信方法・キャッシュ更新 |

## ドキュメントを追加するとき

- 既存ファイルに収まるなら追記する。新設する場合はこの索引に1行追加する
- 各ファイルの冒頭に「目的」と「記載すべき情報」を書く
- CLAUDE.md には詳細を書かない
