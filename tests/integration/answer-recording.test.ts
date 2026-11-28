import { afterEach, describe, expect, it } from 'vitest';
import { algorithmConfig } from '../../src/algorithms/config';
import { reduceState } from '../../src/algorithms/state';
import { commitAnswer } from '../../src/database/repository';
import {
  AnswerOutOfOrderError,
  DuplicateAnswerError,
  NoQuestionsError,
  SessionNotActiveError,
  SessionNotFoundError,
} from '../../src/services/errors';
import type { AnswerRecord, Session } from '../../src/types/learning';
import { HOUR, MINUTE, answerAt, createHarness, makeDataset, makeQuestions, selection, type Harness } from './helpers';

let harness: Harness;
afterEach(() => harness.close());

function setup(questionCount = 5): Harness {
  harness = createHarness({ dataset: makeDataset(makeQuestions(questionCount)) });
  return harness;
}

const ids = (session: Session) => session.items.map((item) => item.questionId);

describe('セッションの開始', () => {
  it('出題を決めて進行中として保存し、前回の設定として覚える', async () => {
    const h = setup(5);
    const session = await h.learning.startSession(selection(10, { mode: 'weak' }));
    expect(session).toMatchObject({
      mode: 'weak',
      requestedCount: 10,
      actualCount: 5,
      scope: { type: 'all' },
      answeredCount: 0,
      status: 'active',
      datasetVersion: 'v1',
      paramsVersion: algorithmConfig.paramsVersion,
      selectionStrategy: 'bucket-weighted-v1',
      selectionSeed: 1,
    });
    // 初回はすべて未学習
    expect(new Set(ids(session))).toEqual(new Set(['q-001', 'q-002', 'q-003', 'q-004', 'q-005']));
    expect(session.items.every((item) => item.bucket === 'new')).toBe(true);
    expect(await h.learning.getSession(session.id)).toEqual(session);
    expect(await h.learning.getLastSelection()).toEqual(selection(10, { mode: 'weak' }));
    expect((await h.learning.getHomeSummary()).lastSelection).toEqual(selection(10, { mode: 'weak' }));
  });

  it('C-409: 出題数が問題数を超えたら問題数に合わせる。出題範囲に問題がなければ始めない', async () => {
    const h = setup(4);
    const session = await h.learning.startSession(selection(10));
    expect(session).toMatchObject({ requestedCount: 10, actualCount: 4 });
    await expect(
      h.learning.startSession(selection(10, { scope: { type: 'categories', axis: '時代', values: ['江戸'] } })),
    ).rejects.toBeInstanceOf(NoQuestionsError);
  });

  it('新しく始めると中断中のセッションは終了扱いになり、回答記録は残る。未学習の問題が優先される', async () => {
    const h = setup(5);
    const first = await h.learning.startSession(selection(3));
    await answerAt(h, first, 0);
    const answered = first.items[0]?.questionId;
    h.clock.advance(MINUTE);
    const second = await h.learning.startSession(selection(3));

    expect((await h.learning.getSession(first.id))?.status).toBe('abandoned');
    const summary = await h.learning.getHomeSummary();
    expect(summary.activeSession?.id).toBe(second.id);
    expect(summary.answerCount).toBe(1);
    // 回答済み（翌日まで復習時期でない）の問題より、未学習の問題が選ばれる（C-408）
    expect(ids(second)).not.toContain(answered);
    expect(second.items.every((item) => item.bucket === 'new')).toBe(true);
  });

  it('出題設定画面の見積もり: 対象問題数・出題数・内訳', async () => {
    const h = setup(6);
    const plan = await h.learning.planSelection(selection(10));
    expect(plan).toMatchObject({ targetCount: 6, requested: 10, actual: 6, fallback: 0 });
    expect(plan.planned).toEqual({ weak: 0, due: 0, new: 6, mastered: 0, upcoming: 0 });
  });
});

describe('回答の記録', () => {
  it('LEARN-06（サービス）: 1件保存され、問題状態とセッションの進捗が更新される', async () => {
    const h = setup(3);
    const session = await h.learning.startSession(selection(3));
    const questionId = session.items[0]?.questionId ?? '';
    h.clock.advance(MINUTE);
    const updated = await h.learning.recordAnswer({
      sessionId: session.id,
      position: 0,
      questionId,
      isCorrect: true,
      confidence: 'low',
      shownAt: '2026-11-28T01:00:10.000Z',
      revealedAt: '2026-11-28T01:00:40.000Z',
    });

    const db = await h.db();
    const answers = await db.getAll('answers');
    expect(answers).toHaveLength(1);
    expect(answers[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      questionId,
      isCorrect: true,
      confidence: 'low',
      answeredAt: '2026-11-28T01:01:00.000Z',
      sessionId: session.id,
      attemptKey: `${session.id}:0`,
      position: 0,
      mode: 'mix',
      bucket: 'new',
      shownAt: '2026-11-28T01:00:10.000Z',
      revealedAt: '2026-11-28T01:00:40.000Z',
      datasetVersion: 'v1',
      timezoneOffsetMin: new Date('2026-11-28T01:01:00.000Z').getTimezoneOffset(),
    } satisfies AnswerRecord);
    expect(await db.get('questionStates', questionId)).toMatchObject({ attempts: 1, correctCount: 1, reps: 0, intervalDays: 1 });
    expect(updated).toMatchObject({ answeredCount: 1, status: 'active', updatedAt: '2026-11-28T01:01:00.000Z' });
  });

  it('最後の問題に回答するとセッションが完了になる', async () => {
    const h = setup(2);
    let session = await h.learning.startSession(selection(2));
    session = await answerAt(h, session, 0, { isCorrect: false, confidence: 'high' });
    h.clock.advance(MINUTE);
    session = await answerAt(h, session, 1);
    expect(session).toMatchObject({ status: 'completed', answeredCount: 2, endedAt: '2026-11-28T01:01:00.000Z' });
    expect(await h.learning.getSessionResult(session.id)).toMatchObject({ answeredCount: 2, correctCount: 1 });
    expect((await h.learning.getHomeSummary()).activeSession).toBeNull();
  });

  it('LEARN-07: 同じ位置への2回目の保存は拒否され、記録は1件だけ', async () => {
    const h = setup(3);
    const session = await h.learning.startSession(selection(3));
    await answerAt(h, session, 0);
    await expect(answerAt(h, session, 0)).rejects.toBeInstanceOf(DuplicateAnswerError);
    expect(await (await h.db()).count('answers')).toBe(1);
  });

  it('LEARN-07: 同時に2回送っても、保存されるのは1件だけ', async () => {
    const h = setup(3);
    const session = await h.learning.startSession(selection(3));
    const results = await Promise.allSettled([answerAt(h, session, 0), answerAt(h, session, 0)]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status === 'rejected' && rejected.reason).toBeInstanceOf(DuplicateAnswerError);
    const db = await h.db();
    expect(await db.count('answers')).toBe(1);
    expect((await db.get('sessions', session.id))?.answeredCount).toBe(1);
  });

  it('出題順と合わない回答は保存しない', async () => {
    const h = setup(3);
    const session = await h.learning.startSession(selection(3));
    await expect(answerAt(h, session, 1)).rejects.toBeInstanceOf(AnswerOutOfOrderError);
    await expect(
      h.learning.recordAnswer({
        sessionId: session.id,
        position: 0,
        questionId: session.items[1]?.questionId ?? '',
        isCorrect: true,
        confidence: 'high',
        shownAt: '2026-11-28T01:00:00.000Z',
        revealedAt: '2026-11-28T01:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(AnswerOutOfOrderError);
    expect(await (await h.db()).count('answers')).toBe(0);
  });

  it('LEARN-09（サービス）: 保存できない場合は例外で知らせ、何も書き込まない', async () => {
    const h = setup(2);
    const session = await h.learning.startSession(selection(1));
    await answerAt(h, session, 0);
    // 完了済みのセッション
    await expect(answerAt(h, { ...session, items: [...session.items, { questionId: 'q-002' }] }, 1)).rejects.toBeInstanceOf(
      SessionNotActiveError,
    );
    // 存在しないセッション
    await expect(answerAt(h, { ...session, id: 'missing' }, 0)).rejects.toBeInstanceOf(SessionNotFoundError);
    // 不正な自信度
    await expect(
      h.learning.recordAnswer({
        sessionId: session.id,
        position: 0,
        questionId: 'q-001',
        isCorrect: true,
        confidence: 'very-high' as never,
        shownAt: '2026-11-28T01:00:00.000Z',
        revealedAt: '2026-11-28T01:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(RangeError);
    expect(await (await h.db()).count('answers')).toBe(1);
  });
});

describe('DB-06: トランザクション途中の失敗で部分的な書き込みが残らない', () => {
  it('セッションの更新で失敗したら、回答記録・問題状態も書き込まれない', async () => {
    const h = setup(2);
    const session = await h.learning.startSession(selection(2));
    const db = await h.db();
    await expect(
      commitAnswer(db, {
        sessionId: session.id,
        buildAnswer: (current) => ({
          id: 'a-1',
          questionId: current.items[0]?.questionId ?? '',
          isCorrect: true,
          confidence: 'high',
          answeredAt: '2026-11-28T01:00:00.000Z',
          sessionId: current.id,
          attemptKey: `${current.id}:0`,
          position: 0,
          mode: 'mix',
          datasetVersion: 'v1',
          timezoneOffsetMin: -540,
        }),
        nextState: (prev, answer) => reduceState(prev, answer, algorithmConfig),
        nextSession: () => {
          throw new Error('途中で失敗');
        },
      }),
    ).rejects.toThrow('途中で失敗');

    expect(await db.count('answers')).toBe(0);
    expect(await db.count('questionStates')).toBe(0);
    expect((await db.get('sessions', session.id))?.answeredCount).toBe(0);
  });

  it('回答記録の一意制約で失敗したら、問題状態・セッションは更新されない', async () => {
    const h = setup(2);
    const session = await h.learning.startSession(selection(2));
    const db = await h.db();
    // 同じ attemptKey の記録がすでにある状態を作る
    await db.add('answers', {
      id: 'existing',
      questionId: session.items[0]?.questionId ?? '',
      isCorrect: false,
      confidence: 'unknown',
      answeredAt: '2026-11-28T00:59:00.000Z',
      sessionId: session.id,
      attemptKey: `${session.id}:0`,
      position: 0,
      mode: 'mix',
      datasetVersion: 'v1',
      timezoneOffsetMin: -540,
    });

    await expect(answerAt(h, session, 0)).rejects.toBeInstanceOf(DuplicateAnswerError);
    expect(await db.count('answers')).toBe(1);
    expect(await db.count('questionStates')).toBe(0);
    expect((await db.get('sessions', session.id))?.answeredCount).toBe(0);
  });
});

describe('中断と再開（PROPOSED: U-12）', () => {
  it('中断中のセッションはホームから続きを再開でき、24時間たつと終了扱いになる', async () => {
    const h = setup(3);
    const session = await h.learning.startSession(selection(3));
    await answerAt(h, session, 0);

    h.clock.advance(23 * HOUR);
    const summary = await h.learning.getHomeSummary();
    expect(summary.activeSession).toMatchObject({ id: session.id, answeredCount: 1 });

    h.clock.advance(2 * HOUR);
    expect((await h.learning.getHomeSummary()).activeSession).toBeNull();
    expect((await h.learning.getSession(session.id))?.status).toBe('abandoned');
    expect((await h.learning.getHomeSummary()).answerCount).toBe(1);
  });
});
