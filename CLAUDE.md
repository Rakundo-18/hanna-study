# CLAUDE.md — OneQuestion

iPad Safari（PWA）向けの一問一答・適応型学習 Web アプリ。
学習者が「正誤」と「自信度（4段階）」を自己評価し、その履歴から苦手問題・忘れかけた問題を自動で出題する。

このファイルは入口です。詳細は書かず、`docs/` を参照してください。

## 最優先の開発原則

1. **確定仕様（CONFIRMED）を勝手に変えない。** 変更が必要ならユーザーに確認する。
2. **提案（PROPOSED）・未決定（UNDECIDED）を独断で確定扱いしない。**
3. **問題データの内容を改変しない。** 解説・カテゴリーを生成しない。
4. **学習履歴を消さない。** 履歴は追記のみ。スキーマ変更はマイグレーションで行う。
5. **UI・ビジネスロジック・出題アルゴリズムを分離する。** アルゴリズムは純粋関数で、UI/DB に依存しない。
6. **iPad Safari で動くことを最優先。** Safari で使えない API を前提にしない。
7. **有料・従量課金サービスを使わない。** 依存パッケージは最小限。
8. **テストせずに完成と言わない。エラーを隠さない。**

## ドキュメント構造

| 場所 | 内容 |
|---|---|
| `docs/README.md` | **索引（まずここ）**・ステータス表記ルール |
| `docs/requirements/` | 要件・確定仕様・未決定事項 |
| `docs/architecture/` | システム構成・データ構成・技術スタック |
| `docs/design/` | UI/UX・画面・操作設計 |
| `docs/algorithms/` | 出題・自信度・習得・忘却モデル |
| `docs/data/` | 問題スキーマ・履歴スキーマ・取り込み規則 |
| `docs/decisions/` | ADR（設計判断の記録） |
| `docs/development/` | ロードマップ・進捗・タスク・既知の問題 |
| `docs/testing/` | テスト戦略・テストケース・結果 |
| `docs/operations/` | バックアップ・デプロイ |

## 作業開始時に読むもの

1. `docs/development/progress.md`（現在地）
2. `docs/development/tasks.md`（次にやること）
3. `docs/README.md` の索引から、作業対象に関係するドキュメント
4. 仕様に触れる場合は `docs/requirements/confirmed-specifications.md` と `undecided-items.md`

毎回すべてを読む必要はない。ただし該当しそうな情報がありそうなら、索引で確認してから作業する。

## ステータス表記

仕様には必ず `CONFIRMED` / `PROPOSED` / `IMPLEMENTED` / `UNDECIDED` / `DEPRECATED` のいずれかを付ける。
定義は `docs/README.md` を参照。

## ドキュメント更新ルール

- 仕様が決まった・変わった → `confirmed-specifications.md` を更新（履歴欄に日付と経緯を残す）
- 未決定事項が解決した → `undecided-items.md` で「解決済み」に移す（削除しない）
- 重要な設計判断 → `docs/decisions/` に ADR を追加（手順は `/record-decision` スキル）
- 不具合・制約を発見 → `docs/development/known-issues.md`
- 作業の区切り・フェーズ終了 → `progress.md` と `tasks.md` を更新
- 過去の記録は削除せず、DEPRECATED や「解決済み」として残す

## テスト・品質管理

- 単体: Vitest（アルゴリズム・データ検証・DB 層は必須）
- E2E: Playwright（WebKit + iPad エミュレーション）。最終確認は iPad 実機
- 実施結果は `docs/testing/test-cases.md` の結果欄に記録する
- 詳細: `docs/testing/test-strategy.md`

## 問題データを受け取ったら

`/import-questions` スキルの手順に従う。原本は `data/questions/source/` に置き、変更しない。

## 情報が見つからないとき

1. `docs/README.md` の索引と `docs/decisions/` を確認する
2. それでもなければ推測で確定させない。`undecided-items.md` に追記し、ユーザーに質問する
3. 暫定的に進める必要があれば PROPOSED として明記し、後で確認を取る

## 言語

ドキュメント・UI 文言・ユーザーとのやり取りは日本語。コード識別子は英語。
