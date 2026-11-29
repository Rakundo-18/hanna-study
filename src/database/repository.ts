/**
 * IndexedDB への読み書き。判断（どの値を書くか）は呼び出し側（services / algorithms）が決め、ここでは扱わない。
 *
 * 回答記録（answers）は追記のみ。更新・削除する関数は作らない（C-302, ADR-0003）。
 */
import type { AnswerRecord, QuestionState, Session, SessionStatus } from '../types/learning';
import { DuplicateAnswerError, SessionNotFoundError, isConstraintError } from './errors';
import type { AppDatabase, KeyValueRecord } from './schema';

interface SettleableTransaction {
  readonly done: Promise<void>;
  abort(): void;
}

/** トランザクション内の処理を実行し、途中で失敗したら中止して部分的な書き込みを残さない */
async function settle<T>(tx: SettleableTransaction, work: () => Promise<T>): Promise<T> {
  tx.done.catch(() => undefined); // 失敗は下の catch で扱う
  try {
    const result = await work();
    await tx.done;
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // すでに完了・中止している
    }
    throw error;
  }
}

export interface CommitAnswerInput {
  readonly sessionId: string;
  /** セッションの現在の状態から、保存する回答記録を作る。保存してはいけない場合は例外を投げる */
  readonly buildAnswer: (session: Session) => AnswerRecord;
  readonly nextState: (prev: QuestionState | undefined, answer: AnswerRecord) => QuestionState;
  readonly nextSession: (session: Session, answer: AnswerRecord) => Session;
}

export interface CommitAnswerResult {
  readonly answer: AnswerRecord;
  readonly state: QuestionState;
  readonly session: Session;
}

/**
 * 1回の回答 = 1トランザクション（data-architecture.md）。
 * 回答記録の追記・問題状態の更新・セッション進捗の更新を同時に行い、どれかが失敗したら全部取り消す。
 */
export async function commitAnswer(db: AppDatabase, input: CommitAnswerInput): Promise<CommitAnswerResult> {
  const tx = db.transaction(['answers', 'questionStates', 'sessions'], 'readwrite');
  let attemptKey: string | undefined;
  try {
    return await settle(tx, async () => {
      const sessions = tx.objectStore('sessions');
      const session = await sessions.get(input.sessionId);
      if (session === undefined) throw new SessionNotFoundError(input.sessionId);

      const answer = input.buildAnswer(session);
      attemptKey = answer.attemptKey;
      await tx.objectStore('answers').add(answer);

      const states = tx.objectStore('questionStates');
      const state = input.nextState(await states.get(answer.questionId), answer);
      await states.put(state);

      const updatedSession = input.nextSession(session, answer);
      await sessions.put(updatedSession);
      return { answer, state, session: updatedSession };
    });
  } catch (error) {
    if (attemptKey !== undefined && isConstraintError(error)) {
      throw new DuplicateAnswerError(attemptKey);
    }
    throw error;
  }
}

export async function countAnswers(db: AppDatabase): Promise<number> {
  return db.count('answers');
}

export interface RecordCounts {
  readonly answers: number;
  readonly sessions: number;
}

/** 設定画面の「データの件数」。1つの読み取りトランザクションで数える */
export async function countRecords(db: AppDatabase): Promise<RecordCounts> {
  const tx = db.transaction(['answers', 'sessions'], 'readonly');
  const [answers, sessions] = await Promise.all([tx.objectStore('answers').count(), tx.objectStore('sessions').count()]);
  await tx.done;
  return { answers, sessions };
}

export async function getAllAnswers(db: AppDatabase): Promise<AnswerRecord[]> {
  return db.getAll('answers');
}

export async function getAnswersBySession(db: AppDatabase, sessionId: string): Promise<AnswerRecord[]> {
  return db.getAllFromIndex('answers', 'sessionId', sessionId);
}

export async function getAnswersByQuestion(db: AppDatabase, questionId: string): Promise<AnswerRecord[]> {
  return db.getAllFromIndex('answers', 'questionId', questionId);
}

export async function getQuestionState(db: AppDatabase, questionId: string): Promise<QuestionState | undefined> {
  return db.get('questionStates', questionId);
}

export async function getAllQuestionStates(db: AppDatabase): Promise<QuestionState[]> {
  return db.getAll('questionStates');
}

/**
 * 問題状態（派生データ）をすべて置き換える。回答記録から再計算したときに使う。
 * 回答記録には触れない。meta の更新も同じトランザクションで行う。
 */
export async function replaceAllQuestionStates(
  db: AppDatabase,
  states: Iterable<QuestionState>,
  metaEntries: readonly KeyValueRecord[],
): Promise<void> {
  const tx = db.transaction(['questionStates', 'meta'], 'readwrite');
  await settle(tx, async () => {
    const store = tx.objectStore('questionStates');
    await store.clear();
    const meta = tx.objectStore('meta');
    await Promise.all([...[...states].map((state) => store.put(state)), ...metaEntries.map((entry) => meta.put(entry))]);
  });
}

export async function getSession(db: AppDatabase, sessionId: string): Promise<Session | undefined> {
  return db.get('sessions', sessionId);
}

export async function getSessionsByStatus(db: AppDatabase, status: SessionStatus): Promise<Session[]> {
  return db.getAllFromIndex('sessions', 'status', status);
}

/** 新しいセッションを追加し、同時に進行中のセッションを終了扱いにする（1トランザクション） */
export async function insertSession(
  db: AppDatabase,
  session: Session,
  endActiveSession: (active: Session) => Session,
): Promise<void> {
  const tx = db.transaction('sessions', 'readwrite');
  await settle(tx, async () => {
    const store = tx.objectStore('sessions');
    const actives = await store.index('status').getAll('active');
    await Promise.all(actives.map((active) => store.put(endActiveSession(active))));
    await store.add(session);
  });
}

export async function putSessions(db: AppDatabase, sessions: readonly Session[]): Promise<void> {
  if (sessions.length === 0) return;
  const tx = db.transaction('sessions', 'readwrite');
  await settle(tx, async () => {
    await Promise.all(sessions.map((session) => tx.objectStore('sessions').put(session)));
  });
}

export async function getSetting(db: AppDatabase, key: string): Promise<unknown> {
  return (await db.get('settings', key))?.value;
}

export async function putSetting(db: AppDatabase, key: string, value: unknown): Promise<void> {
  await db.put('settings', { key, value });
}

export async function getMeta(db: AppDatabase, key: string): Promise<unknown> {
  return (await db.get('meta', key))?.value;
}

export async function setMeta(db: AppDatabase, entries: readonly KeyValueRecord[]): Promise<void> {
  if (entries.length === 0) return;
  const tx = db.transaction('meta', 'readwrite');
  await settle(tx, async () => {
    await Promise.all(entries.map((entry) => tx.objectStore('meta').put(entry)));
  });
}
