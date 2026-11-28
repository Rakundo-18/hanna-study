/**
 * アルゴリズムのパラメータ（C-410, docs/algorithms/overview.md）。数値はここに集約し、コードに直書きしない。
 *
 * paramsVersion を変えると、起動時に全問題状態を回答記録から再計算する（ADR-0003）。
 * 値を変えたら docs/algorithms/ の該当文書（パラメータ表・変更履歴）も更新する。
 */
export interface AlgorithmConfig {
  /**
   * 問題状態の計算方法の版。
   * 1 = Phase 1（回数の集計のみ。習得判定・復習間隔は Phase 2 で追加）
   */
  readonly paramsVersion: number;
}

export const algorithmConfig: AlgorithmConfig = {
  paramsVersion: 1,
};
