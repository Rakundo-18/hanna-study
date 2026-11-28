import { describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../src/database/connection';
import { DB_VERSION, migrations } from '../../src/database/migrations';
import { uniqueDbName } from './helpers';

describe('IndexedDB スキーマ（版 1）', () => {
  it('版の番号は移行処理の数と一致する', () => {
    expect(DB_VERSION).toBe(migrations.length);
    expect(DB_VERSION).toBe(1);
  });

  it('DB-04（版 1）: 新規作成で5つのストアと、設計どおりのキー・インデックスができる', async () => {
    const db = await openAppDatabase(uniqueDbName());
    try {
      expect([...db.objectStoreNames].sort()).toEqual(['answers', 'meta', 'questionStates', 'sessions', 'settings']);
      const tx = db.transaction(['answers', 'questionStates', 'sessions', 'settings', 'meta']);

      const answers = tx.objectStore('answers');
      expect(answers.keyPath).toBe('id');
      expect([...answers.indexNames].sort()).toEqual(['answeredAt', 'attemptKey', 'questionId', 'sessionId']);
      expect(answers.index('attemptKey').unique).toBe(true);
      expect(answers.index('questionId').unique).toBe(false);

      const states = tx.objectStore('questionStates');
      expect(states.keyPath).toBe('questionId');
      expect([...states.indexNames].sort()).toEqual(['dueAt', 'mastery']);

      const sessions = tx.objectStore('sessions');
      expect(sessions.keyPath).toBe('id');
      expect([...sessions.indexNames].sort()).toEqual(['startedAt', 'status']);

      expect(tx.objectStore('settings').keyPath).toBe('key');
      expect(tx.objectStore('meta').keyPath).toBe('key');
      await tx.done;
    } finally {
      db.close();
    }
  });

  it('閉じて開き直しても記録が残る', async () => {
    const name = uniqueDbName();
    const first = await openAppDatabase(name);
    await first.put('meta', { key: 'probe', value: 42 });
    first.close();

    const second = await openAppDatabase(name);
    try {
      expect(await second.get('meta', 'probe')).toEqual({ key: 'probe', value: 42 });
    } finally {
      second.close();
    }
  });
});
