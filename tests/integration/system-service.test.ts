import { afterEach, describe, expect, it } from 'vitest';
import { createDatabaseConnection } from '../../src/database/connection';
import { createSystemService } from '../../src/services/system-service';
import type { PlatformEnv } from '../../src/services/storage-status';
import { answerAt, createHarness, makeDataset, makeQuestions, selection, type Harness } from './helpers';

const platform: PlatformEnv = {
  storage: { persisted: async () => false, persist: async () => false, estimate: async () => ({ usage: 4096, quota: 1_000_000 }) },
  matchesMedia: () => false,
  navigatorStandalone: undefined,
};

let harness: Harness | null = null;
afterEach(() => {
  harness?.close();
  harness = null;
});

describe('設定画面のデータ（PWA-06）', () => {
  it('問題数・回答の記録・学習した回数・問題データの版を数える。数えても記録は変わらない', async () => {
    const dataset = makeDataset(makeQuestions(5), 'v7');
    harness = createHarness({ dataset });
    const session = await harness.learning.startSession(selection(3));
    await answerAt(harness, session, 0, { isCorrect: true, confidence: 'high' });

    const connection = createDatabaseConnection(harness.dbName);
    const system = createSystemService({ connection, index: harness.index, origin: 'main', platform });
    const summary = await system.dataSummary();
    expect(summary).toEqual({ questionCount: 5, datasetVersion: 'v7', origin: 'main', answerCount: 1, sessionCount: 1 });
    expect(await system.dataSummary()).toEqual(summary);
    expect(await system.storageStatus()).toEqual({ persistence: 'denied', usageBytes: 4096, quotaBytes: 1_000_000 });
    expect(system.displayMode()).toBe('browser');
    connection.close();
  });
});
