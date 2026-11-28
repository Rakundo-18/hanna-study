/**
 * 問題状態（QuestionState）の計算。回答記録を1件ずつ畳み込む（docs/algorithms/overview.md）。
 * 純粋関数。回答記録の配列を最初から畳み込めば、いつでも同じ状態を再現できる（ADR-0003）。
 *
 * 回答 → グレード（confidence-model）→ 復習間隔・予定日時（forgetting-model）・習得状態（mastery-model）
 */
import type { AnswerRecord, QuestionState, RecentAnswer } from '../types/learning';
import type { AlgorithmConfig } from './config';
import { gradeOf } from './confidence';
import { unitFromString } from './hash';
import { evaluateMastery } from './mastery';
import { initialSchedule, nextSchedule } from './scheduling';
import { studyDateOf } from './study-day';

/** 状態の計算に使う回答記録の項目 */
export type AnswerFact = Pick<
  AnswerRecord,
  'id' | 'questionId' | 'isCorrect' | 'confidence' | 'answeredAt' | 'timezoneOffsetMin'
>;

/** 確信的誤答（自信ありで不正解。docs/project/glossary.md） */
export function isConfidentError(answer: Pick<AnswerRecord, 'isCorrect' | 'confidence'>): boolean {
  return !answer.isCorrect && answer.confidence === 'high';
}

export function reduceState(
  prev: QuestionState | undefined,
  answer: AnswerFact,
  config: AlgorithmConfig,
): QuestionState {
  if (prev !== undefined && prev.questionId !== answer.questionId) {
    throw new Error(`別の問題の状態に回答を畳み込もうとしました: ${prev.questionId} ← ${answer.questionId}`);
  }
  const answeredAtMs = Date.parse(answer.answeredAt);
  const grade = gradeOf(answer.isCorrect, answer.confidence, config);
  const latest: RecentAnswer = {
    grade,
    isCorrect: answer.isCorrect,
    confidence: answer.confidence,
    answeredAt: answer.answeredAt,
    studyDate: studyDateOf(answeredAtMs, answer.timezoneOffsetMin, config.studyDay.boundaryHour),
  };
  const recent = [latest, ...(prev?.recent ?? [])].slice(0, config.selection.weaknessHistoryLimit);
  const schedule = nextSchedule(
    prev ?? initialSchedule(config),
    grade,
    answeredAtMs,
    answer.timezoneOffsetMin,
    unitFromString(answer.id),
    config,
  );
  const mastery = evaluateMastery(recent, config);
  const masteredAt = mastery === 'mastered' && prev?.mastery !== 'mastered' ? answer.answeredAt : prev?.masteredAt;

  return {
    questionId: answer.questionId,
    attempts: (prev?.attempts ?? 0) + 1,
    correctCount: (prev?.correctCount ?? 0) + (answer.isCorrect ? 1 : 0),
    correctStreak: answer.isCorrect ? (prev?.correctStreak ?? 0) + 1 : 0,
    lapses: schedule.lapses,
    confidentErrors: (prev?.confidentErrors ?? 0) + (isConfidentError(answer) ? 1 : 0),
    recent,
    firstAnsweredAt: prev?.firstAnsweredAt ?? answer.answeredAt,
    lastAnsweredAt: answer.answeredAt,
    reps: schedule.reps,
    ease: schedule.ease,
    intervalDays: schedule.intervalDays,
    dueAt: schedule.dueAt,
    mastery,
    ...(masteredAt !== undefined ? { masteredAt } : {}),
    paramsVersion: config.paramsVersion,
  };
}

/** 回答記録を時系列に並べる比較関数（回答日時 → セッション ID → 出題順） */
export function compareAnswersChronologically(
  a: Pick<AnswerRecord, 'answeredAt' | 'sessionId' | 'position'>,
  b: Pick<AnswerRecord, 'answeredAt' | 'sessionId' | 'position'>,
): number {
  if (a.answeredAt !== b.answeredAt) return a.answeredAt < b.answeredAt ? -1 : 1;
  if (a.sessionId !== b.sessionId) return a.sessionId < b.sessionId ? -1 : 1;
  return a.position - b.position;
}

/** すべての回答記録から問題状態を作り直す */
export function rebuildStates(
  answers: readonly AnswerRecord[],
  config: AlgorithmConfig,
): Map<string, QuestionState> {
  const states = new Map<string, QuestionState>();
  const sorted = [...answers].sort(compareAnswersChronologically);
  for (const answer of sorted) {
    states.set(answer.questionId, reduceState(states.get(answer.questionId), answer, config));
  }
  return states;
}
