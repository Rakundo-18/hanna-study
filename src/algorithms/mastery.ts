/**
 * 習得モデル（docs/algorithms/mastery-model.md）。回答のたびに直近の回答で判定し直す（昇格も降格も同じ判定）。
 *
 * 習得済みの条件（すべて満たす）:
 * 1. 直近 windowSize 件がすべて正解かつグレード minGradeInWindow 以上
 * 2. そのうち minHighCount 件以上がグレード highGrade（自信ありの正解）
 * 3. その windowSize 件が minDistinctStudyDays 以上の異なる学習日にまたがる
 * 4. 回答が windowSize 件未満なら習得済みにしない
 */
import type { MasteryState, RecentAnswer } from '../types/learning';
import type { AlgorithmConfig } from './config';

export function evaluateMastery(recent: readonly RecentAnswer[], config: AlgorithmConfig): Exclude<MasteryState, 'new'> {
  const m = config.mastery;
  const window = recent.slice(0, m.windowSize);
  if (window.length < m.windowSize) return 'learning';
  if (!window.every((answer) => answer.isCorrect && answer.grade >= m.minGradeInWindow)) return 'learning';
  if (window.filter((answer) => answer.grade >= m.highGrade).length < m.minHighCount) return 'learning';
  if (new Set(window.map((answer) => answer.studyDate)).size < m.minDistinctStudyDays) return 'learning';
  return 'mastered';
}
