# 学習履歴のスキーマ

> 目的: IndexedDB に保存するレコードのフィールドを定める。
> 記載すべき情報: 各ストアのフィールド、型、必須、正本/派生の区別、例、変更履歴。
> ステータス: AnswerRecord の最低限の項目は CONFIRMED（C-301）。それ以外は **PROPOSED**。
> ストア・インデックスの構成は `architecture/data-architecture.md`。

## AnswerRecord（answers ストア・正本・追記のみ）

| フィールド | 型 | 必須 | 説明 | 根拠 |
|---|---|---|---|---|
| `id` | string (UUID) | ✔ | 回答記録の ID | PROPOSED |
| `questionId` | string | ✔ | 問題 ID | C-301 |
| `isCorrect` | boolean | ✔ | 学習者の正誤判定 | C-301, C-303 |
| `confidence` | `"high"｜"medium"｜"low"｜"unknown"` | ✔ | 自信度 | C-301, C-304 |
| `answeredAt` | string (ISO 8601, UTC) | ✔ | 自信度を選んだ（記録した）日時 | C-301 |
| `sessionId` | string | ✔ | 学習セッション ID | C-301 |
| `attemptKey` | string | ✔ | `"<sessionId>:<position>"`。一意制約で二重記録を防ぐ | PROPOSED |
| `position` | number | ✔ | セッション内の出題順（0 始まり） | PROPOSED |
| `mode` | `"mix"｜"weak"｜"review"` | ✔ | 出題モード（分析用） | PROPOSED |
| `bucket` | string | — | 選ばれた理由（new / weak / due / mastered / upcoming） | PROPOSED |
| `shownAt` | string (ISO 8601) | — | 問題を表示した日時 | PROPOSED |
| `revealedAt` | string (ISO 8601) | — | 答えを表示した日時（考えた時間の分析用） | PROPOSED |
| `datasetVersion` | string | ✔ | 回答時の問題データの版 | PROPOSED |
| `timezoneOffsetMin` | number | ✔ | 回答時の端末のタイムゾーン差（学習日の再計算用） | PROPOSED |

例:
```json
{
  "id": "6b0f3c1e-…",
  "questionId": "q-0001",
  "isCorrect": true,
  "confidence": "low",
  "answeredAt": "2026-11-28T10:00:00.000Z",
  "sessionId": "s-20261128-1000-ab12",
  "attemptKey": "s-20261128-1000-ab12:3",
  "position": 3,
  "mode": "mix",
  "bucket": "weak",
  "shownAt": "2026-11-28T09:59:40.000Z",
  "revealedAt": "2026-11-28T09:59:52.000Z",
  "datasetVersion": "2026-11-28.1",
  "timezoneOffsetMin": -540
}
```

補足（2026-11-28 実装）:
- Phase 1 は出題モードの選択がないため `mode` は `"mix"` を記録する。Phase 1 の出題は暫定の選び方なので、どの選び方だったかは Session の `selectionStrategy` で区別する。
- `bucket` は Phase 1 では未回答の問題にだけ `"new"` を付ける（それ以外は省略）。
- `id` は `crypto.getRandomValues` で作る UUID v4（K-05）。

## QuestionState（questionStates ストア・派生）

回答記録から再計算できる。直接編集しない。

**実装状況:** Phase 1（paramsVersion 1）は回数の集計のみだった。**2026-11-28 の Phase 2（paramsVersion 2）で下表のすべての項目を実装**し、起動時に回答記録から作り直す（ADR-0003, DB-05）。
`recent` は新しい順。`masteredAt` は学習中に戻っても残す。計算は `src/algorithms/state.ts`。

| フィールド | 型 | 説明 |
|---|---|---|
| `questionId` | string | キー |
| `attempts` | number | 回答回数 |
| `correctCount` | number | 正解回数 |
| `correctStreak` | number | 連続正解回数（自信度問わず） |
| `lapses` | number | 誤答回数（グレード0〜1） |
| `confidentErrors` | number | 確信的誤答の回数 |
| `recent` | `{grade, isCorrect, confidence, answeredAt, studyDate}[]` | 直近10件（苦手度・習得判定用） |
| `firstAnsweredAt` / `lastAnsweredAt` | string | |
| `reps` / `ease` / `intervalDays` / `dueAt` | | `algorithms/forgetting-model.md` |
| `mastery` | `"learning"｜"mastered"` | 未学習はレコードなし |
| `masteredAt` | string? | 直近で習得済みになった日時 |
| `paramsVersion` | number | 計算に使ったパラメータの版 |

## Session（sessions ストア・正本）

| フィールド | 型 | 説明 |
|---|---|---|
| `id` | string | セッション ID |
| `mode` | string | 出題モード |
| `requestedCount` / `actualCount` | number | 要求数・実際の出題数 |
| `scope` | `{ type: "all" } ｜ { type: "categories", axis: string, values: string[], includeUncategorized?: true }` | 出題範囲。カテゴリーは1つの軸の中で複数の値を選ぶ（2026-11-28 変更。PROPOSED: U-20）。`includeUncategorized` はその軸の値がない問題を含める（U-11） |
| `items` | `{questionId, bucket}[]` | 出題順（中断再開用） |
| `answeredCount` | number | 回答済み数 |
| `status` | `"active"｜"completed"｜"abandoned"` | |
| `startedAt` / `endedAt` | string | `endedAt` は完了・終了扱いにした日時 |
| `updatedAt` | string | 最後に回答（または状態を変更）した日時。中断セッションの期限判定に使う（PROPOSED, 2026-11-28 追加） |
| `datasetVersion` / `paramsVersion` | | |
| `selectionStrategy` | string | 出題の選び方の識別子。Phase 1 は `"interim-v1"`（暫定）、Phase 2 からは `"bucket-weighted-v1"`（PROPOSED, 2026-11-28 追加） |
| `selectionSeed` | number? | 出題の抽出に使った乱数の種。同じ状態・同じ種なら同じ出題を再現できる（PROPOSED, 2026-11-28 追加） |

中断セッションの終了扱い（PROPOSED: U-12）: 最後の回答から24時間たったもの、問題データの版が変わったもの、新しいセッションを始めたときの進行中のものを `abandoned` にする。回答記録は消えない。

## Settings（settings ストア）

`{ key, value }` 形式。例: `lastSelection`（前回の モード・出題数・範囲）、`persistRequested`。

- `lastSelection`（2026-11-28 実装）: `{ mode, count, scope }`。セッションを始めるたびに保存する。読み込むときに今の問題データと照らし、消えたカテゴリーや選択肢にない出題数は既定値（総合おまかせ・10問・すべて）に戻す（`src/services/scope.ts`）

## 変更履歴

| 日付 | 変更 | 理由 |
|---|---|---|
| 2026-11-28 | 初版（PROPOSED） | Phase 0 |
| 2026-11-28 | Session に `updatedAt`・`selectionStrategy` を追加。QuestionState の Phase 1 の実装範囲を明記 | Phase 1 実装。中断セッションの期限判定と、暫定の出題で記録した回答を後から区別するため |
| 2026-11-28 | QuestionState の全項目を実装（paramsVersion 2）。Session の `scope` を軸つきに変更、`selectionSeed` を追加。settings の `lastSelection` を実装 | Phase 2 実装。カテゴリーが複数の軸になった（ADR-0006）。保存済みの Phase 1 のセッションはすべて `{ type: "all" }` なので移行は不要 |
