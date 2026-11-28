import { afterEach, describe, expect, it } from 'vitest';
import { algorithmConfig } from '../../src/algorithms/config';
import { rebuildStates } from '../../src/algorithms/state';
import { reconcileOnStartup } from '../../src/services/maintenance';
import { MINUTE, TestClock, answerAt, createHarness, makeDataset, selection, uniqueDbName, type Harness } from './helpers';

const harnesses: Harness[] = [];
afterEach(() => {
  for (const h of harnesses.splice(0)) h.close();
});
function track(h: Harness): Harness {
  harnesses.push(h);
  return h;
}

const q = (id: string, question = `問題 ${id}`) => ({ id, question, answer: `答え ${id}` });

describe('DB-03: 問題データを更新しても履歴が消えない', () => {
  it('追加・修正・削除があっても回答記録は残り、削除された問題は出題対象から外れる', async () => {
    const dbName = uniqueDbName();
    const clock = new TestClock();
    const v1 = track(createHarness({ dataset: makeDataset([q('q1'), q('q2'), q('q3')], 'v1'), dbName, clock }));

    const firstRun = await reconcileOnStartup(await v1.db(), v1.index, algorithmConfig, clock.now());
    expect(firstRun).toEqual({ rebuiltStates: true, datasetChanged: false, orphanQuestionCount: 0, abandonedSessionCount: 0 });

    let s1 = await v1.learning.startSession(selection(3));
    for (let position = 0; position < 3; position += 1) {
      clock.advance(MINUTE);
      s1 = await answerAt(v1, s1, position);
    }
    expect(s1.status).toBe('completed');
    // 途中で止めたセッション（1問だけ2回目の回答）
    clock.advance(MINUTE);
    const unfinished = await v1.learning.startSession(selection(3));
    const twice = unfinished.items[0]?.questionId ?? '';
    await answerAt(v1, unfinished, 0, { isCorrect: false, confidence: 'high' });
    v1.close();

    // v2: q1 の文言を修正、q2 を削除、q4 を追加
    clock.advance(MINUTE);
    const v2 = track(
      createHarness({ dataset: makeDataset([q('q1', '問題 q1（修正）'), q('q3'), q('q4')], 'v2'), dbName, clock }),
    );
    const report = await reconcileOnStartup(await v2.db(), v2.index, algorithmConfig, clock.now());
    expect(report).toEqual({ rebuiltStates: false, datasetChanged: true, orphanQuestionCount: 1, abandonedSessionCount: 1 });

    const db = await v2.db();
    expect(await db.count('answers')).toBe(4);
    expect(await db.getAllFromIndex('answers', 'questionId', 'q2')).toHaveLength(twice === 'q2' ? 2 : 1);
    expect(await db.get('questionStates', twice)).toMatchObject({ attempts: 2, confidentErrors: 1, lapses: 1 });
    expect(await db.get('questionStates', 'q2')).toBeDefined();
    expect((await db.get('sessions', unfinished.id))?.status).toBe('abandoned');
    expect(await db.get('meta', 'datasetVersion')).toEqual({ key: 'datasetVersion', value: 'v2' });

    // 削除された問題は出ない。q1 は同じ ID なので履歴を引き継ぐ
    let s2 = await v2.learning.startSession(selection(10));
    expect(new Set(s2.items.map((item) => item.questionId))).toEqual(new Set(['q1', 'q3', 'q4']));
    expect(s2.items.find((item) => item.questionId === 'q4')?.bucket).toBe('new');
    for (let position = 0; position < 3; position += 1) {
      clock.advance(MINUTE);
      s2 = await answerAt(v2, s2, position);
    }
    expect(await db.get('questionStates', 'q1')).toMatchObject({ attempts: twice === 'q1' ? 3 : 2 });
    expect(await db.count('answers')).toBe(7);
  });
});

describe('DB-05: パラメータの版が変わったら問題状態を作り直す', () => {
  it('問題状態を回答記録から作り直し、回答記録には触れない', async () => {
    const clock = new TestClock();
    const dataset = makeDataset([q('q1'), q('q2')], 'v1');
    const h = track(createHarness({ dataset, clock }));
    const db = await h.db();
    await reconcileOnStartup(db, h.index, algorithmConfig, clock.now());

    let session = await h.learning.startSession(selection(2));
    session = await answerAt(h, session, 0, { isCorrect: false, confidence: 'high' });
    clock.advance(MINUTE);
    await answerAt(h, session, 1);
    const answersBefore = await db.getAll('answers');

    // 派生データの不整合を作る
    const broken = await db.get('questionStates', 'q1');
    if (broken === undefined) throw new Error('状態がありません');
    await db.put('questionStates', { ...broken, attempts: 99 });

    const next = { ...algorithmConfig, paramsVersion: algorithmConfig.paramsVersion + 1 };
    const report = await reconcileOnStartup(db, h.index, next, clock.now());
    expect(report.rebuiltStates).toBe(true);
    expect(await db.getAll('answers')).toEqual(answersBefore);
    expect(await db.getAll('questionStates')).toEqual([...rebuildStates(answersBefore, next).values()]);
    expect(await db.get('meta', 'paramsVersion')).toEqual({ key: 'paramsVersion', value: next.paramsVersion });

    const again = await reconcileOnStartup(db, h.index, next, clock.now());
    expect(again.rebuiltStates).toBe(false);
  });

  it('Phase 1（paramsVersion 1）の状態は、起動時に復習間隔・習得判定つきの状態へ作り直される', async () => {
    const clock = new TestClock();
    const h = track(createHarness({ dataset: makeDataset([q('q1')], 'v1'), clock }));
    const db = await h.db();
    await db.add('answers', {
      id: 'a-1',
      questionId: 'q1',
      isCorrect: true,
      confidence: 'high',
      answeredAt: '2026-11-27T01:00:00.000Z',
      sessionId: 's-old',
      attemptKey: 's-old:0',
      position: 0,
      mode: 'mix',
      datasetVersion: 'v1',
      timezoneOffsetMin: -540,
    });
    // Phase 1 の形の状態（回数の集計のみ）
    await db.put('questionStates', {
      questionId: 'q1',
      attempts: 1,
      correctCount: 1,
      correctStreak: 1,
      confidentErrors: 0,
      firstAnsweredAt: '2026-11-27T01:00:00.000Z',
      lastAnsweredAt: '2026-11-27T01:00:00.000Z',
      mastery: 'learning',
      paramsVersion: 1,
    } as never);
    await db.put('meta', { key: 'paramsVersion', value: 1 });

    const report = await reconcileOnStartup(db, h.index, algorithmConfig, clock.now());
    expect(report.rebuiltStates).toBe(true);
    expect(await db.get('questionStates', 'q1')).toMatchObject({
      attempts: 1,
      reps: 1,
      intervalDays: 1,
      ease: 2.6,
      // JST 2026-11-27 10:00 の回答 → 翌学習日（11-28）の 4:00 JST
      dueAt: '2026-11-27T19:00:00.000Z',
      mastery: 'learning',
      paramsVersion: algorithmConfig.paramsVersion,
    });
  });
});
