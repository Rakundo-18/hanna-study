import { describe, expect, it } from 'vitest';
import { algorithmConfig as config } from '../../../src/algorithms/config';
import { rebuildStates } from '../../../src/algorithms/state';
import { buildQuestionIndex } from '../../../src/questions/question-index';
import {
  calendarOf,
  categoryStatsOf,
  computeOverview,
  filterSummaries,
  questionSummariesOf,
  sessionReportOf,
  streakOf,
  trendOf,
} from '../../../src/services/statistics';
import type { AnswerRecord, Confidence, Session } from '../../../src/types/learning';

const index = buildQuestionIndex({
  datasetId: 'test',
  version: 'v1',
  source: 'テスト',
  categoryAxes: ['時代'],
  questions: [
    { id: 'a', question: '江戸の問題', answer: '答えA', categories: { 時代: '江戸' } },
    { id: 'b', question: '明治の問題', answer: '答えB', categories: { 時代: '明治' } },
    { id: 'c', question: '江戸の問題2', answer: '答えC', categories: { 時代: '江戸' } },
    { id: 'd', question: '未分類の問題', answer: '答えD' },
  ],
});

let n = 0;
/** JST の日時（例: "11-28 10:00"）で回答記録を作る */
function answer(questionId: string, isCorrect: boolean, confidence: Confidence, jst: string, sessionId = 's-1'): AnswerRecord {
  n += 1;
  const [md, hm] = jst.split(' ');
  const answeredAt = new Date(Date.parse(`2026-${md}T${hm}:00+09:00`)).toISOString();
  return {
    id: `a-${n}`,
    questionId,
    isCorrect,
    confidence,
    answeredAt,
    sessionId,
    attemptKey: `${sessionId}:${n}`,
    position: n,
    mode: 'mix',
    datasetVersion: 'v1',
    timezoneOffsetMin: -540,
  };
}

const jst = (text: string) => new Date(Date.parse(`2026-${text.replace(' ', 'T')}:00+09:00`));

function input(answers: AnswerRecord[], now: string) {
  return { answers, states: rebuildStates(answers, config), index, now: jst(now), config };
}

describe('基本統計', () => {
  it('STAT-01: 総回答数・正答率・学習済み問題数・習得状態の内訳・最新の回答の正答率', () => {
    const answers = [
      answer('a', true, 'high', '11-26 10:00'),
      answer('a', false, 'medium', '11-27 10:00'),
      answer('b', true, 'low', '11-27 10:05'),
      answer('c', true, 'high', '11-28 10:00'),
    ];
    const overview = computeOverview(input(answers, '11-28 12:00'));
    expect(overview).toMatchObject({
      questionCount: 4,
      totalAnswers: 4,
      correctAnswers: 3,
      correctRate: 0.75,
      learnedQuestions: 3,
      mastery: { new: 1, learning: 3, mastered: 0 },
      confidence: { high: 2, medium: 1, low: 1, unknown: 0 },
      studyDays: 3,
      todayAnswers: 1,
      orphanAnswers: 0,
    });
    // 最新の回答: a は不正解、b・c は正解
    expect(overview.latestCorrectRate).toBeCloseTo(2 / 3);
    expect(computeOverview(input([], '11-28 12:00'))).toMatchObject({ totalAnswers: 0, correctRate: null, streak: 0 });
  });

  it('STAT-02: 連続学習日数は学習日（午前4時区切り）で数え、今日まだなら昨日までの連続', () => {
    const answers = [
      answer('a', true, 'high', '11-26 10:00'),
      answer('b', true, 'high', '11-28 03:00'), // 午前4時前 → 11-27 の学習日
      answer('c', true, 'high', '11-28 10:00'),
    ];
    expect(computeOverview(input(answers, '11-28 12:00'))).toMatchObject({ streak: 3, studyDays: 3, todayAnswers: 1 });
    expect(computeOverview(input(answers, '11-29 10:00')).streak).toBe(3);
    expect(computeOverview(input(answers, '11-30 10:00')).streak).toBe(0);
    // 11-29 02:00 は 11-28 の学習日なので、11-29 の朝の時点では今日の回答は 0
    expect(computeOverview(input([...answers, answer('a', true, 'high', '11-29 02:00')], '11-29 10:00'))).toMatchObject({
      streak: 3,
      todayAnswers: 0,
    });
    expect(streakOf(new Set(['2026-11-27', '2026-11-28']), '2026-11-28')).toBe(2);
  });

  it('STAT-03: 正誤 × 自信度のマトリクスと、正解なのに自信がない回答の割合', () => {
    const answers = [
      answer('a', true, 'high', '11-28 10:00'),
      answer('b', true, 'low', '11-28 10:01'),
      answer('c', true, 'unknown', '11-28 10:02'),
      answer('d', false, 'high', '11-28 10:03'),
      answer('a', false, 'unknown', '11-28 10:04'),
    ];
    const overview = computeOverview(input(answers, '11-28 12:00'));
    expect(overview.matrix).toEqual({
      correct: { high: 1, medium: 0, low: 1, unknown: 1 },
      incorrect: { high: 1, medium: 0, low: 0, unknown: 1 },
    });
    expect(overview.shakyCorrectRate).toBeCloseTo(2 / 3);
  });

  it('STAT-05: 問題データから消えた問題の回答は統計に混ぜず、件数だけ返す', () => {
    const answers = [answer('a', true, 'high', '11-28 10:00'), answer('removed', false, 'high', '11-28 10:01')];
    const overview = computeOverview(input(answers, '11-28 12:00'));
    expect(overview).toMatchObject({ totalAnswers: 1, correctRate: 1, learnedQuestions: 1, orphanAnswers: 1 });
    expect(overview.mastery).toEqual({ new: 3, learning: 1, mastered: 0 });
    expect(categoryStatsOf(input(answers, '11-28 12:00'), '時代').reduce((sum, row) => sum + row.answers, 0)).toBe(1);
  });
});

describe('詳細統計', () => {
  it('STAT-04: カテゴリー別の正答率・平均自信度・苦手度・習得率。「正答率は高いが自信が低い」に印', () => {
    const answers = [
      answer('a', true, 'low', '11-28 10:00'),
      answer('c', true, 'unknown', '11-28 10:01'),
      answer('b', false, 'high', '11-28 10:02'),
    ];
    const rows = categoryStatsOf(input(answers, '11-28 12:00'), '時代');
    expect(rows.map((row) => row.value)).toEqual(['江戸', '明治', null]);
    const [edo, meiji, none] = rows;
    expect(edo).toMatchObject({ questionCount: 2, answeredQuestions: 2, answers: 2, correctRate: 1, masteredRate: 0, highAccuracyLowConfidence: true });
    expect(edo?.averageConfidence).toBeCloseTo(1 / 6);
    expect(edo?.weakness).toBeCloseTo((0.4 + 0.6) / 2);
    expect(meiji).toMatchObject({ correctRate: 0, averageConfidence: 1, highAccuracyLowConfidence: false });
    expect(none).toMatchObject({ questionCount: 1, answers: 0, correctRate: null, weakness: null });
  });

  it('推移: 期間内の日を 0 も含めて並べる。全期間で日数が多いときは週ごと', () => {
    const answers = [answer('a', true, 'high', '11-26 10:00'), answer('b', false, 'high', '11-28 10:00'), answer('c', true, 'low', '11-28 11:00')];
    expect(trendOf(answers, 7, '2026-11-28', config).map((p) => [p.from, p.answers, p.correct])).toEqual([
      ['2026-11-22', 0, 0],
      ['2026-11-23', 0, 0],
      ['2026-11-24', 0, 0],
      ['2026-11-25', 0, 0],
      ['2026-11-26', 1, 1],
      ['2026-11-27', 0, 0],
      ['2026-11-28', 2, 1],
    ]);
    expect(trendOf(answers, 'all', '2026-11-28', config)).toHaveLength(3);
    const weekly = trendOf([answer('a', true, 'high', '08-01 10:00'), ...answers], 'all', '2026-11-28', config);
    expect(weekly[0]).toMatchObject({ from: '2026-08-01', to: '2026-08-07', answers: 1 });
    expect(weekly.reduce((sum, p) => sum + p.answers, 0)).toBe(4);
    expect(weekly.at(-1)?.to).toBe('2026-11-28');
  });

  it('学習日のカレンダー: 月曜始まりの週ごと。今日より後の日は空', () => {
    // 2026-11-28 は土曜日
    const weeks = calendarOf([answer('a', true, 'high', '11-23 10:00')], '2026-11-28', 2, config);
    expect(weeks).toHaveLength(2);
    expect(weeks[0]?.[0]?.date).toBe('2026-11-16');
    expect(weeks[1]?.[0]).toEqual({ date: '2026-11-23', answers: 1 });
    expect(weeks[1]?.[5]?.date).toBe('2026-11-28');
    expect(weeks[1]?.[6]).toBeNull();
  });

  it('問題履歴の一覧と絞り込み（習得状態・苦手のみ・カテゴリー・文字）', () => {
    const answers = [answer('a', false, 'high', '11-28 10:00'), answer('b', true, 'high', '11-28 10:01')];
    const list = questionSummariesOf(rebuildStates(answers, config), index, config);
    expect(list.map((item) => [item.question.id, item.mastery, item.isWeak])).toEqual([
      ['a', 'learning', true],
      ['b', 'learning', false],
      ['c', 'new', false],
      ['d', 'new', false],
    ]);
    const all = { mastery: 'all' as const, weakOnly: false, text: '' };
    expect(filterSummaries(list, { ...all, mastery: 'new' }).map((item) => item.question.id)).toEqual(['c', 'd']);
    expect(filterSummaries(list, { ...all, weakOnly: true }).map((item) => item.question.id)).toEqual(['a']);
    expect(filterSummaries(list, { ...all, category: { axis: '時代', value: '江戸' } }).map((item) => item.question.id)).toEqual(['a', 'c']);
    expect(filterSummaries(list, { ...all, category: { axis: '時代', value: null } }).map((item) => item.question.id)).toEqual(['d']);
    expect(filterSummaries(list, { ...all, text: '答えB' }).map((item) => item.question.id)).toEqual(['b']);
  });
});

describe('セッション結果', () => {
  it('正解数・自信度の内訳・要注意の問題・習得済みになった／学習中に戻った問題', () => {
    const before = [
      answer('a', true, 'high', '11-26 10:00', 's-0'),
      answer('a', true, 'high', '11-26 11:00', 's-0'),
      answer('b', true, 'high', '11-25 10:00', 's-0'),
      answer('b', true, 'high', '11-26 10:00', 's-0'),
      answer('b', true, 'medium', '11-27 10:00', 's-0'),
    ];
    const mine = [
      answer('a', true, 'medium', '11-28 10:00', 's-1'), // a: 3件目で習得済みに
      answer('b', false, 'high', '11-28 10:01', 's-1'), // b: 習得済みから学習中へ（確信的誤答）
      answer('c', true, 'low', '11-28 10:02', 's-1'), // 低自信の正解
    ];
    const session = { id: 's-1', items: [{ questionId: 'a' }, { questionId: 'b' }, { questionId: 'c' }] } as unknown as Session;
    const byQuestion = new Map<string, AnswerRecord[]>();
    for (const item of [...before, ...mine]) byQuestion.set(item.questionId, [...(byQuestion.get(item.questionId) ?? []), item]);
    const report = sessionReportOf(session, byQuestion, config);
    expect(report).toEqual({
      answered: 3,
      correct: 2,
      confidence: { high: 1, medium: 1, low: 1, unknown: 0 },
      attention: [
        { questionId: 'b', kind: 'confidentError', confidence: 'high' },
        { questionId: 'c', kind: 'shakyCorrect', confidence: 'low' },
      ],
      newlyMastered: ['a'],
      demoted: ['b'],
    });
  });
});
