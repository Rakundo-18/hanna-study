/**
 * data/questions/source/ の原本から、問題データ（dataset.json）と ID 対応表（id-map.json）の内容を作る。
 * ファイルへの書き込みはしない（scripts/import-questions.ts が行う）。同じ原本からは常に同じ結果になる。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Question, QuestionDataset } from '../../src/types/question.ts';
import { convertIchimonSheet, type SetConfig } from './ichimon.ts';
import { readXlsx } from './xlsx.ts';

export interface SetsFile {
  /** カテゴリーの軸（学習画面・出題設定での表示順） */
  readonly categoryAxes: readonly string[];
  readonly sets: readonly (SetConfig & { readonly title?: string })[];
}

export interface IdMapEntry {
  readonly id: string;
  readonly set: string;
  readonly originalId: string;
  /** 原本の位置（<受領日>/<ファイル名>#<シート名>!<行>） */
  readonly source: string;
  readonly firstImportedAt: string;
  /** retired = ユーザーの確認を経て意図的に削除した ID（再利用しない） */
  readonly status: 'active' | 'retired';
  readonly retiredAt?: string;
  readonly reason?: string;
}

export interface IdMap {
  readonly entries: readonly IdMapEntry[];
}

export interface SourceFile {
  /** 受領日（フォルダ名） */
  readonly date: string;
  /** ファイル名（NFC にそろえたもの。sets.json と比べる・表示する用） */
  readonly file: string;
  /** 実際のパス（ディスク上の名前のまま） */
  readonly path: string;
}

export interface BuildInput {
  /** data/questions のパス */
  readonly questionsDir: string;
  readonly sets: SetsFile;
  readonly previousIdMap: IdMap;
  /** 新しく登録する ID の firstImportedAt（YYYY-MM-DD） */
  readonly today: string;
}

export interface BuildOutput {
  readonly dataset: QuestionDataset;
  readonly idMap: IdMap;
  readonly errors: readonly string[];
  /** 人が読む報告（どの原本から何問、など） */
  readonly report: readonly string[];
}

const DATE_DIR = /^\d{4}-\d{2}-\d{2}$/;
const SET_KEY = /^[a-z][a-z0-9]*$/;

/**
 * ファイル名が同じか。Unicode の正規化の形をそろえて比べる
 * （macOS の Finder は「グ」を「ク＋濁点」の NFD で保存することがあり、見た目が同じでも文字列が違う。2026-12-01 に発生）
 */
export function sameFileName(a: string, b: string): boolean {
  return a.normalize('NFC') === b.normalize('NFC');
}

/** 隠しファイル・Office の一時ファイル・説明書きは原本として扱わない */
export function isIgnoredFile(name: string): boolean {
  return name.startsWith('.') || name.startsWith('~$') || name === 'README.md';
}

/** source/<受領日>/ にある原本（受領日の古い順） */
export function listSourceFiles(sourceDir: string): { files: SourceFile[]; strays: string[] } {
  const files: SourceFile[] = [];
  const strays: string[] = [];
  if (!existsSync(sourceDir)) return { files, strays };
  for (const name of readdirSync(sourceDir).sort()) {
    if (isIgnoredFile(name)) continue;
    const dir = join(sourceDir, name);
    if (!DATE_DIR.test(name) || !statSync(dir).isDirectory()) {
      strays.push(name);
      continue;
    }
    for (const file of readdirSync(dir).sort()) {
      if (!isIgnoredFile(file)) files.push({ date: name, file: file.normalize('NFC'), path: join(dir, file) });
    }
  }
  return { files, strays };
}

/** 1行に1問の JSON（差分を問題ごとに見やすくするため） */
export function formatDataset(dataset: QuestionDataset): string {
  const { questions, ...meta } = dataset;
  const head = Object.entries(meta).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  const body = questions.map((question) => `    ${JSON.stringify(question)}`).join(',\n');
  return `{\n${head.join(',\n')},\n  "questions": [\n${body}\n  ]\n}\n`;
}

export function formatIdMap(idMap: IdMap): string {
  const body = idMap.entries.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n');
  return `{\n  "entries": [\n${body}\n  ]\n}\n`;
}

export function buildDataset(input: BuildInput): BuildOutput {
  const errors: string[] = [];
  const report: string[] = [];
  const { files, strays } = listSourceFiles(join(input.questionsDir, 'source'));
  for (const stray of strays) errors.push(`source/ の直下に受領日のフォルダ以外があります: ${stray}`);

  const keys = new Set<string>();
  for (const set of input.sets.sets) {
    if (!SET_KEY.test(set.key)) errors.push(`sets.json の key「${set.key}」は英小文字で始まる英小文字・数字にしてください`);
    if (keys.has(set.key)) errors.push(`sets.json の key「${set.key}」が重複しています`);
    keys.add(set.key);
  }
  const registered = new Set(input.sets.sets.map((set) => set.file.normalize('NFC')));
  for (const file of files) {
    if (!registered.has(file.file)) errors.push(`sets.json に登録されていない原本があります: ${file.date}/${file.file}`);
  }

  const questions: Question[] = [];
  const located: { readonly set: SetsFile['sets'][number]; readonly date: string }[] = [];
  const idSources = new Map<string, { readonly set: string; readonly originalId: string; readonly source: string }>();

  for (const set of input.sets.sets) {
    const versions = files.filter((file) => sameFileName(file.file, set.file));
    const latest = versions.at(-1);
    if (latest === undefined) {
      errors.push(`${set.key}: 原本「${set.file}」が source/ にありません`);
      continue;
    }
    if (!set.file.toLowerCase().endsWith('.xlsx')) {
      errors.push(`${set.key}: xlsx 以外の形式にはまだ対応していません（${set.file}）`);
      continue;
    }
    let workbook: ReturnType<typeof readXlsx>;
    try {
      workbook = readXlsx(readFileSync(latest.path));
    } catch (error) {
      errors.push(`${latest.date}/${set.file}: 読み込めません（${error instanceof Error ? error.message : String(error)}）`);
      continue;
    }
    const sheet =
      set.sheet !== undefined
        ? workbook.sheets.find((candidate) => candidate.name === set.sheet)
        : workbook.sheets.length === 1
          ? workbook.sheets[0]
          : undefined;
    if (sheet === undefined) {
      const names = workbook.sheets.map((candidate) => `「${candidate.name}」`).join('、');
      errors.push(
        set.sheet !== undefined
          ? `${latest.date}/${set.file}: シート「${set.sheet}」がありません（${names}）`
          : `${latest.date}/${set.file}: シートが複数あります。sets.json の sheet で指定してください（${names}）`,
      );
      continue;
    }

    const converted = convertIchimonSheet(sheet, set);
    errors.push(...converted.errors.map((message) => `${latest.date}/${set.file}: ${message}`));
    for (const item of converted.questions) {
      questions.push(item.question);
      idSources.set(item.question.id, {
        set: set.key,
        originalId: item.originalId,
        source: `${latest.date}/${set.file}#${sheet.name}!${item.row}`,
      });
    }
    const older = versions.slice(0, -1).map((file) => file.date);
    report.push(
      `${set.key}: ${latest.date}/${set.file}（シート「${sheet.name}」）から ${converted.questions.length} 問` +
        (converted.normalizedCells > 0 ? `。改行コード・前後の空白を正規化したセル ${converted.normalizedCells}` : '') +
        (older.length > 0 ? `。以前の版（${older.join('、')}）は保管のみ` : ''),
    );
    located.push({ set, date: latest.date });
  }

  const usedAxes = new Set(questions.flatMap((question) => Object.keys(question.categories ?? {})));
  for (const axis of usedAxes) {
    if (!input.sets.categoryAxes.includes(axis)) errors.push(`sets.json の categoryAxes にないカテゴリーの軸です: ${axis}`);
  }
  const categoryAxes = input.sets.categoryAxes.filter((axis) => usedAxes.has(axis));

  for (const entry of input.previousIdMap.entries) {
    if (entry.status === 'retired' && idSources.has(entry.id)) {
      errors.push(`削除済み（retired）の ID が再び現れました: ${entry.id}（ID は再利用しない）`);
    }
  }

  const hash = createHash('sha256').update(JSON.stringify({ categoryAxes, questions })).digest('hex').slice(0, 8);
  const latestDate = located.map((item) => item.date).sort().at(-1) ?? input.today;
  const dataset: QuestionDataset = {
    datasetId: 'main',
    version: `${latestDate}-${hash}`,
    source: located.map((item) => `${item.set.title ?? item.set.file}（${item.date} 受領、${item.set.key}）`).join(' / '),
    ...(categoryAxes.length > 0 ? { categoryAxes } : {}),
    questions,
  };

  const known = new Set(input.previousIdMap.entries.map((entry) => entry.id));
  const entries: IdMapEntry[] = input.previousIdMap.entries.map((entry) => {
    const current = idSources.get(entry.id);
    return current === undefined ? entry : { ...entry, source: current.source };
  });
  for (const [id, info] of idSources) {
    if (!known.has(id)) {
      entries.push({ id, set: info.set, originalId: info.originalId, source: info.source, firstImportedAt: input.today, status: 'active' });
    }
  }

  return { dataset, idMap: { entries }, errors, report };
}
