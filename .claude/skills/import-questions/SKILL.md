---
name: import-questions
description: ユーザーから問題ファイル（JSON/CSV/Excel/テキストなど）を受け取ったときに、調査・スキーマ確認・変換・検証・ドキュメント更新を行う手順。
---

# 問題ファイルの取り込み手順

規則の詳細は `docs/data/import-rules.md` と `docs/data/question-schema.md`。
ユーザーは新しいファイルを `data/questions/inbox/` に入れて「取り込んで」と伝える（C-111）。

## 1. 受領と保全
- ファイルは `data/questions/inbox/` にある想定。別の場所に置かれていたら、内容を変えずに `inbox/` へ移す（元の場所のコピーを消すときはユーザーに確認する）。
- `npm run import:questions` が `inbox/` の xlsx を `data/questions/source/<受領日 YYYY-MM-DD>/` に移す。原本の内容は変えない。
- `docs/data/import-rules.md` の「受領記録」に、ファイル名・形式・件数・受領日・SHA-256 を追記する。

## 2. 調査（変換前に必ず行う）
- `npm run import:questions -- --check` で、変換結果・検証・前回の `dataset.json` との差分（追加・削除・変更）を確認する（書き込みはしない）。
- 形式・シート・列の構成・件数を確認する。xlsx 以外、または見出しが形式「ichimon-v1」（import-rules.md）と違う場合は、変換の対応を追加する必要がある。
- 必須項目（問題文・答え）の欠落、空文字、重複（ID・問題文）、カテゴリー表記揺れ、HTML/Markdown/画像参照、別の問題を前提にした問題（「(n)」）の有無を洗い出す。
  原本の調査は scratchpad に置いたスクリプトで行い、Python は `-I` で実行する（openpyxl があれば使える）。
- 既存スキーマに収まらない項目があれば、勝手に捨てず `docs/data/question-schema.md` の拡張案を PROPOSED で書く。

## 3. ユーザーへの確認
次のいずれかがあれば、変換前にユーザーに質問する（推測で決めない）:
- 新しい問題集である（`sets.json` の `key` ＝ ID の接頭辞を決める。一度決めたら変えない）
- ID がない / ID の形式が既存と異なる
- 表記揺れ・誤字らしきもの（**修正せず**、一覧にして報告）
- 既存データセットとの差分で、削除・大幅変更（問題文・答えの変更）される問題がある（U-17）
- 新しい列・新しい形式がある

## 4. 変換と検証
- 新しい問題集なら `data/questions/sets.json` に `key`・`title`・`file`・`sheet` を登録する。カテゴリーの軸が増えたら `categoryAxes` に追加する。
- 問題集によって分類の列が違うとき（例: 歴史に「科目」がない）は、ほかの問題集の軸の値を補うか（`fixedCategories`）、「—」などの記号を値なしと読むか（`noValueMarkers`）を**ユーザーに確認してから**書く（2026-12-01, C-112）。
- 取り込みが「登録されていない原本」「source/ にない」で止まったら、ファイル名の Unicode の形（NFD）を疑う。比べるときは NFC にそろえている（K-13）。原本の名前は変えない。
- `npm run import:questions` を実行し、エラー 0 件で `dataset.json` と `id-map.json` が書き出されたことを確認する（エラーがあれば何も書き込まれない）。
- 文言が変わっていないことを、別の実装で読んだ原本と全件照合して確かめる（DATA-06。例: openpyxl で読んだ値と `dataset.json` を比較）。
- `npm run validate:questions`、`npm test`（`dataset.json` が原本から作り直した結果と一致するかのテストを含む）を通す。
- 出力: 問題 JSON、ID 対応表、集計（問題数・軸ごとのカテゴリー別件数・参照ありの件数）。

## 5. 記録
- `docs/data/import-rules.md` の受領記録に結果（件数・警告・ユーザー判断）を追記。
- スキーマが変わった場合は ADR を作成（`/record-decision`）。ユーザーが決めた仕様は `confirmed-specifications.md` に追加。
- `docs/development/progress.md`、`docs/testing/test-cases.md`（DATA-06 など）を更新。
