import { describe, expect, it } from 'vitest';
import { parseRoute, routeToHash } from '../../../src/app/router';

describe('ハッシュルーター', () => {
  it('画面の指定を相互に変換できる', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('#/')).toEqual({ name: 'home' });
    expect(parseRoute('#/unknown')).toEqual({ name: 'home' });
    expect(parseRoute('#/learn/s-20261128-090507-ab12')).toEqual({ name: 'learn', sessionId: 's-20261128-090507-ab12' });
    expect(parseRoute(routeToHash({ name: 'learn', sessionId: 'a/b c' }))).toEqual({ name: 'learn', sessionId: 'a/b c' });
  });

  it('学習外の画面（選択・統計・設定）を往復できる', () => {
    for (const route of [
      { name: 'select' },
      { name: 'stats' },
      { name: 'statsCategories' },
      { name: 'statsQuestions' },
      { name: 'statsQuestions', questionId: 'rekishi6-1-001' },
      { name: 'settings' },
    ] as const) {
      expect(parseRoute(routeToHash(route))).toEqual(route);
    }
  });
});
