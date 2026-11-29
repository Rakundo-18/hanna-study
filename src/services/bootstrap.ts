/**
 * 起動処理: 問題データの読み込みと検証 → DB を開く（必要なら移行）→ 整合性確認。
 */
import { algorithmConfig } from '../algorithms/config';
import { createDatabaseConnection, type ConnectionEvents } from '../database/connection';
import { DB_NAME_DEV_SAMPLE, DB_NAME_MAIN } from '../database/schema';
import { buildQuestionIndex, type QuestionIndex } from '../questions/question-index';
import { loadRawDataset, type DatasetOrigin } from '../questions/source';
import { validateDataset, type ValidationIssue } from '../questions/validate';
import { DatasetInvalidError } from './errors';
import { createLearningService, type LearningService } from './learning-service';
import { reconcileOnStartup, type ReconcileReport } from './maintenance';
import { createStatsService, type StatsService } from './stats-service';
import { browserPlatformEnv, requestPersistence, type PlatformEnv } from './storage-status';
import { createSystemService, type SystemService } from './system-service';

export interface AppContextValue {
  readonly index: QuestionIndex;
  readonly origin: DatasetOrigin;
  readonly dbName: string;
  readonly learning: LearningService;
  readonly stats: StatsService;
  readonly system: SystemService;
  readonly datasetWarnings: readonly ValidationIssue[];
  readonly report: ReconcileReport;
}

export async function bootstrapApp(
  events: ConnectionEvents = {},
  platform: PlatformEnv = browserPlatformEnv(),
): Promise<AppContextValue> {
  const { origin, raw } = await loadRawDataset();
  const result = validateDataset(raw);
  if (!result.ok) throw new DatasetInvalidError(result.errors);

  // 本番データとサンプルの取り違えを防ぐ（C-107）
  if (origin === 'dev-sample' && result.dataset.isSample !== true) {
    throw new Error('開発用サンプルのファイルに isSample: true がありません');
  }
  if (origin === 'main' && result.dataset.isSample === true) {
    throw new Error('本番の問題データ（dataset.json）に isSample: true が付いています');
  }

  const index = buildQuestionIndex(result.dataset);
  const dbName = origin === 'main' ? DB_NAME_MAIN : DB_NAME_DEV_SAMPLE;
  const connection = createDatabaseConnection(dbName, events);
  const clock = () => new Date();
  const report = await reconcileOnStartup(await connection.get(), index, algorithmConfig, clock());

  // ブラウザによる削除を避けるため永続化を求める。結果は設定画面で見られる。起動は待たせない
  void requestPersistence(platform);

  return {
    index,
    origin,
    dbName,
    learning: createLearningService({ connection, index, config: algorithmConfig, clock }),
    stats: createStatsService({ connection, index, config: algorithmConfig, clock }),
    system: createSystemService({ connection, index, origin, platform }),
    datasetWarnings: result.warnings,
    report,
  };
}
