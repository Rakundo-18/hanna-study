/**
 * 問題データの検証（npm run validate:questions）。規則は docs/data/import-rules.md「検証項目」。
 *
 *   npm run validate:questions                   data/questions/dataset.json（あれば）と dev-sample.json を検証
 *   npm run validate:questions -- <file.json>…   指定したファイルを検証
 *
 * data/questions/id-map.json があれば、登録済みの ID が本番データから消えていないかも確認する（DATA-07）。
 * エラーが1件でもあれば終了コード 1 を返す。ファイルは読むだけで、書き換えない。
 */
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { validateDataset, type ValidateOptions, type ValidationIssue } from '../src/questions/validate.ts';

const root = resolve(import.meta.dirname, '..');
const MAIN_DATASET = resolve(root, 'data/questions/dataset.json');
const DEV_SAMPLE = resolve(root, 'data/questions/dev-sample.json');
const ID_MAP = resolve(root, 'data/questions/id-map.json');

interface IdMapEntry {
  readonly id: string;
  readonly status: 'active' | 'retired';
}

function readJson(path: string): unknown {
  const text = readFileSync(path, 'utf8');
  return JSON.parse(text.startsWith('﻿') ? text.slice(1) : text);
}

function loadIdMapOptions(): ValidateOptions {
  if (!existsSync(ID_MAP)) return {};
  const raw = readJson(ID_MAP) as { entries?: unknown };
  if (!Array.isArray(raw.entries)) throw new Error('id-map.json の entries が配列ではありません');
  const entries = raw.entries as IdMapEntry[];
  return {
    registeredIds: entries.map((entry) => entry.id),
    retiredIds: entries.filter((entry) => entry.status === 'retired').map((entry) => entry.id),
  };
}

function printIssues(mark: string, issues: readonly ValidationIssue[]): void {
  for (const issue of issues) console.log(`    ${mark} [${issue.code}] ${issue.message}`);
}

function validateFile(path: string, options: ValidateOptions): boolean {
  const label = relative(root, path);
  let raw: unknown;
  try {
    raw = readJson(path);
  } catch (error) {
    console.log(`✖ ${label}: JSON として読み込めません（${error instanceof Error ? error.message : String(error)}）`);
    return false;
  }

  const result = validateDataset(raw, options);
  if (!result.ok) {
    console.log(`✖ ${label}: エラー ${result.errors.length} 件 / 警告 ${result.warnings.length} 件`);
    printIssues('✖', result.errors);
    printIssues('⚠', result.warnings);
    return false;
  }

  const { dataset, summary, warnings } = result;
  console.log(`✔ ${label}${dataset.isSample === true ? '（開発用サンプル）' : ''}`);
  console.log(`    データセット: ${dataset.datasetId} / 版 ${dataset.version}`);
  console.log(
    `    問題数: ${summary.questionCount}（解説あり ${summary.explanationCount} / カテゴリーなし ${summary.uncategorizedCount} / タグあり ${summary.taggedCount} / 参照あり ${summary.referencingCount}）`,
  );
  for (const [axis, values] of summary.categoryCounts) {
    console.log(`    カテゴリー「${axis}」（${values.length}種）: ${values.map(([name, count]) => `${name} ${count}`).join('、')}`);
  }
  console.log(`    警告: ${warnings.length === 0 ? 'なし' : `${warnings.length} 件`}`);
  printIssues('⚠', warnings);
  return true;
}

const args = process.argv.slice(2);
let ok = true;
if (args.length > 0) {
  for (const arg of args) ok = validateFile(resolve(process.cwd(), arg), {}) && ok;
} else {
  if (existsSync(MAIN_DATASET)) {
    ok = validateFile(MAIN_DATASET, loadIdMapOptions()) && ok;
  } else {
    console.log('- data/questions/dataset.json: 本番の問題データはまだありません');
  }
  ok = validateFile(DEV_SAMPLE, {}) && ok;
}
process.exit(ok ? 0 : 1);
