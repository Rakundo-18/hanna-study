---
name: record-decision
description: 重要な設計判断・技術選定・仕様変更を ADR（Architecture Decision Record）として docs/decisions/ に記録する手順。
---

# ADR の記録手順

1. `docs/decisions/README.md` の一覧で最新番号を確認し、次の番号で
   `docs/decisions/ADR-NNNN-<kebab-case-title>.md` を作る（4桁ゼロ埋め）。
2. 下のテンプレートで書く。ステータスは次のいずれか:
   - `Proposed`（ユーザー未承認） / `Accepted`（ユーザー承認済み） / `Superseded by ADR-XXXX` / `Deprecated`
3. ユーザーの承認がない判断を `Accepted` にしない。
4. 既存 ADR を置き換える場合、古い ADR は削除せず、ステータスを `Superseded by ADR-XXXX` に変え、新 ADR から参照する。
5. `docs/decisions/README.md` の一覧に1行追加する。
6. 関連ドキュメント（仕様・設計）から ADR へのリンクを張る。

## テンプレート

```markdown
# ADR-NNNN: タイトル

- ステータス: Proposed
- 日付: YYYY-MM-DD
- 関連: （仕様 ID、他の ADR、ドキュメント）

## 背景
何が問題で、なぜ決める必要があったか。

## 選択肢
- A: …（利点 / 欠点）
- B: …

## 決定
何を選んだか。

## 理由
なぜそれを選んだか。

## 影響
この決定で何が変わるか。将来見直す条件。
```
