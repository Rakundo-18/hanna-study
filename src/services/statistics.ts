/**
 * 統計の集計（純粋関数）。指標の定義は U-14 の提案（PROPOSED）。
 * - 正答率 = 全回答に対する「正解」の割合。別に「各問題の最新の回答の正答率」も出す
 * - 学習済み問題数 = 1回以上回答した問題数（習得済みとは別）
 * - カテゴリー別苦手度 = 回答済みの問題の苦手度（weakness）の平均
 * - 連続学習日数 = 1問以上回答した学習日が途切れず続いた日数。今日まだなら昨日までの連続（U-10）
 * 現在の問題データにない問題の回答（孤立履歴）は集計に含めず、件数だけ返す（STAT-05, C-106）。
 */
import type { AlgorithmConfig } from '../algorithms/config';
import { compareAnswersChronologically, isConfidentError, reduceState } from '../algorithms/state';
import { DAY_MS, studyDateOf } from '../algorithms/study-day';
import { weaknessOf } from '../algorithms/weakness';
import { statsConfig } from '../config/stats';
import type { QuestionIndex } from '../questions/question-index';
import type { AnswerRecord, Confidence, MasteryState, QuestionState, Session } from '../types/learning';
import type { Question } from '../types/question';

export type ConfidenceCounts = Record<Confidence, number>;
const zeroConfidence = (): ConfidenceCounts => ({ high: 0, medium: 0, low: 0, unknown: 0 });
const ratio = (part: number, total: number): number | null => (total === 0 ? null : part / total);

export interface StatsInput {
  readonly answers: readonly AnswerRecord[];
  readonly states: ReadonlyMap<string, QuestionState>;
  readonly index: QuestionIndex;
  readonly now: Date;
  readonly config: AlgorithmConfig;
}

export function answerStudyDate(answer: AnswerRecord, config: AlgorithmConfig): string {
  return studyDateOf(Date.parse(answer.answeredAt), answer.timezoneOffsetMin, config.studyDay.boundaryHour);
}

/** 今日の学習日（端末の今のタイムゾーン） */
export function todayStudyDate(now: Date, config: AlgorithmConfig): string {
  return studyDateOf(now.getTime(), now.getTimezoneOffset(), config.studyDay.boundaryHour);
}

/** YYYY-MM-DD に日数を足す */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 連続学習日数。今日まだ学習していなければ昨日までの連続（U-10 の提案） */
export function streakOf(studyDates: ReadonlySet<string>, today: string): number {
  let day = studyDates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (studyDates.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

/** 現在の問題データにある問題の回答と、孤立履歴の件数 */
export function splitOrphans(answers: readonly AnswerRecord[], index: QuestionIndex): { kept: AnswerRecord[]; orphans: number } {
  const kept = answers.filter((answer) => index.byId.has(answer.questionId));
  return { kept, orphans: answers.length - kept.length };
}

export interface Overview {
  readonly questionCount: number;
  readonly totalAnswers: number;
  readonly correctAnswers: number;
  readonly correctRate: number | null;
  /** 1回以上回答した問題数 */
  readonly learnedQuestions: number;
  readonly mastery: Readonly<Record<MasteryState, number>>;
  /** 自信度の分布（全回答） */
  readonly confidence: ConfidenceCounts;
  /** 正誤 × 自信度（C-703） */
  readonly matrix: { readonly correct: ConfidenceCounts; readonly incorrect: ConfidenceCounts };
  /** 正解のうち「自信なし」「全く分からない」の割合 */
  readonly shakyCorrectRate: number | null;
  /** 各問題の最新の回答の正答率 */
  readonly latestCorrectRate: number | null;
  readonly studyDays: number;
  readonly streak: number;
  readonly todayAnswers: number;
  /** 削除された問題の回答（集計の対象外） */
  readonly orphanAnswers: number;
}

export function computeOverview({ answers, states, index, now, config }: StatsInput): Overview {
  const { kept, orphans } = splitOrphans(answers, index);
  const confidence = zeroConfidence();
  const matrix = { correct: zeroConfidence(), incorrect: zeroConfidence() };
  const dates = new Set<string>();
  const latest = new Map<string, AnswerRecord>();
  const today = todayStudyDate(now, config);
  let correct = 0;
  let todayAnswers = 0;
  for (const answer of kept) {
    confidence[answer.confidence] += 1;
    matrix[answer.isCorrect ? 'correct' : 'incorrect'][answer.confidence] += 1;
    if (answer.isCorrect) correct += 1;
    const date = answerStudyDate(answer, config);
    dates.add(date);
    if (date === today) todayAnswers += 1;
    const prev = latest.get(answer.questionId);
    if (prev === undefined || compareAnswersChronologically(prev, answer) < 0) latest.set(answer.questionId, answer);
  }
  let mastered = 0;
  let learning = 0;
  for (const id of index.ids) {
    const state = states.get(id);
    if (state?.mastery === 'mastered') mastered += 1;
    else if (state !== undefined) learning += 1;
  }
  const latestCorrect = [...latest.values()].filter((answer) => answer.isCorrect).length;
  return {
    questionCount: index.ids.length,
    totalAnswers: kept.length,
    correctAnswers: correct,
    correctRate: ratio(correct, kept.length),
    learnedQuestions: latest.size,
    mastery: { new: index.ids.length - mastered - learning, learning, mastered },
    confidence,
    matrix,
    shakyCorrectRate: ratio(matrix.correct.low + matrix.correct.unknown, correct),
    latestCorrectRate: ratio(latestCorrect, latest.size),
    studyDays: dates.size,
    streak: streakOf(dates, today),
    todayAnswers,
    orphanAnswers: orphans,
  };
}

export interface TrendPoint {
  /** 期間の始まり（日ごとならその日） */
  readonly from: string;
  readonly to: string;
  readonly answers: number;
  readonly correct: number;
}

function countByDate(answers: readonly AnswerRecord[], config: AlgorithmConfig): Map<string, { answers: number; correct: number }> {
  const counts = new Map<string, { answers: number; correct: number }>();
  for (const answer of answers) {
    const date = answerStudyDate(answer, config);
    const entry = counts.get(date) ?? { answers: 0, correct: 0 };
    entry.answers += 1;
    if (answer.isCorrect) entry.correct += 1;
    counts.set(date, entry);
  }
  return counts;
}

/** 推移（日ごと。全期間で日数が多いときは週ごと）。回答のない日も 0 として含める */
export function trendOf(answers: readonly AnswerRecord[], period: number | 'all', today: string, config: AlgorithmConfig): TrendPoint[] {
  const counts = countByDate(answers, config);
  const first =
    period === 'all' ? ([...counts.keys()].sort()[0] ?? today) : addDays(today, -(period - 1));
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY_MS) + 1;
  const step = period === 'all' && days > statsConfig.weeklyAfterDays ? 7 : 1;
  const points: TrendPoint[] = [];
  for (let offset = 0; offset < days; offset += step) {
    const from = addDays(first, offset);
    const to = addDays(first, Math.min(offset + step, days) - 1);
    let total = 0;
    let correct = 0;
    for (let d = 0; d < step && offset + d < days; d += 1) {
      const entry = counts.get(addDays(first, offset + d));
      total += entry?.answers ?? 0;
      correct += entry?.correct ?? 0;
    }
    points.push({ from, to, answers: total, correct });
  }
  return points;
}

export interface CalendarDay {
  readonly date: string;
  readonly answers: number;
}

/** 学習日のカレンダー（月曜始まりの週 × weeks。今日より後の日は null） */
export function calendarOf(answers: readonly AnswerRecord[], today: string, weeks: number, config: AlgorithmConfig): (CalendarDay | null)[][] {
  const counts = countByDate(answers, config);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // 月曜 = 0
  const start = addDays(today, -weekday - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d);
      return date > today ? null : { date, answers: counts.get(date)?.answers ?? 0 };
    }),
  );
}

export interface CategoryRow {
  /** null = 未分類（この軸の値がない問題） */
  readonly value: string | null;
  readonly questionCount: number;
  readonly answeredQuestions: number;
  readonly answers: number;
  readonly correctRate: number | null;
  /** 平均自信度（0〜1） */
  readonly averageConfidence: number | null;
  /** 回答済みの問題の苦手度の平均 */
  readonly weakness: number | null;
  /** 習得済みの割合（問題数に対して） */
  readonly masteredRate: number;
  /** 正答率は高いが自信が低い（C-703） */
  readonly highAccuracyLowConfidence: boolean;
}

export function categoryStatsOf({ answers, states, index, config }: StatsInput, axis: string): CategoryRow[] {
  const answersByQuestion = new Map<string, AnswerRecord[]>();
  for (const answer of splitOrphans(answers, index).kept) {
    const list = answersByQuestion.get(answer.questionId) ?? [];
    list.push(answer);
    answersByQuestion.set(answer.questionId, list);
  }
  const groups = new Map<string | null, string[]>([...(index.categoryValues.get(axis) ?? [])].map((value) => [value, []]));
  for (const id of index.ids) {
    const value = index.byId.get(id)?.categories?.[axis] ?? null;
    const list = groups.get(value) ?? [];
    list.push(id);
    groups.set(value, list);
  }
  return [...groups].map(([value, ids]) => {
    let total = 0;
    let correct = 0;
    let confidenceSum = 0;
    let weaknessSum = 0;
    let answered = 0;
    let mastered = 0;
    for (const id of ids) {
      const list = answersByQuestion.get(id) ?? [];
      total += list.length;
      for (const answer of list) {
        if (answer.isCorrect) correct += 1;
        confidenceSum += statsConfig.confidenceScore[answer.confidence];
      }
      const state = states.get(id);
      if (state !== undefined) {
        answered += 1;
        weaknessSum += weaknessOf(state, config);
        if (state.mastery === 'mastered') mastered += 1;
      }
    }
    const correctRate = ratio(correct, total);
    const averageConfidence = ratio(confidenceSum, total);
    return {
      value,
      questionCount: ids.length,
      answeredQuestions: answered,
      answers: total,
      correctRate,
      averageConfidence,
      weakness: ratio(weaknessSum, answered),
      masteredRate: ids.length === 0 ? 0 : mastered / ids.length,
      highAccuracyLowConfidence:
        correctRate !== null &&
        averageConfidence !== null &&
        correctRate >= statsConfig.highAccuracy &&
        averageConfidence < statsConfig.lowConfidence,
    };
  });
}

export interface QuestionSummary {
  readonly question: Question;
  readonly mastery: MasteryState;
  readonly attempts: number;
  readonly correctCount: number;
  readonly lastAnsweredAt?: string;
  readonly dueAt?: string;
  readonly weakness: number | null;
  readonly isWeak: boolean;
}

export function questionSummariesOf(
  states: ReadonlyMap<string, QuestionState>,
  index: QuestionIndex,
  config: AlgorithmConfig,
): QuestionSummary[] {
  return index.ids.flatMap((id): QuestionSummary[] => {
    const question = index.byId.get(id);
    if (question === undefined) return [];
    const state = states.get(id);
    if (state === undefined) return [{ question, mastery: 'new', attempts: 0, correctCount: 0, weakness: null, isWeak: false }];
    const weakness = weaknessOf(state, config);
    return [
      {
        question,
        mastery: state.mastery,
        attempts: state.attempts,
        correctCount: state.correctCount,
        lastAnsweredAt: state.lastAnsweredAt,
        dueAt: state.dueAt,
        weakness,
        isWeak: state.mastery === 'learning' && weakness >= config.selection.weakThreshold,
      },
    ];
  });
}

export interface HistoryFilter {
  readonly mastery: MasteryState | 'all';
  readonly weakOnly: boolean;
  /** カテゴリーで絞る（value が null なら未分類） */
  readonly category?: { readonly axis: string; readonly value: string | null };
  readonly text: string;
}

export function filterSummaries(list: readonly QuestionSummary[], filter: HistoryFilter): QuestionSummary[] {
  const text = filter.text.trim();
  return list.filter((item) => {
    if (filter.mastery !== 'all' && item.mastery !== filter.mastery) return false;
    if (filter.weakOnly && !item.isWeak) return false;
    if (filter.category !== undefined && (item.question.categories?.[filter.category.axis] ?? null) !== filter.category.value) return false;
    if (text !== '' && !item.question.question.includes(text) && !item.question.answer.includes(text)) return false;
    return true;
  });
}

export interface AttentionItem {
  readonly questionId: string;
  /** 確信的誤答 / 低自信の正解 */
  readonly kind: 'confidentError' | 'shakyCorrect';
  readonly confidence: Confidence;
}

export interface SessionReport {
  readonly answered: number;
  readonly correct: number;
  readonly confidence: ConfidenceCounts;
  /** 要注意: 自信ありで間違えた問題と、正解でも自信がなかった問題（出題順） */
  readonly attention: readonly AttentionItem[];
  readonly newlyMastered: readonly string[];
  readonly demoted: readonly string[];
}

/**
 * セッション結果（screen-design.md「6」）。
 * questionAnswers は、セッションに出た問題それぞれの全回答（他のセッションを含む）。
 */
export function sessionReportOf(
  session: Session,
  questionAnswers: ReadonlyMap<string, readonly AnswerRecord[]>,
  config: AlgorithmConfig,
): SessionReport {
  const confidence = zeroConfidence();
  const attention: AttentionItem[] = [];
  const newlyMastered: string[] = [];
  const demoted: string[] = [];
  let answered = 0;
  let correct = 0;
  for (const item of session.items) {
    const all = [...(questionAnswers.get(item.questionId) ?? [])].sort(compareAnswersChronologically);
    const mine = all.filter((answer) => answer.sessionId === session.id);
    const answer = mine[0];
    if (answer === undefined) continue;
    answered += 1;
    if (answer.isCorrect) correct += 1;
    confidence[answer.confidence] += 1;
    if (isConfidentError(answer)) attention.push({ questionId: item.questionId, kind: 'confidentError', confidence: answer.confidence });
    else if (answer.isCorrect && (answer.confidence === 'low' || answer.confidence === 'unknown')) {
      attention.push({ questionId: item.questionId, kind: 'shakyCorrect', confidence: answer.confidence });
    }
    const firstIndex = all.indexOf(answer);
    const lastIndex = all.indexOf(mine[mine.length - 1] as AnswerRecord);
    const fold = (list: readonly AnswerRecord[]) => {
      let state: QuestionState | undefined;
      for (const entry of list) state = reduceState(state, entry, config);
      return state?.mastery ?? 'new';
    };
    const before = fold(all.slice(0, firstIndex));
    const after = fold(all.slice(0, lastIndex + 1));
    if (before !== 'mastered' && after === 'mastered') newlyMastered.push(item.questionId);
    if (before === 'mastered' && after !== 'mastered') demoted.push(item.questionId);
  }
  return { answered, correct, confidence, attention, newlyMastered, demoted };
}
