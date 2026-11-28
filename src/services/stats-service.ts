/**
 * 統計のユースケース（Phase 3）。集計そのものは statistics.ts の純粋関数。
 * 画面はここを通して集計する（アルゴリズムの設定や DB を直接扱わない）。
 */
import type { AlgorithmConfig } from '../algorithms/config';
import { compareAnswersChronologically } from '../algorithms/state';
import { statsConfig } from '../config/stats';
import type { DatabaseConnection } from '../database/connection';
import { getAllAnswers, getAllQuestionStates, getAnswersByQuestion, getQuestionState, getSession } from '../database/repository';
import type { QuestionIndex } from '../questions/question-index';
import type { AnswerRecord, QuestionState, Session } from '../types/learning';
import type { Question } from '../types/question';
import {
  calendarOf,
  categoryStatsOf,
  computeOverview,
  questionSummariesOf,
  sessionReportOf,
  splitOrphans,
  todayStudyDate,
  trendOf,
  type CalendarDay,
  type CategoryRow,
  type Overview,
  type QuestionSummary,
  type SessionReport,
  type TrendPoint,
} from './statistics';

/** 統計の元データ（読み込んだ時点のもの） */
export interface StatsSnapshot {
  readonly answers: readonly AnswerRecord[];
  readonly states: ReadonlyMap<string, QuestionState>;
  readonly now: Date;
}

export interface QuestionHistory {
  readonly question: Question;
  readonly state?: QuestionState;
  /** 新しい順 */
  readonly answers: readonly AnswerRecord[];
}

export interface StatsService {
  loadSnapshot(): Promise<StatsSnapshot>;
  overview(snapshot: StatsSnapshot): Overview;
  trend(snapshot: StatsSnapshot, period: number | 'all'): TrendPoint[];
  calendar(snapshot: StatsSnapshot): (CalendarDay | null)[][];
  categoryRows(snapshot: StatsSnapshot, axis: string): CategoryRow[];
  summaries(snapshot: StatsSnapshot): QuestionSummary[];
  sessionReport(sessionId: string): Promise<{ session: Session; report: SessionReport } | undefined>;
  questionHistory(questionId: string): Promise<QuestionHistory | undefined>;
}

export interface StatsServiceDeps {
  readonly connection: DatabaseConnection;
  readonly index: QuestionIndex;
  readonly config: AlgorithmConfig;
  readonly clock: () => Date;
}

export function createStatsService({ connection, index, config, clock }: StatsServiceDeps): StatsService {
  const kept = (snapshot: StatsSnapshot) => splitOrphans(snapshot.answers, index).kept;
  const today = (snapshot: StatsSnapshot) => todayStudyDate(snapshot.now, config);

  return {
    async loadSnapshot() {
      const db = await connection.get();
      const [answers, states] = await Promise.all([getAllAnswers(db), getAllQuestionStates(db)]);
      return { answers, states: new Map(states.map((state) => [state.questionId, state])), now: clock() };
    },
    overview: (snapshot) => computeOverview({ ...snapshot, index, config }),
    trend: (snapshot, period) => trendOf(kept(snapshot), period, today(snapshot), config),
    calendar: (snapshot) => calendarOf(kept(snapshot), today(snapshot), statsConfig.calendarWeeks, config),
    categoryRows: (snapshot, axis) => categoryStatsOf({ ...snapshot, index, config }, axis),
    summaries: (snapshot) => questionSummariesOf(snapshot.states, index, config),

    async sessionReport(sessionId) {
      const db = await connection.get();
      const session = await getSession(db, sessionId);
      if (session === undefined) return undefined;
      const ids = session.items.map((item) => item.questionId);
      const lists = await Promise.all(ids.map((id) => getAnswersByQuestion(db, id)));
      const questionAnswers = new Map(ids.map((id, i) => [id, lists[i] ?? []]));
      return { session, report: sessionReportOf(session, questionAnswers, config) };
    },

    async questionHistory(questionId) {
      const question = index.byId.get(questionId);
      if (question === undefined) return undefined;
      const db = await connection.get();
      const [state, answers] = await Promise.all([getQuestionState(db, questionId), getAnswersByQuestion(db, questionId)]);
      return {
        question,
        ...(state !== undefined ? { state } : {}),
        answers: [...answers].sort(compareAnswersChronologically).reverse(),
      };
    },
  };
}
