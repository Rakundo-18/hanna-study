import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import type { AnswerRecord, Confidence, Session } from '../../src/types/learning';
import type { QuestionDataset } from '../../src/types/question';

/** E2E は常に開発用サンプルで動かす（playwright.config.ts の VITE_USE_DEV_SAMPLE） */
export const DB_NAME = 'onequestion-dev-sample';
export const SESSION_SIZE = 10;

export const sample = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../data/questions/dev-sample.json'), 'utf8'),
) as QuestionDataset;

export function sampleQuestion(id: string) {
  const question = sample.questions.find((q) => q.id === id);
  if (question === undefined) throw new Error(`サンプルに ${id} がありません`);
  return question;
}

export function learningScreen(page: Page): Locator {
  return page.getByTestId('learning-screen');
}

export async function currentQuestionId(page: Page): Promise<string> {
  const id = await learningScreen(page).getAttribute('data-question-id');
  if (id === null) throw new Error('問題 ID が取得できません');
  return id;
}

export async function startLearning(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('start-button').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
}

/** 現在の問題に「答えを見る → 正誤 → 自信度」で回答し、次の問題（または終了画面）を待つ */
export async function answerCurrent(
  page: Page,
  {
    correct = true,
    confidence = 'high',
    total = SESSION_SIZE,
  }: { correct?: boolean; confidence?: Confidence; total?: number } = {},
): Promise<void> {
  const position = Number(await learningScreen(page).getAttribute('data-position'));
  await page.getByTestId('reveal-button').tap();
  await page.getByTestId(correct ? 'judge-correct' : 'judge-incorrect').tap();
  await page.getByTestId(`confidence-${confidence}`).tap();
  if (position + 1 < total) {
    await expect(learningScreen(page)).toHaveAttribute('data-position', String(position + 1));
  } else {
    await expect(page.getByTestId('session-ended')).toBeVisible();
  }
}

/** 端末内の回答記録を直接読む（アプリが DB を作成した後に呼ぶこと） */
export async function storedAnswers(page: Page): Promise<AnswerRecord[]> {
  return page.evaluate(
    (name) =>
      new Promise<AnswerRecord[]>((resolvePromise, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const getAll = db.transaction('answers', 'readonly').objectStore('answers').getAll();
          getAll.onsuccess = () => {
            resolvePromise(getAll.result as AnswerRecord[]);
            db.close();
          };
          getAll.onerror = () => reject(getAll.error);
        };
      }),
    DB_NAME,
  );
}

/** 端末内のセッションを直接読む（新しい順） */
export async function storedSessions(page: Page): Promise<Session[]> {
  const sessions = await page.evaluate(
    (name) =>
      new Promise<Session[]>((resolvePromise, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const getAll = db.transaction('sessions', 'readonly').objectStore('sessions').getAll();
          getAll.onsuccess = () => {
            resolvePromise(getAll.result as Session[]);
            db.close();
          };
          getAll.onerror = () => reject(getAll.error);
        };
      }),
    DB_NAME,
  );
  return sessions.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}

/** 出題設定画面で範囲（1つの軸の値）を選んで始める */
export async function startWithScope(page: Page, axis: string, values: readonly string[]): Promise<void> {
  await page.goto('/');
  await page.getByTestId('open-selection').tap();
  await page.getByTestId(`scope-axis-${axis}`).tap();
  for (const value of values) await page.locator(`[data-testid="scope-value"][data-value="${value}"]`).tap();
  await page.getByTestId('selection-start').tap();
  await expect(learningScreen(page)).toHaveAttribute('data-phase', 'question');
}

/** 要素の中心を指で素早くタップする（連打の再現用。Playwright の待機を挟まない） */
export async function rapidTaps(page: Page, target: Locator, times: number): Promise<void> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('要素の位置が取得できません');
  for (let i = 0; i < times; i += 1) {
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  }
}
