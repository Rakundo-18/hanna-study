import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { summarizeDataset, validateDataset, type ValidationResult } from '../../../src/questions/validate';

function dataset(questions: unknown[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { datasetId: 'test', version: '2026-11-28.1', source: 'テスト用', questions, ...extra };
}

function errorsOf(result: ValidationResult) {
  return result.ok ? [] : result.errors;
}

function codes(result: ValidationResult, level: 'error' | 'warning') {
  return (level === 'error' ? errorsOf(result) : result.warnings).map((issue) => issue.code);
}

const AXES = { categoryAxes: ['時代', '分野'] };

describe('validateDataset', () => {
  it('DATA-01: 正しい問題データを読み込める', () => {
    const result = validateDataset(
      dataset(
        [
          {
            id: 'q-0001',
            question: '問題1',
            answer: '答え1',
            explanation: '解説1',
            categories: { 時代: '飛鳥', 分野: '政治' },
            tags: ['t1'],
            attributes: { 問題文中の年: '607年' },
          },
          {
            id: 'q-0002',
            question: '(1)が建てた寺は何か。',
            answer: '答え2',
            categories: { 時代: '飛鳥', 分野: '宗教' },
            references: [{ id: 'q-0001', label: '(1)' }],
          },
        ],
        AXES,
      ),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([]);
    expect(result.dataset.categoryAxes).toEqual(['時代', '分野']);
    expect(result.dataset.questions).toEqual([
      {
        id: 'q-0001',
        question: '問題1',
        answer: '答え1',
        explanation: '解説1',
        categories: { 時代: '飛鳥', 分野: '政治' },
        tags: ['t1'],
        attributes: { 問題文中の年: '607年' },
      },
      {
        id: 'q-0002',
        question: '(1)が建てた寺は何か。',
        answer: '答え2',
        categories: { 時代: '飛鳥', 分野: '宗教' },
        references: [{ id: 'q-0001', label: '(1)' }],
      },
    ]);
  });

  it('DATA-01: 開発用サンプル（data/questions/dev-sample.json）は検証に通り、サンプルの印がある', () => {
    const raw: unknown = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../data/questions/dev-sample.json'), 'utf8'));
    const result = validateDataset(raw);
    expect(errorsOf(result)).toEqual([]);
    if (!result.ok) return;
    // カテゴリーのない問題を意図的に含めている（U-11 の確認用）
    expect(codes(result, 'warning')).toEqual(['category-incomplete']);
    expect(result.dataset.isSample).toBe(true);
    expect(result.dataset.questions.every((question) => question.id.startsWith('sample-'))).toBe(true);
    expect(result.summary.referencingCount).toBeGreaterThan(0);
  });

  it('DATA-02: ID の重複をエラーにする', () => {
    const result = validateDataset(
      dataset([
        { id: 'q-0001', question: '問題1', answer: '答え1' },
        { id: 'q-0002', question: '問題2', answer: '答え2' },
        { id: 'q-0001', question: '問題3', answer: '答え3' },
      ]),
    );
    expect(result.ok).toBe(false);
    expect(errorsOf(result)).toEqual([expect.objectContaining({ code: 'duplicate-id', index: 2, questionId: 'q-0001' })]);
  });

  it.each([
    ['id がない', { question: '問題', answer: '答え' }, 'required-missing'],
    ['question がない', { id: 'q-1', answer: '答え' }, 'required-missing'],
    ['answer が null', { id: 'q-1', question: '問題', answer: null }, 'required-missing'],
    ['question が空文字', { id: 'q-1', question: '', answer: '答え' }, 'empty-string'],
    ['answer が空白だけ', { id: 'q-1', question: '問題', answer: ' \n　' }, 'empty-string'],
    ['id が数値', { id: 1, question: '問題', answer: '答え' }, 'type-invalid'],
    ['answer が数値', { id: 'q-1', question: '問題', answer: 3 }, 'type-invalid'],
    ['explanation が数値', { id: 'q-1', question: '問題', answer: '答え', explanation: 1 }, 'type-invalid'],
    ['explanation が空文字', { id: 'q-1', question: '問題', answer: '答え', explanation: '' }, 'empty-string'],
    ['categories が文字列', { id: 'q-1', question: '問題', answer: '答え', categories: '飛鳥' }, 'type-invalid'],
    ['categories が空', { id: 'q-1', question: '問題', answer: '答え', categories: {} }, 'type-invalid'],
    ['categories の値が空白', { id: 'q-1', question: '問題', answer: '答え', categories: { 時代: ' ' } }, 'type-invalid'],
    ['tags が配列でない', { id: 'q-1', question: '問題', answer: '答え', tags: 'タグ' }, 'type-invalid'],
    ['tags に数値', { id: 'q-1', question: '問題', answer: '答え', tags: ['a', 1] }, 'type-invalid'],
    ['attributes の値が数値', { id: 'q-1', question: '問題', answer: '答え', attributes: { 年: 607 } }, 'type-invalid'],
    ['references の形が不正', { id: 'q-1', question: '問題', answer: '答え', references: ['q-2'] }, 'reference-invalid'],
    ['references が空', { id: 'q-1', question: '問題', answer: '答え', references: [] }, 'reference-invalid'],
    ['自分自身を参照', { id: 'q-1', question: '(1)', answer: '答え', references: [{ id: 'q-1', label: '(1)' }] }, 'reference-invalid'],
    ['問題がオブジェクトでない', '問題', 'question-not-object'],
  ])('DATA-03: %s → エラー', (_label, question, code) => {
    const result = validateDataset(dataset([question], AXES));
    expect(result.ok).toBe(false);
    expect(codes(result, 'error')).toContain(code);
  });

  it('DATA-03: データセット全体の形式不正をエラーにする', () => {
    expect(codes(validateDataset(null), 'error')).toEqual(['dataset-not-object']);
    expect(codes(validateDataset([]), 'error')).toEqual(['dataset-not-object']);
    expect(codes(validateDataset(dataset([], { questions: {} })), 'error')).toEqual(['questions-not-array']);
    expect(codes(validateDataset(dataset([])), 'error')).toEqual(['no-questions']);
    const badMeta = validateDataset({ datasetId: '', version: 1, questions: [{ id: 'q', question: 'a', answer: 'b' }] });
    expect(codes(badMeta, 'error')).toEqual(['dataset-field-invalid', 'dataset-field-invalid', 'dataset-field-invalid']);
    const ok = [{ id: 'q', question: 'a', answer: 'b' }];
    expect(codes(validateDataset(dataset(ok, { isSample: 'yes' })), 'error')).toEqual(['dataset-field-invalid']);
    expect(codes(validateDataset(dataset(ok, { categoryAxes: ['時代', '時代'] })), 'error')).toEqual(['dataset-field-invalid']);
    expect(codes(validateDataset(dataset(ok, { categoryAxes: [] })), 'error')).toEqual(['dataset-field-invalid']);
  });

  it('DATA-03: categoryAxes にない軸のカテゴリー、存在しない参照先をエラーにする', () => {
    const unknownAxis = validateDataset(dataset([{ id: 'q-1', question: 'a', answer: 'b', categories: { 地方: '関東' } }], AXES));
    expect(codes(unknownAxis, 'error')).toEqual(['category-axis-unknown']);
    const noAxes = validateDataset(dataset([{ id: 'q-1', question: 'a', answer: 'b', categories: { 時代: '飛鳥' } }]));
    expect(codes(noAxes, 'error')).toEqual(['category-axis-unknown']);
    const missingRef = validateDataset(
      dataset([{ id: 'q-1', question: '(9)の人物は誰か', answer: 'b', references: [{ id: 'q-9', label: '(9)' }] }]),
    );
    expect(errorsOf(missingRef)).toEqual([expect.objectContaining({ code: 'reference-missing', questionId: 'q-1' })]);
  });

  it('DATA-04: 解説・カテゴリー・タグ・参照がない問題を受け付け、項目を補完しない', () => {
    const result = validateDataset(dataset([{ id: 'q-1', question: '問題', answer: '答え' }]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [question] = result.dataset.questions;
    expect(Object.keys(question ?? {})).toEqual(['id', 'question', 'answer']);
    expect('categoryAxes' in result.dataset).toBe(false);
  });

  it('DATA-05: 問題数・軸ごとのカテゴリー別件数を正しく集計する', () => {
    const result = validateDataset(
      dataset(
        [
          { id: 'q-1', question: '1', answer: 'a', categories: { 時代: '江戸', 分野: '政治' }, explanation: 'e' },
          { id: 'q-2', question: '2', answer: 'b', categories: { 時代: '明治', 分野: '政治' } },
          { id: 'q-3', question: '3', answer: 'c', categories: { 時代: '江戸' }, tags: ['x'] },
          { id: 'q-4', question: '(1)の', answer: 'd', references: [{ id: 'q-1', label: '(1)' }] },
          { id: 'q-5', question: '5', answer: 'e', tags: [] },
        ],
        AXES,
      ),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary).toEqual({
      questionCount: 5,
      categoryCounts: [
        [
          '時代',
          [
            ['江戸', 2],
            ['明治', 1],
          ],
        ],
        ['分野', [['政治', 2]]],
      ],
      uncategorizedCount: 2,
      explanationCount: 1,
      taggedCount: 1,
      referencingCount: 1,
    });
    expect(summarizeDataset(result.dataset)).toEqual(result.summary);
    // 一部の問題にカテゴリーがないことは警告で知らせる（U-11）
    expect(codes(result, 'warning')).toEqual(['category-incomplete', 'category-incomplete']);
  });

  it('DATA-07: 以前の版にあった ID が消えたらエラー。ユーザー確認済みの削除（retiredIds）は許可', () => {
    const questions = [{ id: 'q-1', question: '1', answer: 'a' }];
    const removed = validateDataset(dataset(questions), { registeredIds: ['q-1', 'q-2'] });
    expect(errorsOf(removed)).toEqual([expect.objectContaining({ code: 'id-removed', questionId: 'q-2' })]);

    const retired = validateDataset(dataset(questions), { registeredIds: ['q-1', 'q-2'], retiredIds: ['q-2'] });
    expect(retired.ok).toBe(true);
  });

  it('警告: 未定義の項目・内容の重複・カテゴリーの表記揺れ・前後の空白・問題文にない参照の呼び方', () => {
    const result = validateDataset(
      dataset(
        [
          { id: 'q-1', question: '問題', answer: '答え', categories: { 時代: 'サンプル 地理', 分野: 'a' }, note: 'メモ' },
          { id: 'q-2', question: '問題', answer: '答え', categories: { 時代: 'サンプル地理', 分野: 'a' } },
          { id: 'q-3', question: '別の問題 ', answer: '答え', categories: { 時代: 'x', 分野: 'ＡＢＣ' } },
          {
            id: 'q-4',
            question: '別の問題2',
            answer: '答え',
            categories: { 時代: 'x', 分野: 'abc' },
            references: [{ id: 'q-1', label: '(1)' }],
          },
        ],
        { ...AXES, author: '誰か' },
      ),
    );
    expect(result.ok).toBe(true);
    expect(codes(result, 'warning').sort()).toEqual(
      [
        'category-variant',
        'category-variant',
        'duplicate-content',
        'reference-label-not-in-text',
        'surrounding-whitespace',
        'unknown-field',
        'unknown-field',
      ].sort(),
    );
  });

  it('検証は入力を書き換えず、文言をそのまま保持する', () => {
    const questions = [
      {
        id: 'q-1',
        question: '　字下げのある問題文。\n２行目は全角数字、ｶﾀｶﾅ、①、"引用"を含む',
        answer: 'Ａ／ｂ　ｃ',
        explanation: '解説\n\n空行あり',
        categories: { 時代: '昭和(戦前・戦中)' },
      },
    ];
    const raw = dataset(questions, { categoryAxes: ['時代'] });
    const before = JSON.stringify(raw);
    const result = validateDataset(raw);
    expect(JSON.stringify(raw)).toBe(before);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dataset.questions[0]).toEqual(questions[0]);
  });
});
