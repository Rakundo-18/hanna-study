/**
 * 設定画面のユースケース（screen-design.md「10. 設定」）: 保存状態・データの件数・版の表示。
 * 学習データの消去・バックアップは U-01 の確定後（Phase 5）。
 */
import type { DatabaseConnection } from '../database/connection';
import { countRecords } from '../database/repository';
import type { DatasetOrigin } from '../questions/source';
import type { QuestionIndex } from '../questions/question-index';
import {
  displayModeOf,
  readStorageStatus,
  requestPersistence,
  type DisplayMode,
  type PersistenceState,
  type PlatformEnv,
  type StorageStatus,
} from './storage-status';

export interface DataSummary {
  readonly questionCount: number;
  readonly datasetVersion: string;
  readonly origin: DatasetOrigin;
  readonly answerCount: number;
  readonly sessionCount: number;
}

export interface SystemService {
  dataSummary(): Promise<DataSummary>;
  storageStatus(): Promise<StorageStatus>;
  requestPersistence(): Promise<PersistenceState>;
  displayMode(): DisplayMode;
}

export interface SystemServiceDeps {
  readonly connection: DatabaseConnection;
  readonly index: QuestionIndex;
  readonly origin: DatasetOrigin;
  readonly platform: PlatformEnv;
}

export function createSystemService({ connection, index, origin, platform }: SystemServiceDeps): SystemService {
  return {
    async dataSummary() {
      const counts = await countRecords(await connection.get());
      return {
        questionCount: index.dataset.questions.length,
        datasetVersion: index.dataset.version,
        origin,
        answerCount: counts.answers,
        sessionCount: counts.sessions,
      };
    },
    storageStatus: () => readStorageStatus(platform),
    requestPersistence: () => requestPersistence(platform),
    displayMode: () => displayModeOf(platform),
  };
}
