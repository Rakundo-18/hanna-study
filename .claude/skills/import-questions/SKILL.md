---
name: import-questions
description: ユーザーから問題ファイル（JSON/CSV/Excel/テキストなど）を受け取ったときに、調査・スキーマ確認・変換・検証・ドキュメント更新を行う手順。
---

# 問題ファイルの取り込み手順

規則の詳細は `docs/data/import-rules.md` と `docs/data/question-schema.md`。

## 1. 受領と保全
- 受け取ったファイルを `data/questions/source/<受領日 YYYY-MM-DD>/` にそのまま置く。内容は変えない。
- `docs/data/import-rules.md` の「受領記録」に、ファイル名・形式・件数・受領日を追記する。

## 2. 調査（変換前に必ず行う）
- 形式・文字コード・改行・列/キーの構成・件数を確認する。
- 必須項目（問題文・答え）の欠落、空文字、重複（ID・問題文）、カテゴリー表記揺れ、HTML/Markdown/画像参照の有無を洗い出す。
- 既存スキーマに収まらない項目があれば、勝手に捨てず `docs/data/question-schema.md` の拡張案を PROPOSED で書く。

## 3. ユーザーへの確認
次のいずれかがあれば、変換前にユーザーに質問する（推測で決めない）:
- ID がない / ID の形式が既存と異なる
- 表記揺れ・誤字らしきもの（**修正せず**、一覧にして報告）
- 既存データセットとの差分で、削除・大幅変更される問題がある

## 4. 変換と検証
- 変換スクリプトは `scripts/` に置き、再実行で同じ結果になるようにする。
- `npm run validate:questions` を実行し、エラー 0 件を確認する。
- 出力: 問題 JSON、ID 対応表、集計（問題数・カテゴリー別件数）。

## 5. 記録
- `docs/data/import-rules.md` の受領記録に結果（件数・警告・ユーザー判断）を追記。
- スキーマが変わった場合は ADR を作成（`/record-decision`）。
- `docs/development/progress.md` を更新。
