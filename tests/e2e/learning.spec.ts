/**
 * 学習フローの E2E（WebKit + iPad 縦・横）。testing/test-cases.md の LEARN-*, DB-01。
 */
import { expect, test } from '@playwright/test';
import {
  SESSION_SIZE,
  answerCurrent,
  currentQuestionId,
  learningScreen,
  rapidTaps,
  sample,
  sampleQuestion,
  startLearning,
  startWithScope,
  storedAnswers,
  storedSessions,
} from './helpers';

test('ホームに開発用サンプルであることを表示し、1タップで学習を始められる', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('sample-notice')).toBeVisible();
  await expect(page.getByTestId('home-stats')).toHaveText(`問題 ${sample.questions.length} 問 ・ 回答記録 0 件`);
  await page.getByTestId('start-button').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
});

test('LEARN-01 / LEARN-02: 問題表示時は答えが DOM になく、「答えを見る」で表示される', async ({ page }) => {
  await startLearning(page);
  const question = sampleQuestion(await currentQuestionId(page));

  await expect(page.getByTestId('question-text')).toHaveText(question.question);
  await expect(page.getByTestId('answer-section')).toHaveCount(0);
  expect(await page.content()).not.toContain(question.answer);

  await page.getByTestId('reveal-button').tap();
  await expect(page.getByTestId('answer-text')).toHaveText(question.answer);
  await expect(page.getByTestId('question-text')).toBeVisible();
});

test('LEARN-03: 解説があれば表示し、なければ解説欄を出さない', async ({ page }) => {
  await startLearning(page);
  let checkedWith = false;
  let checkedWithout = false;
  // 出題順は無作為。サンプル16問中、解説ありは7問・なしは9問なので、10問のうちに両方が必ず出る
  for (let i = 0; i < SESSION_SIZE; i += 1) {
    const question = sampleQuestion(await currentQuestionId(page));
    await page.getByTestId('reveal-button').tap();
    if (question.explanation === undefined) {
      await expect(page.getByTestId('explanation')).toHaveCount(0);
      checkedWithout = true;
    } else {
      await expect(page.getByTestId('explanation')).toContainText(question.explanation.split('\n')[0] ?? '');
      checkedWith = true;
    }
    if (checkedWith && checkedWithout) break;
    await page.getByTestId('judge-correct').tap();
    await page.getByTestId('confidence-high').tap();
    await expect(learningScreen(page)).toHaveAttribute('data-position', String(i + 1));
  }
  expect(checkedWith && checkedWithout).toBe(true);
});

test('LEARN-11: 別の問題を前提にした問題は、参照先の問題文と答えを添えて表示する（C-110）', async ({ page }) => {
  // 参照のある問題（sample-016）を必ず含むよう、出題範囲を「サンプル・地理」にする
  const scoped = sample.questions.filter((q) => q.categories?.['分野'] === 'サンプル・地理');
  await startWithScope(page, '分野', ['サンプル・地理']);
  for (let i = 0; i < scoped.length; i += 1) {
    const question = sampleQuestion(await currentQuestionId(page));
    if (question.references === undefined) {
      await expect(page.getByTestId('question-references')).toHaveCount(0);
      await answerCurrent(page, { total: scoped.length });
      continue;
    }
    const blocks = page.getByTestId('question-reference');
    await expect(blocks).toHaveCount(question.references.length);
    for (const [n, ref] of question.references.entries()) {
      const target = sampleQuestion(ref.id);
      await expect(blocks.nth(n)).toContainText(`参照 ${ref.label}`);
      await expect(blocks.nth(n)).toContainText(target.question);
      await expect(blocks.nth(n)).toContainText(target.answer);
    }
    await expect(page.getByTestId('question-text')).toHaveText(question.question);
    // この問題自身の答えは「答えを見る」まで出さない（C-202）
    await expect(page.getByTestId('answer-section')).toHaveCount(0);
    expect(await page.content()).not.toContain(question.answer);
    return;
  }
  throw new Error('参照のある問題が出題されませんでした');
});

test('LEARN-04: 正誤を選ぶと自信度ボタンが出る。自信度を選ぶ前なら正誤を選び直せる', async ({ page }) => {
  await startLearning(page);
  await page.getByTestId('reveal-button').tap();
  await expect(page.locator('[data-testid^="confidence-"]')).toHaveCount(0);

  await page.getByTestId('judge-correct').tap();
  await expect(page.getByTestId('judged-result')).toHaveText('○ 正解');
  await expect(page.locator('[data-testid^="confidence-"]')).toHaveText(['自信あり', '少し不安', '自信なし', '全く分からない']);

  await page.getByTestId('rejudge-button').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'revealed');
  await page.getByTestId('judge-incorrect').tap();
  await expect(page.getByTestId('judged-result')).toHaveText('× 不正解');

  await page.getByTestId('confidence-low').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-position', '1');
  const answers = await storedAnswers(page);
  expect(answers).toHaveLength(1);
  expect(answers[0]).toMatchObject({ isCorrect: false, confidence: 'low' });
});

test('LEARN-05: 自信度を選ぶ前に次の問題へ進む手段がない', async ({ page }) => {
  await startLearning(page);
  const firstId = await currentQuestionId(page);
  await page.getByTestId('reveal-button').tap();
  await page.getByTestId('judge-correct').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'judged');

  await expect(page.getByRole('button', { name: /次/ })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await currentQuestionId(page)).toBe(firstId);
  expect(await storedAnswers(page)).toHaveLength(0);

  // 再読み込みしても、評価していない問題から再開する
  await page.reload();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
  expect(await currentQuestionId(page)).toBe(firstId);
});

test('LEARN-06 / LEARN-08: 自信度を選ぶと1件保存して次へ進み、進捗が更新される', async ({ page }) => {
  await startLearning(page);
  await expect(page.getByTestId('progress')).toHaveText(`1 / ${SESSION_SIZE}`);
  await expect(page.getByTestId('answered-count')).toHaveText('回答済み 0');
  const firstId = await currentQuestionId(page);

  await answerCurrent(page, { correct: true, confidence: 'medium' });

  await expect(page.getByTestId('progress')).toHaveText(`2 / ${SESSION_SIZE}`);
  await expect(page.getByTestId('answered-count')).toHaveText('回答済み 1');
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
  expect(await currentQuestionId(page)).not.toBe(firstId);

  const answers = await storedAnswers(page);
  expect(answers).toHaveLength(1);
  expect(answers[0]).toMatchObject({ questionId: firstId, isCorrect: true, confidence: 'medium', position: 0 });
  expect(answers[0]?.revealedAt).toBeTruthy();
});

test('LEARN-07: 自信度ボタンを連打しても1問1件しか保存されない', async ({ page }) => {
  await startLearning(page);
  await page.getByTestId('reveal-button').tap();
  await page.getByTestId('judge-correct').tap();
  const confidence = page.getByTestId('confidence-high');
  await expect(confidence).toBeEnabled();

  await rapidTaps(page, confidence, 4);

  await expect(learningScreen(page)).toHaveAttribute('data-position', '1');
  await page.waitForTimeout(500);
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
  expect(await storedAnswers(page)).toHaveLength(1);
});

test('LEARN-07: 「答えを見る」の連打が、同じ位置に出た「正解」ボタンのタップにならない', async ({ page }) => {
  await startLearning(page);
  const reveal = page.getByTestId('reveal-button');
  await expect(reveal).toBeEnabled();
  const box = await reveal.boundingBox();
  if (box === null) throw new Error('位置が取得できません');

  // 「正解」ボタンが出る左側を素早く2回タップする
  const x = box.x + box.width / 4;
  const y = box.y + box.height / 2;
  const started = Date.now();
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  // PC の負荷で2回のタップの間が入力ロック（250ms）より空くと、2回目は正当なタップになり判定できない
  test.skip(Date.now() - started >= 250, '2回のタップの間隔が入力ロックの時間を超えたため判定できない（PC の負荷）');

  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'revealed');
  await page.waitForTimeout(500);
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'revealed');
});

test('DB-01: 再読み込み後も履歴が残り、中断した学習を続きから再開できる', async ({ page }) => {
  await startLearning(page);
  await answerCurrent(page);
  await answerCurrent(page);
  const thirdId = await currentQuestionId(page);

  await page.reload();
  await expect(learningScreen(page)).toHaveAttribute('data-position', '2');
  expect(await currentQuestionId(page)).toBe(thirdId);
  expect(await storedAnswers(page)).toHaveLength(2);

  await page.getByTestId('interrupt-button').tap();
  await expect(page.getByTestId('home-stats')).toHaveText(/回答記録 2 件/);
  await expect(page.getByTestId('resume-button')).toHaveText(`続きから（2 / ${SESSION_SIZE}）`);

  await page.reload();
  await page.getByTestId('resume-button').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-position', '2');
  await expect(page.getByTestId('progress')).toHaveText(`3 / ${SESSION_SIZE}`);
});

test('最後の問題まで回答すると終了画面になり、次の学習には間違えた問題と未学習の問題が入る', async ({ page }) => {
  await startLearning(page);
  const answeredIds: string[] = [];
  for (let i = 0; i < SESSION_SIZE; i += 1) {
    answeredIds.push(await currentQuestionId(page));
    await answerCurrent(page, { correct: i % 2 === 0, confidence: 'high' });
  }
  await expect(page.getByTestId('session-ended')).toHaveAttribute('data-status', 'completed');
  await expect(page.getByTestId('session-result')).toHaveText(`${SESSION_SIZE} 問に回答しました（正解 5 問）`);
  expect(new Set(answeredIds).size).toBe(SESSION_SIZE);
  expect(await storedAnswers(page)).toHaveLength(SESSION_SIZE);

  await page.getByTestId('home-button').tap();
  await expect(page.getByTestId('home-stats')).toHaveText(/回答記録 10 件/);
  await expect(page.getByTestId('resume-button')).toHaveCount(0);

  await page.getByTestId('start-button').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
  // 自信ありで間違えた5問は苦手、残りの6問は未学習として選ばれる（C-404, C-408）
  const [next] = await storedSessions(page);
  const wrong = answeredIds.filter((_, i) => i % 2 === 1);
  const buckets = new Map(next?.items.map((item) => [item.questionId, item.bucket]));
  for (const id of wrong) expect(buckets.get(id)).toBe('weak');
  expect([...buckets.values()].filter((bucket) => bucket === 'new')).toHaveLength(SESSION_SIZE - wrong.length);
});

test('出題設定: モード・出題数・範囲を選んで始められ、前回の設定として残る（C-604, C-409）', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('last-selection')).toHaveText('総合おまかせ ・ 10問 ・ すべての問題');
  await page.getByTestId('open-selection').tap();
  await expect(page.getByTestId('selection-target')).toHaveText(`対象 ${sample.questions.length} 問 → 10 問出題`);

  await page.getByTestId('mode-weak').tap();
  await page.getByTestId('count-20').tap();
  await page.getByTestId('scope-axis-分野').tap();
  await expect(page.getByTestId('selection-target')).toHaveText('分野を1つ以上選んでください');
  await expect(page.getByTestId('selection-start')).toBeDisabled();
  // カテゴリーのない問題は「未分類」として選べる（U-11 の提案）
  await expect(page.getByTestId('scope-uncategorized')).toContainText('未分類');

  const science = sample.questions.filter((q) => q.categories?.['分野'] === 'サンプル・理科');
  await page.locator('[data-testid="scope-value"][data-value="サンプル・理科"]').tap();
  await expect(page.getByTestId('selection-target')).toHaveText(`対象が ${science.length} 問のため ${science.length} 問出題します`);
  await expect(page.getByTestId('selection-breakdown')).toHaveText(`内訳の目安: 未学習 ${science.length}`);

  await page.getByTestId('selection-start').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
  await expect(page.getByTestId('progress')).toHaveText(`1 / ${science.length}`);
  expect(science.map((q) => q.id)).toContain(await currentQuestionId(page));
  const [session] = await storedSessions(page);
  expect(session).toMatchObject({
    mode: 'weak',
    requestedCount: 20,
    actualCount: science.length,
    scope: { type: 'categories', axis: '分野', values: ['サンプル・理科'] },
  });

  await page.getByTestId('interrupt-button').tap();
  await expect(page.getByTestId('last-selection')).toHaveText('苦手克服 ・ 20問 ・ 分野: サンプル・理科');
});

test('iPad の縦横で横スクロールが出ず、学習中の主要ボタンは高さ 64px 以上', async ({ page }) => {
  await startLearning(page);
  const noHorizontalScroll = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  expect(await noHorizontalScroll()).toBe(true);
  expect((await page.getByTestId('reveal-button').boundingBox())?.height).toBeGreaterThanOrEqual(64);

  await page.getByTestId('reveal-button').tap();
  for (const id of ['judge-correct', 'judge-incorrect']) {
    expect((await page.getByTestId(id).boundingBox())?.height).toBeGreaterThanOrEqual(64);
  }
  await page.getByTestId('judge-correct').tap();
  for (const level of ['high', 'medium', 'low', 'unknown']) {
    expect((await page.getByTestId(`confidence-${level}`).boundingBox())?.height).toBeGreaterThanOrEqual(64);
  }
  expect(await noHorizontalScroll()).toBe(true);
});
