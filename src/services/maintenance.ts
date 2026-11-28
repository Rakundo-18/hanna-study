/**
 * 起動時の整合性確認（docs/architecture/system-architecture.md「起動」）。
 *
 * - パラメータの版が変わっていたら、問題状態を回答記録から作り直す（ADR-0003）
 * - 問題データの版が変わっていたら記録する。削除された問題の履歴は消さずに残す（孤立履歴。C-106）
 * - 続けられなくなった中断セッションを終了扱いにする
 *
 * 回答記録（正本）には一切書き込まない。
 */
import type { AlgorithmConfig } from '../algorithms/config';
import { rebuildStates } from '../algorithms/state';
import { getAllAnswers, getAllQuestionStates, getMeta, replaceAllQuestionStates, setMeta } from '../database/repository';
import { META_KEYS, type AppDatabase } from '../database/schema';
import type { QuestionIndex } from '../questions/question-index';
import { expireStaleSessions } from './learning-service';

export interface ReconcileReport {
  /** 問題状態を回答記録から作り直したか */
  readonly rebuiltStates: boolean;
  /** 前回の起動時から問題データの版が変わったか（初回起動を除く） */
  readonly datasetChanged: boolean;
  /** 現在の問題データにない問題で、回答記録があるものの数（孤立履歴） */
  readonly orphanQuestionCount: number;
  readonly abandonedSessionCount: number;
}

export async function reconcileOnStartup(
  db: AppDatabase,
  index: QuestionIndex,
  config: AlgorithmConfig,
  now: Date,
): Promise<ReconcileReport> {
  const storedParamsVersion = await getMeta(db, META_KEYS.paramsVersion);
  let rebuiltStates = false;
  if (storedParamsVersion !== config.paramsVersion) {
    const states = rebuildStates(await getAllAnswers(db), config);
    await replaceAllQuestionStates(db, states.values(), [
      { key: META_KEYS.paramsVersion, value: config.paramsVersion },
    ]);
    rebuiltStates = true;
  }

  const { datasetId, version } = index.dataset;
  const [storedDatasetId, storedDatasetVersion] = await Promise.all([
    getMeta(db, META_KEYS.datasetId),
    getMeta(db, META_KEYS.datasetVersion),
  ]);
  const firstRun = storedDatasetVersion === undefined;
  const datasetChanged = !firstRun && (storedDatasetId !== datasetId || storedDatasetVersion !== version);
  if (firstRun || datasetChanged) {
    await setMeta(db, [
      { key: META_KEYS.datasetId, value: datasetId },
      { key: META_KEYS.datasetVersion, value: version },
    ]);
  }

  const orphanQuestionCount = (await getAllQuestionStates(db)).filter(
    (state) => !index.byId.has(state.questionId),
  ).length;
  const abandonedSessionCount = await expireStaleSessions(db, now, version);

  return { rebuiltStates, datasetChanged, orphanQuestionCount, abandonedSessionCount };
}
