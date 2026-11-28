# アルゴリズム全体像

> 目的: 評価・忘却・習得・出題の各モデルの関係と、パラメータ管理の方針を示す。
> 記載すべき情報: 処理の流れ、モジュール構成、パラメータの置き場所と変更手順、改善の進め方。
> ステータス: 構造は C-410（CONFIRMED）。式と数値はすべて **PROPOSED**（U-02〜U-04）。

## 処理の流れ

```
回答（正誤＋自信度）
   │
   ▼
[confidence-model]  正誤×自信度 → グレード 0〜5
   │
   ├──► [forgetting-model]  グレード → 復習間隔・易しさ係数・復習予定日時
   │
   └──► [mastery-model]     直近の回答 → 未学習 / 学習中 / 習得済み
                │
                ▼
          問題状態（QuestionState）── 回答記録から再計算可能
                │
                ▼
[question-selection]  モード・出題数・範囲・問題状態・現在時刻・乱数
                       → 出題順（問題 ID の配列＋選ばれた理由）
```

| 文書 | 内容 |
|---|---|
| [confidence-model.md](confidence-model.md) | 正誤と自信度の組み合わせの解釈、グレード |
| [forgetting-model.md](forgetting-model.md) | 間隔反復（SM-2 改良）、忘却度 |
| [mastery-model.md](mastery-model.md) | 習得状態の判定・降格 |
| [question-selection.md](question-selection.md) | 苦手度・優先度、3モードの抽出方法 |

## 実装上の約束（CONFIRMED: C-410 / PROPOSED: 詳細）

- `src/algorithms/` に置き、純粋関数にする。`now: Date` と `rng: () => number` は引数で受け取る。
- 問題状態は `reduceState(prev, answer, config)` の形で1回答ずつ畳み込む。回答記録の配列から最初から畳み込めば、いつでも同じ状態を再現できる。
- パラメータはすべて `src/algorithms/config.ts` の1オブジェクトに集約し、`paramsVersion` を持たせる。
  `paramsVersion` が DB に記録された値と違えば、起動時に全問題状態を回答記録から再計算する。

## 実装状況

| モデル | 状況 |
|---|---|
| confidence / forgetting / mastery / question-selection | IMPLEMENTED (PROPOSED)（2026-11-28, Phase 2）。`src/algorithms/` の confidence・scheduling・study-day・mastery・weakness・selection |
| 問題状態の畳み込み `reduceState` / 再計算 `rebuildStates` | IMPLEMENTED（`state.ts`）。paramsVersion 2 |
| 出題 | `selectQuestions`（`selectionStrategy: "bucket-weighted-v1"`）。Phase 1 の暫定の選び方（`interim-v1`）は 2026-11-28 に削除（K-07 解決） |

- `paramsVersion` を 1 → 2 に上げた。起動時に、Phase 1 の回答記録から復習間隔・習得判定つきの状態が作り直される（DB-05）
- 数値はすべて提案のまま（U-02〜U-04）。実データで調整するときは下の手順で `paramsVersion` を上げる

## パラメータを変えるとき

1. `config.ts` の値と `paramsVersion` を変更
2. 該当文書のパラメータ表と「変更履歴」を更新（理由を書く）
3. テストを更新して通す
4. 大きな方針変更なら ADR を書く

## 将来の改善に向けて（PROPOSED）

- セッションに「各問題が選ばれた理由（バケット）」を保存し、後から「どの枠で選んだ問題が実際に間違えられたか」を分析できるようにする。
- 回答記録には正誤・自信度・日時がすべて残るので、将来 FSRS などの別モデルに切り替えても、過去の履歴から状態を作り直せる。
