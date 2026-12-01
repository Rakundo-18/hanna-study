import { describe, expect, it } from 'vitest';
import { convertIchimonSheet } from '../../../scripts/lib/ichimon.ts';
import type { CellValue, Sheet } from '../../../scripts/lib/xlsx.ts';

const HEADER = ['ID', 'テスト', '問番号', '問題文', '答え', '問題の種類', '時代', '分野', '参照する問(同テスト内)', '問題文中の年'];
const SET = { key: 'rekishi6', file: 'x.xlsx' };

type Value = string | number | null;

function sheet(rows: readonly (readonly Value[])[], header: readonly string[] = HEADER): Sheet {
  const map = new Map<number, Map<number, CellValue>>();
  [header, ...rows].forEach((cells, r) => {
    const row = new Map<number, CellValue>();
    cells.forEach((value, c) => {
      if (value === null) return;
      row.set(c, typeof value === 'number' ? { type: 'number', value, raw: String(value) } : { type: 'string', value });
    });
    if (row.size > 0) map.set(r + 1, row);
  });
  return { name: 'S', rows: map };
}

/** ID, テスト, 問番号, 問題文, 答え, 種類, 時代, 分野, 参照, 年 */
const row = (id: string, number: number, question: string, answer: string, ref: Value = null, year: Value = null, test = 'テスト①'): Value[] => [
  id,
  test,
  number,
  question,
  answer,
  '人物名',
  '飛鳥',
  '政治',
  ref,
  year,
];

describe('convertIchimonSheet', () => {
  it('ID に問題集の名前を付け、カテゴリー・参照・補足情報を変換する', () => {
    const result = convertIchimonSheet(
      sheet([
        row('1-001', 1, '蘇我馬子と協力した人物は誰か。', '聖徳太子', null, '593年'),
        row('1-002', 2, '(1)のおばにあたる天皇は誰か。', '推古天皇', 1),
        row('1-003', 3, '(1)が(2)の摂政になった。(1)が建てた寺は。', '法隆寺', '1・2・1'),
      ]),
      SET,
    );
    expect(result.errors).toEqual([]);
    expect(result.normalizedCells).toBe(0);
    expect(result.questions.map((item) => [item.originalId, item.row])).toEqual([
      ['1-001', 2],
      ['1-002', 3],
      ['1-003', 4],
    ]);
    const categories = { テスト: 'テスト①', 問題の種類: '人物名', 時代: '飛鳥', 分野: '政治' };
    expect(result.questions.map((item) => item.question)).toEqual([
      { id: 'rekishi6-1-001', question: '蘇我馬子と協力した人物は誰か。', answer: '聖徳太子', categories, attributes: { 問題文中の年: '593年' } },
      {
        id: 'rekishi6-1-002',
        question: '(1)のおばにあたる天皇は誰か。',
        answer: '推古天皇',
        categories,
        references: [{ id: 'rekishi6-1-001', label: '(1)' }],
      },
      {
        id: 'rekishi6-1-003',
        question: '(1)が(2)の摂政になった。(1)が建てた寺は。',
        answer: '法隆寺',
        categories,
        references: [
          { id: 'rekishi6-1-001', label: '(1)' },
          { id: 'rekishi6-1-002', label: '(2)' },
        ],
      },
    ]);
  });

  it('参照は同じテストの中だけで解決する', () => {
    const result = convertIchimonSheet(
      sheet([row('1-001', 1, 'a', 'b', null, null, 'テスト①'), row('2-001', 1, 'c', 'd', null, null, 'テスト②'), row('2-002', 2, '(1)の', 'e', 1, null, 'テスト②')]),
      SET,
    );
    expect(result.errors).toEqual([]);
    expect(result.questions[2]?.question.references).toEqual([{ id: 'rekishi6-2-001', label: '(1)' }]);
  });

  it('空のセルの項目は作らない。解説の列があれば使う', () => {
    const header = ['ID', '問題文', '答え', '解説', '時代'];
    const result = convertIchimonSheet(sheet([['q1', '問題', '答え', null, null], ['q2', '問題2', '答え2', '解説です', '江戸']], header), SET);
    expect(result.errors).toEqual([]);
    expect(result.questions.map((item) => item.question)).toEqual([
      { id: 'rekishi6-q1', question: '問題', answer: '答え' },
      { id: 'rekishi6-q2', question: '問題2', answer: '答え2', explanation: '解説です', categories: { 時代: '江戸' } },
    ]);
  });

  it('許可された正規化（改行コード・前後の半角空白）だけを行い、数える。全角スペースは残す', () => {
    const result = convertIchimonSheet(sheet([row('1-001', 1, ' 一行目\r\n二行目 ', '　答え')]), SET);
    expect(result.errors).toEqual([]);
    expect(result.normalizedCells).toBe(1);
    expect(result.questions[0]?.question).toMatchObject({ question: '一行目\n二行目', answer: '　答え' });
  });

  it('地理・公民の列（科目・単元・地方・出題形式）もカテゴリーにする。英字を含む元の ID も使える', () => {
    const header = ['ID', '科目', 'テスト', '問番号', '問題文', '答え', '問題の種類', '単元', '地方', '出題形式', '参照する問(同テスト内)'];
    const result = convertIchimonSheet(
      sheet(
        [
          ['G1-001', '地理', '地理①', 1, '地図の上はどの方位か。', '北', '数字・割合・方位', '地図・位置', '全国', '一問一答', null],
          ['G1-002', '地理', '地理①', 2, '(1)の反対は。', '南', '数字・割合・方位', '地図・位置', '全国', '一問一答', 1],
        ],
        header,
      ),
      { key: 'chirikomin', file: 'y.xlsx' },
    );
    expect(result.errors).toEqual([]);
    expect(result.questions[1]?.question).toEqual({
      id: 'chirikomin-G1-002',
      question: '(1)の反対は。',
      answer: '南',
      categories: { 科目: '地理', テスト: '地理①', 問題の種類: '数字・割合・方位', 単元: '地図・位置', 地方: '全国', 出題形式: '一問一答' },
      references: [{ id: 'chirikomin-G1-001', label: '(1)' }],
    });
  });

  it('noValueMarkers の記号はカテゴリーの値なしとして読む（問題文・答えには使わない）', () => {
    const header = ['ID', '科目', '問題文', '答え', '地方'];
    const result = convertIchimonSheet(
      sheet([['K-051', '公民', '国会は何院制か。', '—', '—'], ['G1-001', '地理', '問題', '答え', '関東']], header),
      { key: 'chirikomin', file: 'y.xlsx', noValueMarkers: ['—'] },
    );
    expect(result.errors).toEqual([]);
    expect(result.questions.map((item) => item.question)).toEqual([
      { id: 'chirikomin-K-051', question: '国会は何院制か。', answer: '—', categories: { 科目: '公民' } },
      { id: 'chirikomin-G1-001', question: '問題', answer: '答え', categories: { 科目: '地理', 地方: '関東' } },
    ]);
  });

  it('fixedCategories を全問題に付ける。原本に同じ列があればエラー', () => {
    const fixed = { ...SET, fixedCategories: { 科目: '歴史' } };
    const result = convertIchimonSheet(sheet([row('1-001', 1, '問題', '答え')]), fixed);
    expect(result.errors).toEqual([]);
    expect(result.questions[0]?.question.categories).toEqual({ 科目: '歴史', テスト: 'テスト①', 問題の種類: '人物名', 時代: '飛鳥', 分野: '政治' });

    const conflict = convertIchimonSheet(sheet([['1-001', '地理', '問題', '答え']], ['ID', '科目', '問題文', '答え']), fixed);
    expect(conflict.errors).toEqual([expect.stringContaining('fixedCategories と原本の列の両方')]);
    expect(conflict.questions).toEqual([]);

    const blank = convertIchimonSheet(sheet([row('1-001', 1, '問題', '答え')]), { ...SET, fixedCategories: { 科目: ' ' } });
    expect(blank.errors).toEqual([expect.stringContaining('空か、前後に空白')]);
  });

  it('空の行は読み飛ばす', () => {
    const result = convertIchimonSheet(sheet([row('1-001', 1, 'a', 'b'), [' ', null, null, ''], row('1-002', 2, 'c', 'd')]), SET);
    expect(result.errors).toEqual([]);
    expect(result.questions).toHaveLength(2);
  });

  it.each([
    ['知らない見出し', sheet([row('1-001', 1, 'a', 'b')], [...HEADER, '備考']), /知らない見出し/],
    ['必須の列がない', sheet([['1-001', 'a']], ['ID', '問題文']), /必須の列「答え」/],
    ['参照の列に問番号の列がない', sheet([['1-001', 'a', 'b', 1]], ['ID', '問題文', '答え', '参照する問(同テスト内)']), /問番号/],
    ['答えが数値', sheet([['1-001', 'テスト①', 1, 'a', 1945]]), /「答え」が文字列ではありません/],
    ['問題文が空', sheet([['1-001', 'テスト①', 1, ' ', 'b']]), /「問題文」が空です/],
    ['ID に使えない文字', sheet([row('1 001', 1, 'a', 'b')]), /使えない文字/],
    ['ID が日本語', sheet([row('一の1', 1, 'a', 'b')]), /使えない文字/],
    ['問番号が整数でない', sheet([row('1-001', 1.5, 'a', 'b')]), /1 以上の整数/],
    ['参照を問番号として読めない', sheet([row('1-001', 1, 'a', 'b'), row('1-002', 2, 'c', 'd', '1番')]), /問番号として読めません/],
    ['参照先がない', sheet([row('1-001', 1, '(9)の', 'b', 9)]), /参照先 テスト① の問番号 9 がありません/],
    ['自分自身を参照', sheet([row('1-001', 1, '(1)の', 'b', 1)]), /自分自身/],
    ['ID の重複', sheet([row('1-001', 1, 'a', 'b'), row('1-001', 2, 'c', 'd')]), /ID「1-001」が 2行目と重複/],
    ['テストと問番号の重複', sheet([row('1-001', 1, 'a', 'b'), row('1-002', 1, 'c', 'd')]), /問番号 1 が 2行目と重複/],
  ])('%s → エラー', (_label, input, message) => {
    const result = convertIchimonSheet(input, SET);
    expect(result.errors.join('\n')).toMatch(message);
  });
});
