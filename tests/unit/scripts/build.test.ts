import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDataset, formatDataset, formatIdMap, sameFileName, type IdMap, type SetsFile } from '../../../scripts/lib/build.ts';
import { validateDataset } from '../../../src/questions/validate';
import type { QuestionDataset } from '../../../src/types/question';
import { buildXlsx } from './xlsx-fixture.ts';

const questionsDir = resolve(import.meta.dirname, '../../../data/questions');
const readJson = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

describe('data/questions/dataset.json（取り込んだ本番データ）', () => {
  it('原本から作り直した結果と一致する（手で編集されていない・再変換で同じ結果になる）', () => {
    const built = buildDataset({
      questionsDir,
      sets: readJson<SetsFile>(join(questionsDir, 'sets.json')),
      previousIdMap: readJson<IdMap>(join(questionsDir, 'id-map.json')),
      today: '2000-01-01',
    });
    expect(built.errors).toEqual([]);
    expect(formatDataset(built.dataset)).toBe(readFileSync(join(questionsDir, 'dataset.json'), 'utf8'));
    expect(formatIdMap(built.idMap)).toBe(readFileSync(join(questionsDir, 'id-map.json'), 'utf8'));
  });

  it('検証に通り、すべての ID が id-map.json に登録されている', () => {
    const dataset = readJson<QuestionDataset>(join(questionsDir, 'dataset.json'));
    const idMap = readJson<IdMap>(join(questionsDir, 'id-map.json'));
    const result = validateDataset(dataset, { registeredIds: idMap.entries.map((entry) => entry.id) });
    expect(result.ok).toBe(true);
    // 軸ごとに問題集が分かれている（時代・分野は歴史だけ、単元・地方・出題形式は地理・公民だけ）ため、
    // 「値のない問題がある」警告だけは出る（U-11, 2026-12-01）。それ以外の警告はない
    if (result.ok) {
      expect(result.warnings.filter((warning) => warning.code !== 'category-incomplete')).toEqual([]);
      expect(result.warnings.map((warning) => warning.message.match(/カテゴリー「(.+?)」/)?.[1])).toEqual(['時代', '単元', '分野', '地方', '出題形式']);
    }
    expect(dataset.isSample).toBeUndefined();
    expect(new Set(idMap.entries.map((entry) => entry.id))).toEqual(new Set(dataset.questions.map((question) => question.id)));
  });

  it('1行に1問の書式で、読み戻すと同じ内容になる', () => {
    const text = readFileSync(join(questionsDir, 'dataset.json'), 'utf8');
    const dataset = JSON.parse(text) as QuestionDataset;
    expect(formatDataset(dataset)).toBe(text);
    expect(text.split('\n').filter((line) => line.startsWith('    {"id":'))).toHaveLength(dataset.questions.length);
  });
});

describe('buildDataset', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const HEADER = ['ID', '問題文', '答え', '時代'];
  function writeSource(date: string, file: string, rows: string[][]) {
    const strings = [...new Set([...HEADER, ...rows.flat()])];
    const ref = (value: string) => strings.indexOf(value);
    const cols = 'ABCD';
    const sheetData = [HEADER, ...rows]
      .map((cells, r) => `<row r="${r + 1}">${cells.map((v, c) => `<c r="${cols[c]}${r + 1}" t="s"><v>${ref(v)}</v></c>`).join('')}</row>`)
      .join('');
    mkdirSync(join(dir, 'source', date), { recursive: true });
    writeFileSync(join(dir, 'source', date, file), buildXlsx({ sheetData, sharedStrings: strings.map((s) => `<si><t>${s}</t></si>`) }));
  }
  const sets = (files: string[]): SetsFile => ({
    categoryAxes: ['時代'],
    sets: files.map((file, i) => ({ key: `set${i + 1}`, file })),
  });

  it('最新の版の原本を使い、新しい ID を id-map に追加する。既存の登録は残す', () => {
    dir = mkdtempSync(join(tmpdir(), 'onequestion-build-'));
    writeSource('2026-11-01', 'a.xlsx', [['1', '旧', '旧', '江戸']]);
    writeSource('2026-11-28', 'a.xlsx', [['1', '新', '新', '江戸'], ['2', '追加', '答え', '明治']]);
    const previousIdMap: IdMap = {
      entries: [{ id: 'set1-1', set: 'set1', originalId: '1', source: '2026-11-01/a.xlsx#Sheet1!2', firstImportedAt: '2026-11-01', status: 'active' }],
    };
    const built = buildDataset({ questionsDir: dir, sets: sets(['a.xlsx']), previousIdMap, today: '2026-11-28' });
    expect(built.errors).toEqual([]);
    expect(built.dataset.questions.map((q) => [q.id, q.question])).toEqual([
      ['set1-1', '新'],
      ['set1-2', '追加'],
    ]);
    expect(built.dataset.version).toMatch(/^2026-11-28-[0-9a-f]{8}$/);
    expect(built.dataset.categoryAxes).toEqual(['時代']);
    expect(built.idMap.entries).toEqual([
      { id: 'set1-1', set: 'set1', originalId: '1', source: '2026-11-28/a.xlsx#Sheet1!2', firstImportedAt: '2026-11-01', status: 'active' },
      { id: 'set1-2', set: 'set1', originalId: '2', source: '2026-11-28/a.xlsx#Sheet1!3', firstImportedAt: '2026-11-28', status: 'active' },
    ]);
    expect(built.report.join('\n')).toMatch(/以前の版（2026-11-01）は保管のみ/);
    // 同じ原本からは同じ版になる
    const again = buildDataset({ questionsDir: dir, sets: sets(['a.xlsx']), previousIdMap: built.idMap, today: '2030-01-01' });
    expect(again.dataset).toEqual(built.dataset);
    expect(again.idMap).toEqual(built.idMap);
  });

  it('原本のファイル名が NFD（Finder で濁点が分かれた形）でも、sets.json の名前と同じものとして扱う', () => {
    dir = mkdtempSync(join(tmpdir(), 'onequestion-build-'));
    const nfc = 'タグ付き.xlsx';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    expect(sameFileName(nfd, nfc)).toBe(true);
    writeSource('2026-12-01', nfd, [['1', '問題', '答え', '江戸']]);
    const built = buildDataset({ questionsDir: dir, sets: sets([nfc]), previousIdMap: { entries: [] }, today: '2026-12-01' });
    expect(built.errors).toEqual([]);
    expect(built.dataset.questions.map((q) => q.id)).toEqual(['set1-1']);
    expect(built.idMap.entries[0]?.source).toBe(`2026-12-01/${nfc}#Sheet1!2`);
  });

  it('登録されていない原本・日付以外のフォルダ・削除済み ID の再登場をエラーにする', () => {
    dir = mkdtempSync(join(tmpdir(), 'onequestion-build-'));
    writeSource('2026-11-28', 'a.xlsx', [['1', '問', '答', '江戸']]);
    writeSource('2026-11-28', 'b.xlsx', [['1', '問', '答', '江戸']]);
    mkdirSync(join(dir, 'source', 'misc'));
    const previousIdMap: IdMap = {
      entries: [{ id: 'set1-1', set: 'set1', originalId: '1', source: 'x', firstImportedAt: '2026-11-01', status: 'retired' }],
    };
    const built = buildDataset({ questionsDir: dir, sets: sets(['a.xlsx', 'missing.xlsx']), previousIdMap, today: '2026-11-28' });
    const message = built.errors.join('\n');
    expect(message).toMatch(/日付のフォルダ以外|受領日のフォルダ以外/);
    expect(message).toMatch(/登録されていない原本があります: 2026-11-28\/b\.xlsx/);
    expect(message).toMatch(/原本「missing\.xlsx」が source\/ にありません/);
    expect(message).toMatch(/削除済み（retired）の ID が再び現れました: set1-1/);
  });

  it('sets.json の key の形式と重複を確かめる', () => {
    dir = mkdtempSync(join(tmpdir(), 'onequestion-build-'));
    const built = buildDataset({
      questionsDir: dir,
      sets: { categoryAxes: [], sets: [{ key: '歴史', file: 'a.xlsx' }, { key: 'x', file: 'b.xlsx' }, { key: 'x', file: 'c.xlsx' }] },
      previousIdMap: { entries: [] },
      today: '2026-11-28',
    });
    expect(built.errors.join('\n')).toMatch(/key「歴史」は英小文字/);
    expect(built.errors.join('\n')).toMatch(/key「x」が重複/);
  });
});
