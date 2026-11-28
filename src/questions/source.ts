/**
 * 問題データの読み込み元を決める。
 *
 * - data/questions/dataset.json（変換・検証済みの本番データ）があればそれを使う
 * - なければ data/questions/dev-sample.json（開発用サンプル）を使う（C-107: 本番データとしては扱わない）
 * - 環境変数 VITE_USE_DEV_SAMPLE=true のときは常にサンプルを使う（E2E テスト用）
 *
 * import.meta.glob は該当ファイルがなければ空になるため、本番データが未配置でもビルドできる。
 * どちらも別チャンクとして遅延読み込みされる。
 */
export type DatasetOrigin = 'main' | 'dev-sample';

export interface RawDatasetSource {
  readonly origin: DatasetOrigin;
  readonly raw: unknown;
}

const MAIN_PATH = '/data/questions/dataset.json';
const SAMPLE_PATH = '/data/questions/dev-sample.json';

const mainLoaders = import.meta.glob<unknown>('/data/questions/dataset.json', { import: 'default' });
const sampleLoaders = import.meta.glob<unknown>('/data/questions/dev-sample.json', { import: 'default' });

export async function loadRawDataset(): Promise<RawDatasetSource> {
  const forceSample = import.meta.env.VITE_USE_DEV_SAMPLE === 'true';
  const loadMain = mainLoaders[MAIN_PATH];
  if (loadMain && !forceSample) {
    return { origin: 'main', raw: await loadMain() };
  }
  const loadSample = sampleLoaders[SAMPLE_PATH];
  if (!loadSample) {
    throw new Error('問題データが見つかりません（data/questions/dataset.json も dev-sample.json もありません）');
  }
  return { origin: 'dev-sample', raw: await loadSample() };
}
