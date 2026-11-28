# 出題選択アルゴリズム

> 目的: 3つの出題モードで「どの問題を・どの順で」出すかの計算方法を定める。
> 記載すべき情報: 入出力、苦手度・優先度の式、バケット分類、モード別配分、抽出手順、端数・不足時の処理、パラメータ表、テスト観点、変更履歴。
> ステータス: 要件は CONFIRMED（C-401〜C-411）。式・配分・数値は **PROPOSED**（U-02）。

## 入出力

```ts
selectQuestions({
  candidates,   // 出題範囲内の問題 ID（孤立履歴は含まない）
  states,       // 問題 ID → QuestionState（未学習は無し）
  mode,         // "mix" | "weak" | "review"
  count,        // 要求出題数
  now, rng,     // 現在時刻・乱数（テストで固定可能）
  config,
}) → { items: { questionId, bucket }[], requested, actual }
```

- `actual = min(count, candidates.length)`（C-409）。UI は「対象が N 問のため N 問出題します」と表示する。
- 返す配列に重複はない（C-407）。

## 1. 問題ごとの指標

### 苦手度 weakness（0〜1）
直近の回答ほど重く見た「できなさ」に、誤答の多さと確信的誤答を加える。

```
w_k        = 0.6 ^ k              （k = 0 が最新。直近10件まで）
base       = Σ w_k × (1 − score_k) / Σ w_k     （score は confidence-model.md）
lapseBonus = min(0.2, 0.05 × lapses)
ceBonus    = 0.15  （直近3件に確信的誤答があれば）
weakness   = min(1, base + lapseBonus + ceBonus)
```

- 「正解・自信なし」は score 0.6 なので苦手度 0.4 になり、苦手候補に入る（C-404）。
- 過去に何度も間違えた問題は lapseBonus で上がる（C-404）。

### 忘れかけ度 forgetting / 期限切れ率 overdueRatio
`forgetting-model.md` の式。

## 2. バケット分類

各候補を次のどれか1つに分類する。複数に当てはまる場合は、モードごとの「優先順」で先に来るバケットに入れる。

| バケット | 条件 |
|---|---|
| `new` | 未学習 |
| `weak` | 学習中 かつ weakness ≥ 0.4 |
| `due` | dueAt ≤ now |
| `mastered` | 習得済み |
| `upcoming` | 上記以外（学習中・苦手でない・期限前） |

| モード | 分類の優先順 |
|---|---|
| mix | new → weak → due → mastered → upcoming |
| weak | new → weak → due → mastered → upcoming |
| review | new → due → weak → mastered → upcoming |

（review では「苦手かつ期限切れ」を due として扱う）

## 3. モード別の配分と重み（PROPOSED）

出題数に対する各バケットの枠（割合）と、バケット内で抽出するときの重み。

| バケット | mix 枠 | mix 重み | weak 枠 | weak 重み | review 枠 | review 重み |
|---|---|---|---|---|---|---|
| weak | 0.35 | 0.6·W + 0.4·F | **0.70** | 0.8·W + 0.2·F | 0.05 | W |
| due | 0.30 | 0.4·W + 0.6·F | 0.15 | 0.5·W + 0.5·F | **0.80** | min(overdueRatio, 5)² |
| new | 0.20 | 1（均等） | 0.10 | 1 | 0.10 | 1 |
| mastered | 0.10 | F | 0.05 | F | 0.05 | F |
| upcoming | 0.05 | 0.5·W + 0.5·F | 0 | — | 0 | — |

W = weakness, F = forgetting。すべての重みに下限 0.05 を設け、どの問題にも選ばれる可能性を残す（C-408）。

- mix: 苦手・忘れかけ・新規を混ぜ、習得済みも 10% 出す（C-403, C-408）。
- weak: 苦手を中心にしつつ、苦手だけにならないよう他の枠も残す（C-408）。
- review: 期限切れのうち、期限を大きく過ぎたものほど強く優先（C-405）。

## 4. 抽出手順

1. **枠の数を決める**: 各バケットの枠 = floor(actual × 割合)。端数は割合の大きいバケットから1ずつ配る。
2. **不足分の再配分**: バケット内の問題数が枠より少なければ、余った枠を「まだ問題が残っているバケット」に割合の比で配り直す。これを枠が埋まるか、問題がなくなるまで繰り返す。
3. **それでも足りない場合**: 残りの全候補から、そのモードの weak 重み（mix/weak）または忘れかけ度（review）で抽出する。
4. **バケット内の抽出**: 重み付き無作為抽出（非復元）。Efraimidis–Spirakis 法: 各問題に `key = u^(1/重み)`（u は 0〜1 の乱数）を付け、key の大きい順に取る。優先度の高い問題ほど選ばれやすいが、毎回同じ並びにはならない（C-406, C-408）。
5. **並べ替え**: 選んだ問題を乱数でシャッフルし、苦手・忘れかけ・新規が混ざるようにする。ただし先頭3問のうち少なくとも1問は weak / new 以外（取り組みやすい問題）にする（PROPOSED。最初から連続で分からない問題が続くのを避ける）。

計算量は O(N log N)。5,000問で 100ms 未満を目標とする（N-3）。

## 5. 特殊ケース

| ケース | 処理 |
|---|---|
| 候補が0件 | 空配列を返す。UI は開始ボタンを無効にし理由を表示 |
| 全問未学習（初回） | すべて new バケット。均等抽出なので実質ランダム。新規問題の出し方（データ順にするか）は U-02 で確認 |
| review で期限切れが0件 | 手順3で忘れかけ度の高い順に補充。UI に「復習時期の問題は 0 問です」と表示 |
| 出題数 > 候補数 | 候補数に合わせる（C-409） |

## パラメータ（config.ts: `selection`）

| キー | 初期値 |
|---|---|
| `weaknessDecay` | 0.6 |
| `weaknessHistoryLimit` | 10 |
| `lapseBonusPer` / `lapseBonusMax` | 0.05 / 0.2 |
| `confidentErrorBonus` / `confidentErrorWindow` | 0.15 / 3 |
| `weakThreshold` | 0.4 |
| `minWeight` | 0.05 |
| `quotas` / `weights` / `bucketPrecedence` | 上表 |
| `overdueCap` | 5 |
| `easyStartWindow` | 3 |

## テスト観点

`testing/test-cases.md` の ALG-* を参照。乱数を固定した決定的テストと、多数回試行して配分の偏りを確かめる統計的テストの両方を行う。

## 実装（2026-11-28, IMPLEMENTED (PROPOSED)）

`src/algorithms/selection.ts`（`selectQuestions`・`previewSelection`・`allocate`）、`weakness.ts`。式・配分・重みは上の表のまま。実装で決めた細部:

- 重みは `config.ts` に「均等」「W と F の一次式」「min(期限超過率, 5)²」の3種類で表す
- 手順3（足りないときの全候補からの抽出）の重みは `fallbackWeight`（mix / weak はそのモードの weak 重み、review は F）
- 端数・配り直しは「切り捨て → 割合の大きい順に1ずつ」。同じ割合なら表の順（weak → due → new → mastered → upcoming）
- 新規問題の出し方（U-02）は `newQuestionOrder`。初期値は `random`（均等な無作為抽出）。`dataOrder` にするとデータの順に出す
- 先頭3問の入れ替えは、weak / new 以外の問題が選ばれているときだけ行う
- 乱数の種はセッションに `selectionSeed` として記録する（同じ状態・同じ種なら同じ出題を再現できる）
- 出題設定画面の「内訳の目安」は手順1〜3の枠の計算だけを行う `previewSelection`
- 性能（ALG-16）: 5,000問から100問を選ぶのに、暖機後で 7〜17ms（2026-11-28、PC の負荷が高い状態で計測）

## 変更履歴

| 日付 | 変更 | 理由 |
|---|---|---|
| 2026-11-28 | 初版（PROPOSED） | Phase 0 |
| 2026-11-28 | 実装。fallbackWeight・newQuestionOrder・selectionSeed を追加 | Phase 2。配分・重み・閾値は変更なし |
