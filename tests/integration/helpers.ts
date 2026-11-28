/**
 * 結合テストの共通部品。fake-indexeddb で IndexedDB を再現する（testing/test-strategy.md）。
 */
import 'fake-indexeddb/auto';
import { algorithmConfig, type AlgorithmConfig } from '../../src/algorithms/config';
import { createDatabaseConnection } from '../../src/database/connection';
import { buildQuestionIndex } from '../../src/questions/question-index';
import { createLearningService, type LearningService } from '../../src/services/learning-service';
import type { Confidence, SelectionSettings, Session } from '../../src/types/learning';
import type { Question, QuestionDataset } from '../../src/types/question';

/** 出題設定（既定: 総合おまかせ・全問題） */
export function selection(count: number, overrides: Partial<SelectionSettings> = {}): SelectionSettings {
  return { mode: 'mix', count, scope: { type: 'all' }, ...overrides };
}

let dbCounter = 0;
export function uniqueDbName(): string {
  dbCounter += 1;
  return `test-${process.pid}-${Date.now()}-${dbCounter}`;
}

export function makeQuestions(count: number): Question[] {
  return Array.from({ length: count }, (_, i) => {
    const n = String(i + 1).padStart(3, '0');
    return { id: `q-${n}`, question: `問題${n}`, answer: `答え${n}` };
  });
}

export function makeDataset(questions: readonly Question[], version = 'v1'): QuestionDataset {
  return { datasetId: 'test', version, source: 'テスト用', questions };
}

/** 進め方を制御できる時計 */
export class TestClock {
  private current: number;
  constructor(iso = '2026-11-28T01:00:00.000Z') {
    this.current = Date.parse(iso);
  }
  now = (): Date => new Date(this.current);
  advance(ms: number): void {
    this.current += ms;
  }
}

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

export interface Harness {
  readonly dbName: string;
  readonly learning: LearningService;
  readonly clock: TestClock;
  readonly db: () => ReturnType<ReturnType<typeof createDatabaseConnection>['get']>;
  readonly index: ReturnType<typeof buildQuestionIndex>;
  close(): void;
}

export function createHarness(options: {
  readonly dataset: QuestionDataset;
  readonly dbName?: string;
  readonly config?: AlgorithmConfig;
  readonly clock?: TestClock;
}): Harness {
  const dbName = options.dbName ?? uniqueDbName();
  const connection = createDatabaseConnection(dbName);
  const index = buildQuestionIndex(options.dataset);
  const clock = options.clock ?? new TestClock();
  let seed = 1;
  const learning = createLearningService({
    connection,
    index,
    config: options.config ?? algorithmConfig,
    clock: clock.now,
    seed: () => seed++,
  });
  return { dbName, learning, clock, index, db: () => connection.get(), close: () => connection.close() };
}

/** セッションの position 番目の問題に回答する */
export function answerAt(
  harness: Harness,
  session: Session,
  position: number,
  options: { readonly isCorrect?: boolean; readonly confidence?: Confidence } = {},
): Promise<Session> {
  const item = session.items[position];
  if (item === undefined) throw new Error(`位置 ${position} の問題がありません`);
  const shownAt = harness.clock.now().toISOString();
  return harness.learning.recordAnswer({
    sessionId: session.id,
    position,
    questionId: item.questionId,
    isCorrect: options.isCorrect ?? true,
    confidence: options.confidence ?? 'high',
    shownAt,
    revealedAt: shownAt,
  });
}
