import { afterEach, describe, expect, it } from 'vitest';
import { rebuildStates } from '../../src/algorithms/state';
import { reconcileOnStartup } from '../../src/services/maintenance';
import { MINUTE, TestClock, answerAt, createHarness, makeDataset, uniqueDbName, type Harness } from './helpers';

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

    const firstRun = await reconcileOnStartup(await v1.db(), v1.index, { paramsVersion: 1 }, clock.now());
    expect(firstRun).toEqual({ rebuiltStates: true, datasetChanged: false, orphanQuestionCount: 0, abandonedSessionCount: 0 });

    let s1 = await v1.learning.startSession({ count: 3 });
    for (let position = 0; position < 3; position += 1) {
      clock.advance(MINUTE);
      s1 = await answerAt(v1, s1, position);
    }
    expect(s1.status).toBe('completed');
    // 途中で止めたセッション（q1 に2回目の回答）
    clock.advance(MINUTE);
    const unfinished = await v1.learning.startSession({ count: 3 });
    expect(unfinished.items[0]?.questionId).toBe('q1');
    await answerAt(v1, unfinished, 0, { isCorrect: false, confidence: 'high' });
    v1.close();

    // v2: q1 の文言を修正、q2 を削除、q4 を追加
    clock.advance(MINUTE);
    const v2 = track(
      createHarness({ dataset: makeDataset([q('q1', '問題 q1（修正）'), q('q3'), q('q4')], 'v2'), dbName, clock }),
    );
    const report = await reconcileOnStartup(await v2.db(), v2.index, { paramsVersion: 1 }, clock.now());
    expect(report).toEqual({ rebuiltStates: false, datasetChanged: true, orphanQuestionCount: 1, abandonedSessionCount: 1 });

    const db = await v2.db();
    expect(await db.count('answers')).toBe(4);
    expect(await db.getAllFromIndex('answers', 'questionId', 'q2')).toHaveLength(1);
    expect(await db.get('questionStates', 'q1')).toMatchObject({ attempts: 2, confidentErrors: 1 });
    expect(await db.get('questionStates', 'q2')).toMatchObject({ attempts: 1 });
    expect((await db.get('sessions', unfinished.id))?.status).toBe('abandoned');
    expect(await db.get('meta', 'datasetVersion')).toEqual({ key: 'datasetVersion', value: 'v2' });

    // 新しい問題が先、削除された問題は出ない。q1 は同じ ID なので履歴を引き継ぐ
    let s2 = await v2.learning.startSession({ count: 10 });
    expect(s2.items.map((item) => item.questionId)).toEqual(['q4', 'q3', 'q1']);
    for (let position = 0; position < 3; position += 1) {
      clock.advance(MINUTE);
      s2 = await answerAt(v2, s2, position);
    }
    expect(await db.get('questionStates', 'q1')).toMatchObject({ attempts: 3, correctStreak: 1 });
    expect(await db.count('answers')).toBe(7);
  });
});

describe('パラメータの版が変わったときの再計算（DB-05 の基盤）', () => {
  it('問題状態を回答記録から作り直し、回答記録には触れない', async () => {
    const clock = new TestClock();
    const dataset = makeDataset([q('q1'), q('q2')], 'v1');
    const h = track(createHarness({ dataset, clock }));
    const db = await h.db();
    await reconcileOnStartup(db, h.index, { paramsVersion: 1 }, clock.now());

    let session = await h.learning.startSession({ count: 2 });
    session = await answerAt(h, session, 0, { isCorrect: false, confidence: 'high' });
    clock.advance(MINUTE);
    await answerAt(h, session, 1);
    const answersBefore = await db.getAll('answers');

    // 派生データの不整合を作る
    const broken = await db.get('questionStates', 'q1');
    if (broken === undefined) throw new Error('状態がありません');
    await db.put('questionStates', { ...broken, attempts: 99 });

    const report = await reconcileOnStartup(db, h.index, { paramsVersion: 2 }, clock.now());
    expect(report.rebuiltStates).toBe(true);
    expect(await db.getAll('answers')).toEqual(answersBefore);
    const expected = [...rebuildStates(answersBefore, { paramsVersion: 2 }).values()];
    expect(await db.getAll('questionStates')).toEqual(expected);
    expect(await db.get('meta', 'paramsVersion')).toEqual({ key: 'paramsVersion', value: 2 });

    const again = await reconcileOnStartup(db, h.index, { paramsVersion: 2 }, clock.now());
    expect(again.rebuiltStates).toBe(false);
  });
});
