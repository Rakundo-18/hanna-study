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
});
