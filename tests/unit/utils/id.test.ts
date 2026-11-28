import { describe, expect, it } from 'vitest';
import { createSessionId, createUuid } from '../../../src/utils/id';

describe('createUuid', () => {
  it('UUID v4 の形式で、重複しない', () => {
    const ids = Array.from({ length: 1000 }, createUuid);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('createSessionId', () => {
  it('ローカル時刻と乱数を含む', () => {
    const id = createSessionId(new Date(2026, 10, 28, 9, 5, 7));
    expect(id).toMatch(/^s-20261128-090507-[0-9a-f]{4}$/);
  });
});
