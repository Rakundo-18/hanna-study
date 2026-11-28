# 設計判断記録（ADR）

> 目的: 重要な設計判断の「何を・なぜ」を残し、後から経緯を追えるようにする。
> 記載すべき情報: ADR の一覧（番号・タイトル・ステータス・日付）。書き方は `/record-decision` スキル。

## ルール

- ステータス: `Proposed`（ユーザー未承認）/ `Accepted`（承認済み）/ `Superseded by ADR-XXXX` / `Deprecated`
- ユーザーの承認なく `Accepted` にしない。
- ADR は削除しない。置き換えるときは新しい ADR を作り、古い方を `Superseded` にする。
- 記録すべきもの: 技術選定、データ構造・保存方式、アルゴリズムの方式、確定仕様の変更、大きなリファクタリング。

## 一覧

| 番号 | タイトル | ステータス | 日付 |
|---|---|---|---|
| [ADR-0001](ADR-0001-knowledge-management.md) | AI 向け知識管理の構造 | Accepted | 2026-11-28 |
| [ADR-0002](ADR-0002-technical-stack.md) | 技術スタックと最小依存方針 | Proposed | 2026-11-28 |
| [ADR-0003](ADR-0003-append-only-history.md) | 回答記録を正本とし、問題状態を派生データにする | Proposed | 2026-11-28 |
| [ADR-0004](ADR-0004-scheduling-and-selection.md) | SM-2 改良の間隔反復と、枠配分＋重み付き抽出による出題 | Proposed | 2026-11-28 |
