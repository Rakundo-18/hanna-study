---
paths:
  - "src/database/**"
  - "data/**"
  - "scripts/**"
---

# 問題データ・学習履歴のルール

## 問題データ（data/, scripts/）
- `data/questions/source/` の原本ファイルは編集・削除しない。変換は scripts/ で行い、出力先は別ディレクトリ。
- 問題文・答え・解説の文言を変えない（空白の正規化を含め、変換規則は `docs/data/import-rules.md` に従う）。
- 存在しない解説・カテゴリー・タグを生成しない。
- 一度割り当てた問題 ID は変更・再利用しない。ID 対応表を更新する。
- `data/questions/dataset.json` と `id-map.json` は `npm run import:questions` で生成する。手で編集しない（テストで原本との一致を確認している）。
- `sets.json` の `key`（ID の接頭辞）は一度決めたら変えない。

## 学習履歴（src/database/）
- 作業前に `docs/architecture/data-architecture.md` を読む。
- 回答記録（answers）は追記のみ。更新・削除する処理を書かない（ユーザーが明示的に実行する全消去・復元を除く）。
- スキーマ変更は DB バージョンを上げ、マイグレーションを書き、マイグレーションのテストを追加する。
- ストアを削除・再作成するマイグレーションは、データ退避の手順なしに書かない。
- 問題データの更新で履歴が消えないことをテストで確認する。
