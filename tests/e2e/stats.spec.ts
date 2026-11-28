/**
 * 統計機能の E2E（Phase 3）。testing/test-cases.md の STAT-* と画面 6〜9。
 */
import { expect, test, type Page } from '@playwright/test';
import { answerCurrent, learningScreen, sample, startWithScope } from './helpers';

const MATH = sample.questions.filter((q) => q.categories?.['分野'] === 'サンプル・算数');

/** 算数の3問を「自信ありで不正解」「正解・自信なし」「正解・自信あり」の順で答える */
async function answerMathSession(page: Page) {
  await startWithScope(page, '分野', ['サンプル・算数']);
  await answerCurrent(page, { correct: false, confidence: 'high', total: MATH.length });
  await answerCurrent(page, { correct: true, confidence: 'low', total: MATH.length });
  await answerCurrent(page, { correct: true, confidence: 'high', total: MATH.length });
}

test('セッション結果: 正解数・自信度の内訳・要注意の問題を出し、同じ設定でもう一度始められる', async ({ page }) => {
  await answerMathSession(page);
  await expect(page.getByTestId('session-result')).toHaveText(`${MATH.length} 問に回答しました（正解 2 問）`);
  await expect(page.getByTestId('result-confidence')).toContainText('自信あり2');
  await expect(page.getByTestId('attention-row')).toHaveCount(2);
  await expect(page.getByTestId('attention-row').first()).toContainText('自信ありで不正解');
  await expect(page.getByTestId('result-mastery')).toContainText('習得済みになった問題 0 問');

  await page.getByTestId('again-button').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
  await expect(page.getByTestId('progress')).toHaveText(`1 / ${MATH.length}`);
});

test('STAT-01〜03: 学習統計に総回答数・正答率・学習済み問題数・連続学習日数・正誤×自信度を出す', async ({ page }) => {
  await answerMathSession(page);
  await page.getByTestId('home-button').tap();
  await page.getByTestId('tab-stats').tap();
  await expect(page.getByTestId('stats-screen')).toBeVisible();
  await expect(page.getByTestId('stat-total')).toHaveText('3');
  await expect(page.getByTestId('stat-correct-rate')).toHaveText('67%');
  await expect(page.getByTestId('stat-learned')).toHaveText(`3 / ${sample.questions.length}`);
  await expect(page.getByTestId('stat-streak')).toHaveText('1 日');
  await expect(page.getByTestId('mastery-bar')).toContainText(`未学習${sample.questions.length - 3}`);
  const matrix = page.getByTestId('confidence-matrix');
  await expect(matrix.locator('tbody tr').first()).toContainText('○ 正解');
  await expect(matrix.locator('tbody tr').nth(1)).toContainText('× 不正解');
  await expect(page.getByTestId('trend-answers')).toBeVisible();
  await page.getByTestId('period-30').tap();
  await expect(page.getByTestId('study-calendar')).toBeVisible();
  // タブでホームに戻れる
  await page.getByTestId('tab-home').tap();
  await expect(page.getByTestId('home-screen')).toBeVisible();
});

test('STAT-04: カテゴリー別統計で軸ごとに正答率と平均自信度を別々に出す', async ({ page }) => {
  await answerMathSession(page);
  await page.goto('/#/stats/categories');
  await expect(page.getByTestId('category-stats-screen')).toBeVisible();
  const math = page.locator('[data-testid="category-row"][data-value="サンプル・算数"]');
  await expect(math).toContainText(`${MATH.length} 問 ・ 回答 3 回`);
  await expect(math).toContainText('正答率');
  await expect(math).toContainText('平均自信度');
  await expect(page.locator('[data-testid="category-row"][data-value=""]')).toContainText('未分類');
  await page.getByTestId('sort-weakness').tap();
  await expect(page.getByTestId('category-row').first()).toHaveAttribute('data-value', 'サンプル・算数');
});

test('問題履歴: 絞り込み・検索ができ、1問の回答履歴と次の復習予定を出す', async ({ page }) => {
  await answerMathSession(page);
  await page.goto('/#/stats/questions');
  await expect(page.getByTestId('history-count')).toHaveText(`${sample.questions.length} 問`);
  await page.getByTestId('history-weak-only').tap();
  await expect(page.getByTestId('history-count')).toHaveText('2 問');
  await page.getByTestId('history-weak-only').tap();
  await page.getByTestId('history-search').fill(MATH[0]?.answer ?? '');
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await page.getByTestId('history-row').tap();
  await expect(page.getByTestId('question-detail')).toContainText(MATH[0]?.question ?? '');
  await expect(page.getByTestId('answer-history-row')).toHaveCount(1);
  await expect(page.getByTestId('question-due')).not.toHaveText('—');
  await page.getByTestId('back-button').tap();
  await expect(page.getByTestId('question-history-screen')).toBeVisible();
});
