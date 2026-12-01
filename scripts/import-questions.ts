/**
 * 問題ファイル（xlsx）の取り込み（npm run import:questions）。手順は .claude/skills/import-questions/SKILL.md
 *
 *   1. data/questions/inbox/ の xlsx を data/questions/source/<今日>/ へ移す（中身は変えない）
 *   2. data/questions/sets.json に登録した問題集を、source/ の最新の原本から変換する
 *   3. 検証（src/questions/validate.ts）と、前回の dataset.json との差分を表示する
 *   4. エラーがなければ data/questions/dataset.json と id-map.json を書き出す（エラーがあれば何も書かない）
 *
 *   npm run import:questions -- --check   1 と 4 を行わず、結果の確認だけする
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validateDataset } from '../src/questions/validate.ts';
import type { Question, QuestionDataset } from '../src/types/question.ts';
import { buildDataset, formatDataset, formatIdMap, isIgnoredFile, sameFileName, type IdMap, type SetsFile } from './lib/build.ts';

const root = resolve(import.meta.dirname, '..');
const questionsDir = join(root, 'data/questions');
const inboxDir = join(questionsDir, 'inbox');
const setsPath = join(questionsDir, 'sets.json');
const datasetPath = join(questionsDir, 'dataset.json');
const idMapPath = join(questionsDir, 'id-map.json');
const checkOnly = process.argv.includes('--check');

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

const errors: string[] = [];
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

// 1. inbox → source/<今日>/
const received: string[] = [];
if (existsSync(inboxDir)) {
  for (const name of readdirSync(inboxDir).sort()) {
    if (isIgnoredFile(name)) continue;
    const from = join(inboxDir, name);
    if (!name.toLowerCase().endsWith('.xlsx')) {
      errors.push(`inbox: xlsx 以外のファイルにはまだ対応していません（${name}）。変換方法を決める必要があります`);
      continue;
    }
    // ファイル名は Unicode の正規化の形（Finder は濁点を分けた NFD にすることがある）をそろえて比べる。原本の名前は変えない
    const destDir = join(questionsDir, 'source', today);
    const existing = existsSync(destDir) ? readdirSync(destDir).find((file) => sameFileName(file, name)) : undefined;
    const to = join(destDir, existing ?? name);
    if (existing !== undefined) {
      if (sha256(to) === sha256(from)) {
        if (!checkOnly) rmSync(from);
        received.push(`${name}: 同じ内容のファイルが source/${today}/ に保存済みのため、inbox から除きました`);
      } else {
        errors.push(`inbox: source/${today}/ に同じ名前で内容の違うファイルがあります（${name}）。上書きしないので、名前を変えるか確認してください`);
      }
      continue;
    }
    if (!checkOnly) {
      mkdirSync(join(questionsDir, 'source', today), { recursive: true });
      renameSync(from, to);
    }
    received.push(`${name} → source/${today}/${checkOnly ? '（--check のため移動していません）' : ''}`);
  }
}

// 2. 変換
if (!existsSync(setsPath)) {
  console.log('✖ data/questions/sets.json がありません');
  process.exit(1);
}
const sets = readJson(setsPath) as SetsFile;
const previousIdMap: IdMap = existsSync(idMapPath) ? (readJson(idMapPath) as IdMap) : { entries: [] };
const built = buildDataset({ questionsDir, sets, previousIdMap, today });
errors.push(...built.errors);

// 3. 検証と差分
const validation = validateDataset(built.dataset, {
  registeredIds: previousIdMap.entries.map((entry) => entry.id),
  retiredIds: previousIdMap.entries.filter((entry) => entry.status === 'retired').map((entry) => entry.id),
});
if (!validation.ok) errors.push(...validation.errors.map((issue) => `[${issue.code}] ${issue.message}`));

const previous = existsSync(datasetPath) ? (readJson(datasetPath) as QuestionDataset) : undefined;
const before = new Map((previous?.questions ?? []).map((question) => [question.id, question]));
const after = new Map(built.dataset.questions.map((question) => [question.id, question]));
const added = [...after.keys()].filter((id) => !before.has(id));
const removed = [...before.keys()].filter((id) => !after.has(id));
const changed = [...after.values()].flatMap((question) => {
  const old = before.get(question.id);
  if (old === undefined || JSON.stringify(old) === JSON.stringify(question)) return [];
  const fields = (Object.keys({ ...old, ...question }) as (keyof Question)[]).filter(
    (field) => JSON.stringify(old[field]) !== JSON.stringify(question[field]),
  );
  return [{ id: question.id, fields }];
});

// 報告
console.log(`問題ファイルの取り込み（${checkOnly ? '確認のみ' : '実行'}）`);
for (const line of received) console.log(`  受領: ${line}`);
for (const line of built.report) console.log(`  変換: ${line}`);
if (validation.ok) {
  const { summary } = validation;
  console.log(
    `  問題数: ${summary.questionCount}（解説あり ${summary.explanationCount} / 参照あり ${summary.referencingCount} / カテゴリーなし ${summary.uncategorizedCount}）`,
  );
  for (const [axis, values] of summary.categoryCounts) {
    console.log(`  カテゴリー「${axis}」（${values.length}種）: ${values.map(([value, count]) => `${value} ${count}`).join('、')}`);
  }
  for (const issue of validation.warnings) console.log(`  ⚠ [${issue.code}] ${issue.message}`);
}
const sample = (ids: readonly string[]) => ids.slice(0, 10).join(', ') + (ids.length > 10 ? ` ほか ${ids.length - 10} 件` : '');
console.log(`  前回との差分: 追加 ${added.length} / 削除 ${removed.length} / 変更 ${changed.length}`);
if (added.length > 0 && previous !== undefined) console.log(`    追加: ${sample(added)}`);
if (removed.length > 0) console.log(`    削除: ${sample(removed)}（ユーザーの確認が必要）`);
for (const item of changed.slice(0, 20)) console.log(`    変更: ${item.id}（${item.fields.join(', ')}）`);
if (changed.some((item) => item.fields.includes('question') || item.fields.includes('answer'))) {
  console.log('    ※ 問題文・答えが変わった問題があります。同じ問題として履歴を引き継いでよいかユーザーに確認する（U-17）');
}

if (errors.length > 0) {
  console.log(`✖ エラー ${errors.length} 件。dataset.json と id-map.json は書き換えていません`);
  for (const message of errors) console.log(`  ✖ ${message}`);
  process.exit(1);
}

// 4. 書き出し
const datasetText = formatDataset(built.dataset);
const idMapText = formatIdMap(built.idMap);
const unchanged =
  existsSync(datasetPath) &&
  readFileSync(datasetPath, 'utf8') === datasetText &&
  existsSync(idMapPath) &&
  readFileSync(idMapPath, 'utf8') === idMapText;
if (checkOnly) {
  console.log(`✔ エラーなし（--check のため書き込んでいません）。版 ${built.dataset.version}`);
} else if (unchanged) {
  console.log(`✔ 変更なし。版 ${built.dataset.version}`);
} else {
  writeFileSync(datasetPath, datasetText);
  writeFileSync(idMapPath, idMapText);
  console.log(`✔ data/questions/dataset.json と id-map.json を書き出しました。版 ${built.dataset.version}`);
}
