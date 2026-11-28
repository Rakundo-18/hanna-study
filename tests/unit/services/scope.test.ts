import { describe, expect, it } from 'vitest';
import { buildQuestionIndex } from '../../../src/questions/question-index';
import { DEFAULT_SELECTION, axisValueCounts, candidatesForScope, normalizeSelection } from '../../../src/services/scope';
import { createSeed, createSeededRandom } from '../../../src/utils/random';

const index = buildQuestionIndex({
  datasetId: 'test',
  version: 'v1',
  source: 'テスト',
  categoryAxes: ['時代', '分野'],
  questions: [
    { id: 'a', question: '1', answer: 'a', categories: { 時代: '江戸', 分野: '政治' } },
    { id: 'b', question: '2', answer: 'b', categories: { 時代: '明治', 分野: '政治' } },
    { id: 'c', question: '3', answer: 'c', categories: { 時代: '江戸' } },
    { id: 'd', question: '4', answer: 'd' },
  ],
});

describe('出題範囲', () => {
  it('すべて、または1つの軸の中で選んだ値の問題（未分類を含めることもできる）', () => {
    expect(candidatesForScope(index, { type: 'all' })).toEqual(['a', 'b', 'c', 'd']);
    expect(candidatesForScope(index, { type: 'categories', axis: '時代', values: ['江戸'] })).toEqual(['a', 'c']);
    expect(candidatesForScope(index, { type: 'categories', axis: '分野', values: ['政治'], includeUncategorized: true })).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(candidatesForScope(index, { type: 'categories', axis: '時代', values: [] })).toEqual([]);
  });

  it('軸ごとの値の問題数（データに現れた順）と未分類の数', () => {
    expect(axisValueCounts(index, '時代')).toEqual({
      values: [
        { value: '江戸', count: 2 },
        { value: '明治', count: 1 },
      ],
      uncategorized: 1,
    });
    expect(axisValueCounts(index, '分野').uncategorized).toBe(2);
  });

  it('保存されていた設定のうち、今は使えない部分を既定値に戻す', () => {
    expect(normalizeSelection(undefined, index)).toEqual(DEFAULT_SELECTION);
    expect(normalizeSelection({ mode: 'review', count: 30, scope: { type: 'all' } }, index)).toEqual({
      mode: 'review',
      count: 30,
      scope: { type: 'all' },
    });
    // 選択肢にない出題数・不明なモード
    expect(normalizeSelection({ mode: 'x', count: 7, scope: { type: 'all' } }, index)).toEqual(DEFAULT_SELECTION);
    // 消えた値は除き、何も残らなければ「すべて」
    expect(normalizeSelection({ mode: 'mix', count: 10, scope: { type: 'categories', axis: '時代', values: ['江戸', '平成'] } }, index)).toEqual({
      mode: 'mix',
      count: 10,
      scope: { type: 'categories', axis: '時代', values: ['江戸'] },
    });
    expect(normalizeSelection({ mode: 'mix', count: 10, scope: { type: 'categories', axis: '地方', values: ['関東'] } }, index).scope).toEqual({
      type: 'all',
    });
  });
});

describe('乱数', () => {
  it('同じ種なら同じ列、0 以上 1 未満', () => {
    const a = createSeededRandom(123);
    const b = createSeededRandom(123);
    const values = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(values);
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(createSeededRandom(124)()).not.toBe(createSeededRandom(123)());
    expect(Number.isInteger(createSeed())).toBe(true);
  });
});
