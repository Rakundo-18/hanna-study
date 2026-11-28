---
paths:
  - "src/algorithms/**"
  - "tests/unit/algorithms/**"
---

# 出題アルゴリズムのルール

- 作業前に `docs/algorithms/overview.md` と、対象のモデル文書を読む。
- `src/algorithms/` は純粋関数のみ。React・IndexedDB・`Date.now()`・`Math.random()` を直接使わない。
  現在時刻と乱数生成器は引数で受け取る（テストで固定できるようにする）。
- 数値パラメータはすべて `src/algorithms/config.ts` に集約する。コード中に直書きしない。
- 式・重み・閾値を変えたら、同じ変更で `docs/algorithms/` の該当文書（パラメータ表と変更履歴）を更新する。
- パラメータ変更は「提案」扱い。ドキュメントのステータスを勝手に CONFIRMED にしない。
- 変更時は単体テストを追加・更新し、`npm test` が通ることを確認する。
