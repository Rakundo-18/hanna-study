/**
 * 忘却モデル（docs/algorithms/forgetting-model.md）: SM-2 を土台にした間隔反復と、忘れかけ度。
 */
import type { AlgorithmConfig } from './config';
import { DAY_MS, studyDayStartMs } from './study-day';

export interface ScheduleState {
  readonly reps: number;
  readonly ease: number;
  readonly intervalDays: number;
  readonly lapses: number;
}

export interface NextSchedule extends ScheduleState {
  readonly dueAt: string;
}

export function initialSchedule(config: AlgorithmConfig): ScheduleState {
  return { reps: 0, ease: config.scheduling.initialEase, intervalDays: 0, lapses: 0 };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * グレード g で回答したあとの復習間隔・易しさ係数・復習予定日時。
 * - 間隔は更新前の易しさ係数で計算し、そのあと係数を更新する（SM-2 の手順）
 * - fuzzUnit（0〜1）は揺らぎに使う一様な値。回答記録から決まる値を渡し、再計算で同じ結果になるようにする
 * - 復習予定日時 = 「回答日時 + 間隔」が属する学習日の始まり
 */
export function nextSchedule(
  prev: ScheduleState,
  grade: number,
  answeredAtMs: number,
  timezoneOffsetMin: number,
  fuzzUnit: number,
  config: AlgorithmConfig,
): NextSchedule {
  const s = config.scheduling;
  const { passGrade, maxGrade } = config.confidence;
  let { reps, lapses } = prev;
  let interval: number;
  if (grade > passGrade) {
    interval = reps === 0 ? s.firstIntervalDays : reps === 1 ? s.secondIntervalDays : prev.intervalDays * prev.ease;
    reps += 1;
  } else if (grade === passGrade) {
    interval = Math.max(s.firstIntervalDays, prev.intervalDays * s.lowConfidenceMultiplier);
  } else if (grade > s.lapseMaxGrade) {
    interval = s.firstIntervalDays;
    reps = 0;
  } else {
    interval = 0;
    reps = 0;
    lapses += 1;
  }
  if (interval >= s.fuzzMinDays) interval *= 1 + s.fuzzRatio * (2 * fuzzUnit - 1);
  interval = Math.min(interval, s.maxIntervalDays);

  const d = maxGrade - grade;
  const ease = clamp(prev.ease + s.easeFormula.base - d * (s.easeFormula.linear + d * s.easeFormula.quadratic), s.minEase, s.maxEase);
  const dueMs = studyDayStartMs(answeredAtMs + interval * DAY_MS, timezoneOffsetMin, config.studyDay.boundaryHour);
  return { reps, ease, intervalDays: interval, lapses, dueAt: new Date(dueMs).toISOString() };
}

export interface ForgettingMetrics {
  /** 最後の回答からの経過日数 */
  readonly elapsedDays: number;
  /** まだ覚えている見込み R = targetRetention ^ (t / S) */
  readonly retention: number;
  /** 忘れかけ度 1 − R（0〜1。大きいほど忘れかけ） */
  readonly forgetting: number;
  /** 期限切れ率 t / S（1 を超えると期限切れ） */
  readonly overdueRatio: number;
}

export function forgettingOf(
  state: { readonly lastAnsweredAt: string; readonly intervalDays: number },
  nowMs: number,
  config: AlgorithmConfig,
): ForgettingMetrics {
  const s = config.scheduling;
  const elapsedDays = Math.max(0, (nowMs - Date.parse(state.lastAnsweredAt)) / DAY_MS);
  const stability = Math.max(state.intervalDays, s.minStabilityDays);
  const overdueRatio = elapsedDays / stability;
  const retention = Math.pow(s.targetRetention, overdueRatio);
  return { elapsedDays, retention, forgetting: 1 - retention, overdueRatio };
}
