/**
 * 統計の設定値（PROPOSED: U-14）。指標の定義は docs/design/screen-design.md「7〜9」と U-14。
 */
import type { Confidence } from '../types/learning';

export const statsConfig = {
  /** 平均自信度（0〜1）の計算に使う、自信度ごとの値 */
  confidenceScore: { high: 1, medium: 2 / 3, low: 1 / 3, unknown: 0 } satisfies Record<Confidence, number>,
  /** カテゴリー別統計で「正答率は高いが自信が低い」とみなす目安（C-703） */
  highAccuracy: 0.8,
  lowConfidence: 0.6,
  /** 推移グラフの期間の選択肢（日）。ほかに「全期間」 */
  trendPeriods: [7, 30],
  /** 全期間の推移で、これより日数が多ければ週ごとにまとめる */
  weeklyAfterDays: 60,
  /** 学習日のカレンダーに出す週の数 */
  calendarWeeks: 12,
  /** 問題履歴の一覧で一度に出す件数 */
  historyPageSize: 100,
} as const;
