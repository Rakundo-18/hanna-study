/**
 * 学習のユースケース: 出題設定・セッション開始・回答の記録・進捗の取得。
 * 時刻と乱数はここで生成してアルゴリズムに渡す（algorithms は Date.now() / Math.random() を使わない）。
 */
import type { AlgorithmConfig } from '../algorithms/config';
import { SELECTION_STRATEGY, previewSelection, selectQuestions, type SelectionPreview } from '../algorithms/selection';
import { reduceState } from '../algorithms/state';
import { appConfig } from '../config/app';
import type { DatabaseConnection } from '../database/connection';
import { DuplicateAnswerError } from '../database/errors';
import {
  commitAnswer,
  countAnswers,
  getAllQuestionStates,
  getAnswersBySession,
  getSession,
  getSessionsByStatus,
  getSetting,
  insertSession,
  putSessions,
  putSetting,
} from '../database/repository';
import { SETTING_KEYS, type AppDatabase } from '../database/schema';
import type { QuestionIndex } from '../questions/question-index';
import {
  CONFIDENCE_LEVELS,
  type AnswerRecord,
  type Confidence,
  type QuestionState,
  type SelectionSettings,
  type Session,
} from '../types/learning';
import { createSessionId, createUuid } from '../utils/id';
import { createSeed, createSeededRandom } from '../utils/random';
import { AnswerOutOfOrderError, NoQuestionsError, SessionNotActiveError } from './errors';
import { SELECTION_MODES, candidatesForScope, normalizeSelection } from './scope';

export interface LearningServiceDeps {
  readonly connection: DatabaseConnection;
  readonly index: QuestionIndex;
  readonly config: AlgorithmConfig;
  readonly clock: () => Date;
  /** 出題の乱数の種（テストで固定できるように差し替え可能） */
  readonly seed?: () => number;
}

export interface RecordAnswerInput {
  readonly sessionId: string;
  readonly position: number;
  readonly questionId: string;
  readonly isCorrect: boolean;
  readonly confidence: Confidence;
  readonly shownAt: string;
  readonly revealedAt: string;
}

export interface HomeSummary {
  readonly answerCount: number;
  /** 中断中（続きから再開できる）のセッション */
  readonly activeSession: Session | null;
  /** 前回の出題設定（なければ既定値） */
  readonly lastSelection: SelectionSettings;
}

export interface SessionResult {
  readonly session: Session;
  readonly answeredCount: number;
  readonly correctCount: number;
}

export interface SelectionPlan extends SelectionPreview {
  /** 出題範囲に入る問題数 */
  readonly targetCount: number;
}

export interface LearningService {
  getHomeSummary(): Promise<HomeSummary>;
  /** 前回の出題設定（なければ既定値） */
  getLastSelection(): Promise<SelectionSettings>;
  /** 出題設定画面の「対象 N 問 → M 問出題」と内訳の目安 */
  planSelection(settings: SelectionSettings): Promise<SelectionPlan>;
  startSession(settings: SelectionSettings): Promise<Session>;
  getSession(sessionId: string): Promise<Session | undefined>;
  recordAnswer(input: RecordAnswerInput): Promise<Session>;
  getSessionResult(sessionId: string): Promise<SessionResult | undefined>;
}

function endSession(session: Session, status: 'completed' | 'abandoned', at: string): Session {
  return { ...session, status, updatedAt: at, endedAt: at };
}

/**
 * 中断セッションの終了判定（PROPOSED: U-12）。
 * 最後の回答から期限を過ぎたもの、または問題データの版が変わったものを終了扱いにする。
 */
export function isSessionStale(session: Session, now: Date, datasetVersion: string): boolean {
  if (session.datasetVersion !== datasetVersion) return true;
  const lastActivity = Date.parse(session.updatedAt);
  return now.getTime() - lastActivity > appConfig.sessionExpiryHours * 60 * 60 * 1000;
}

/** 期限切れ・データ更新で続けられなくなった中断セッションを終了扱いにする。終了させた件数を返す */
export async function expireStaleSessions(db: AppDatabase, now: Date, datasetVersion: string): Promise<number> {
  const stale = (await getSessionsByStatus(db, 'active')).filter((session) =>
    isSessionStale(session, now, datasetVersion),
  );
  const at = now.toISOString();
  await putSessions(
    db,
    stale.map((session) => endSession(session, 'abandoned', at)),
  );
  return stale.length;
}

async function loadStates(db: AppDatabase): Promise<Map<string, QuestionState>> {
  return new Map((await getAllQuestionStates(db)).map((state) => [state.questionId, state]));
}

function assertSettings(settings: SelectionSettings): void {
  if (!SELECTION_MODES.includes(settings.mode)) throw new RangeError(`出題モードが不正です: ${String(settings.mode)}`);
  if (!Number.isInteger(settings.count) || settings.count < 1) throw new RangeError(`出題数は 1 以上の整数にしてください: ${settings.count}`);
}

export function createLearningService({ connection, index, config, clock, seed = createSeed }: LearningServiceDeps): LearningService {
  const datasetVersion = index.dataset.version;

  return {
    async getHomeSummary() {
      const db = await connection.get();
      await expireStaleSessions(db, clock(), datasetVersion);
      const [answerCount, actives, lastSelection] = await Promise.all([
        countAnswers(db),
        getSessionsByStatus(db, 'active'),
        getSetting(db, SETTING_KEYS.lastSelection),
      ]);
      const activeSession = actives.reduce<Session | null>(
        (latest, session) => (latest === null || session.updatedAt > latest.updatedAt ? session : latest),
        null,
      );
      return { answerCount, activeSession, lastSelection: normalizeSelection(lastSelection, index) };
    },

    async getLastSelection() {
      return normalizeSelection(await getSetting(await connection.get(), SETTING_KEYS.lastSelection), index);
    },

    async planSelection(settings) {
      assertSettings(settings);
      const db = await connection.get();
      const candidates = candidatesForScope(index, settings.scope);
      const preview = previewSelection({
        candidates,
        states: await loadStates(db),
        mode: settings.mode,
        count: settings.count,
        now: clock(),
        config,
      });
      return { ...preview, targetCount: candidates.length };
    },

    async startSession(settings) {
      assertSettings(settings);
      const db = await connection.get();
      const now = clock();
      const at = now.toISOString();
      const selectionSeed = seed();
      const selection = selectQuestions({
        candidates: candidatesForScope(index, settings.scope),
        states: await loadStates(db),
        mode: settings.mode,
        count: settings.count,
        now,
        rng: createSeededRandom(selectionSeed),
        config,
      });
      if (selection.actual === 0) throw new NoQuestionsError();

      const session: Session = {
        id: createSessionId(now),
        mode: settings.mode,
        requestedCount: selection.requested,
        actualCount: selection.actual,
        scope: settings.scope,
        items: selection.items,
        answeredCount: 0,
        status: 'active',
        startedAt: at,
        updatedAt: at,
        datasetVersion,
        paramsVersion: config.paramsVersion,
        selectionStrategy: SELECTION_STRATEGY,
        selectionSeed,
      };
      // 新しく始めたら、中断中のセッションは終了扱いにする（回答済みの記録はそのまま残る）
      await insertSession(db, session, (active) => endSession(active, 'abandoned', at));
      await putSetting(db, SETTING_KEYS.lastSelection, settings);
      return session;
    },

    async getSession(sessionId) {
      return getSession(await connection.get(), sessionId);
    },

    async recordAnswer(input) {
      if (!CONFIDENCE_LEVELS.includes(input.confidence)) {
        throw new RangeError(`自信度の値が不正です: ${String(input.confidence)}`);
      }
      const db = await connection.get();
      const now = clock();
      const at = now.toISOString();

      const { session } = await commitAnswer(db, {
        sessionId: input.sessionId,
        buildAnswer: (current): AnswerRecord => {
          if (current.status !== 'active') throw new SessionNotActiveError(current.id, current.status);
          const attemptKey = `${current.id}:${input.position}`;
          if (input.position < current.answeredCount) throw new DuplicateAnswerError(attemptKey);
          const item = current.items[input.position];
          if (input.position !== current.answeredCount || item === undefined || item.questionId !== input.questionId) {
            throw new AnswerOutOfOrderError(
              `出題順と一致しない回答です（位置 ${input.position}、問題 ${input.questionId}、回答済み ${current.answeredCount}）`,
            );
          }
          return {
            id: createUuid(),
            questionId: input.questionId,
            isCorrect: input.isCorrect,
            confidence: input.confidence,
            answeredAt: at,
            sessionId: current.id,
            attemptKey,
            position: input.position,
            mode: current.mode,
            ...(item.bucket !== undefined ? { bucket: item.bucket } : {}),
            shownAt: input.shownAt,
            revealedAt: input.revealedAt,
            datasetVersion,
            timezoneOffsetMin: now.getTimezoneOffset(),
          };
        },
        nextState: (prev, answer) => reduceState(prev, answer, config),
        nextSession: (current) => {
          const answeredCount = current.answeredCount + 1;
          const progressed: Session = { ...current, answeredCount, updatedAt: at };
          return answeredCount >= current.actualCount ? endSession(progressed, 'completed', at) : progressed;
        },
      });
      return session;
    },

    async getSessionResult(sessionId) {
      const db = await connection.get();
      const session = await getSession(db, sessionId);
      if (session === undefined) return undefined;
      const answers = await getAnswersBySession(db, sessionId);
      return {
        session,
        answeredCount: answers.length,
        correctCount: answers.filter((answer) => answer.isCorrect).length,
      };
    },
  };
}
