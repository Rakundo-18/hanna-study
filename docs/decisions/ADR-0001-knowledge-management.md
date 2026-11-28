# ADR-0001: AI 向け知識管理の構造

- ステータス: Accepted（構造はユーザーのマスタープロンプト PART 2〜3 の指定による。細部の配置は AI の提案で、変更可）
- 日付: 2026-11-28
- 関連: CLAUDE.md, docs/README.md

## 背景
長期開発で Claude Code が過去の設計判断と意図を理解したまま作業を続けられるようにしたい。ただし1つの巨大なファイルに詰め込むと、毎回の読み込みが重く、更新も漏れる。

## 選択肢
- A: CLAUDE.md にすべて書く — 単純だが肥大化し、無関係な情報まで毎回読み込まれる
- B: 短い CLAUDE.md（入口）＋ 索引（docs/README.md）＋ 分野別文書 ＋ ADR ＋ 進捗 — 必要なものだけ読める
- C: B に加え、パス別ルール（.claude/rules）と手順（.claude/skills）を使う

## 決定
C を採用する。
- `CLAUDE.md`: 原則・文書構造・読む順番・更新ルールだけ（100行以内）
- `docs/README.md`: 索引とステータス表記の定義
- `docs/requirements/confirmed-specifications.md` / `undecided-items.md`: 仕様の正本
- `.claude/rules/`: 特定のパスを触るときだけ効くルール（algorithms, learning-data）
- `.claude/skills/`: 繰り返す手順（問題取り込み、ADR 記録）

## 理由
- CLAUDE.md は毎回読まれるため短く保ち、詳細は必要時に索引からたどる。
- 仕様のステータス（CONFIRMED / PROPOSED など）を正本2ファイルに集約し、AI の提案が確定仕様に紛れ込むのを防ぐ。
- パス別ルールにすると、アルゴリズムや DB を触るときだけ注意事項が読み込まれる。

## 影響
- 文書を追加したら docs/README.md の索引も更新する必要がある。
- rules / skills は増やしすぎない。CLAUDE.md を短く保つためだけに分散させない。
