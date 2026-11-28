import { afterEach, describe, expect, it } from 'vitest';
import { reduceState } from '../../src/algorithms/state';
import { commitAnswer } from '../../src/database/repository';
import {
  AnswerOutOfOrderError,
  DuplicateAnswerError,
  SessionNotActiveError,
  SessionNotFoundError,
} from '../../src/services/errors';
import type { AnswerRecord } from '../../src/types/learning';
import { HOUR, MINUTE, answerAt, createHarness, makeDataset, makeQuestions, type Harness } from './helpers';

let harness: Harness;
afterEach(() => harness.close());

function setup(questionCount = 5): Harness {
  harness = createHarness({ dataset: makeDataset(makeQuestions(questionCount)) });
  return harness;
}

describe('セッションの開始', () => {
  it('暫定の選び方で出題順を決め、進行中として保存する', async () => {
    const h = setup(5);
    const session = await h.learning.startSession({ count: 3 });
    expect(session).toMatchObject({
      mode: 'mix',
      requestedCount: 3,
      actualCount: 3,
      scope: { type: 'all' },
      answeredCount: 0,
      status: 'active',
      datasetVersion: 'v1',
      paramsVersion: 1,
      selectionStrategy: 'interim-v1',
    });
    expect(session.items.map((item) => item.questionId)).toEqual(['q-001', 'q-002', 'q-003']);
    expect(await h.learning.getSession(session.id)).toEqual(session);
  });

  it('C-409: 出題数が問題数を超えたら問題数に合わせる', async () => {
    const h = setup(4);
    const session = await h.learning.startSession({ count: 10 });
    expect(session).toMatchObject({ requestedCount: 10, actualCount: 4 });
  });

  it('新しく始めると、中断中のセッションは終了扱いになり、回答記録は残る', async () => {
    const h = setup(5);
    const first = await h.learning.startSession({ count: 3 });
    await answerAt(h, first, 0);
    h.clock.advance(MINUTE);
    const second = await h.learning.startSession({ count: 3 });

    expect((await h.learning.getSession(first.id))?.status).toBe('abandoned');
    expect((await h.learning.getHomeSummary()).activeSession?.id).toBe(second.id);
    expect((await h.learning.getHomeSummary()).answerCount).toBe(1);
    // 回答済みの問題は後回しになる
    expect(second.items.map((item) => item.questionId)).toEqual(['q-002', 'q-003', 'q-004']);
  });
});

describe('回答の記録', () => {
  it('LEARN-06（サービス）: 1件保存され、問題状態とセッションの進捗が更新される', async () => {
    const h = setup(3);
    const session = await h.learning.startSession({ count: 3 });
    h.clock.advance(MINUTE);
    const updated = await h.learning.recordAnswer({
      sessionId: session.id,
      position: 0,
      questionId: 'q-001',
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
      questionId: 'q-001',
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
    expect(await db.get('questionStates', 'q-001')).toMatchObject({ attempts: 1, correctCount: 1 });
    expect(updated).toMatchObject({ answeredCount: 1, status: 'active', updatedAt: '2026-11-28T01:01:00.000Z' });
  });

  it('最後の問題に回答するとセッションが完了になる', async () => {
    const h = setup(2);
    let session = await h.learning.startSession({ count: 2 });
    session = await answerAt(h, session, 0, { isCorrect: false, confidence: 'high' });
    h.clock.advance(MINUTE);
    session = await answerAt(h, session, 1);
    expect(session).toMatchObject({ status: 'completed', answeredCount: 2, endedAt: '2026-11-28T01:01:00.000Z' });
    expect(await h.learning.getSessionResult(session.id)).toMatchObject({ answeredCount: 2, correctCount: 1 });
    expect((await h.learning.getHomeSummary()).activeSession).toBeNull();
  });

  it('LEARN-07: 同じ位置への2回目の保存は拒否され、記録は1件だけ', async () => {
    const h = setup(3);
    const session = await h.learning.startSession({ count: 3 });
    await answerAt(h, session, 0);
    await expect(answerAt(h, session, 0)).rejects.toBeInstanceOf(DuplicateAnswerError);
    expect(await (await h.db()).count('answers')).toBe(1);
  });

  it('LEARN-07: 同時に2回送っても、保存されるのは1件だけ', async () => {
    const h = setup(3);
    const session = await h.learning.startSession({ count: 3 });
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
    const session = await h.learning.startSession({ count: 3 });
    await expect(answerAt(h, session, 1)).rejects.toBeInstanceOf(AnswerOutOfOrderError);
    await expect(
      h.learning.recordAnswer({
        sessionId: session.id,
        position: 0,
        questionId: 'q-003',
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
    const session = await h.learning.startSession({ count: 1 });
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
    const session = await h.learning.startSession({ count: 2 });
    const db = await h.db();
    await expect(
      commitAnswer(db, {
        sessionId: session.id,
        buildAnswer: (current) => ({
          id: 'a-1',
          questionId: 'q-001',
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
        nextState: (prev, answer) => reduceState(prev, answer, { paramsVersion: 1 }),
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
    const session = await h.learning.startSession({ count: 2 });
    const db = await h.db();
    // 同じ attemptKey の記録がすでにある状態を作る
    await db.add('answers', {
      id: 'existing',
      questionId: 'q-001',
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
    const session = await h.learning.startSession({ count: 3 });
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
