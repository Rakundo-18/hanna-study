/**
 * 「一問一答」形式のシート（1行目が見出し）を問題データに変換する（docs/data/import-rules.md）。
 *
 * - 文言は normalizeText（改行コードの統一・前後の半角空白の除去）以外は変えない（C-104）
 * - ない情報は作らない。空のセルの項目は省略する
 * - 知らない見出しの列があればエラーにする（黙って捨てない）
 */
import { normalizeText } from '../../src/questions/normalize.ts';
import type { Question, QuestionReference } from '../../src/types/question.ts';
import type { CellValue, Sheet } from './xlsx.ts';

/**
 * 見出しの名前（形式 "ichimon-v1"）。
 * 2026-11-28 に受領した「小6社会 歴史500問」の形式。2026-12-01 に「地理300問＋公民50問」の列（科目・単元・地方・出題形式）を足した。
 * どの列も、ない問題集があってよい（ID・問題文・答えは必須）。
 */
export const ICHIMON_V1 = {
  id: 'ID',
  question: '問題文',
  answer: '答え',
  /** 解説（任意の列） */
  explanation: '解説',
  /** カテゴリーとして使う列（ユーザー決定 2026-11-28 / 2026-12-01: 分類の列はすべてカテゴリーにする） */
  categories: ['科目', 'テスト', '問題の種類', '時代', '分野', '単元', '地方', '出題形式'],
  /** テスト内の問番号。参照の解決に使う */
  number: '問番号',
  /** 同じテスト内で参照している問番号（例: 3 / "27・28"） */
  reference: '参照する問(同テスト内)',
  referenceScope: 'テスト',
  /** 出題・表示には使わないが残す列 */
  attributes: ['問題文中の年'],
} as const;

const KNOWN_HEADERS: readonly string[] = [
  ICHIMON_V1.id,
  ICHIMON_V1.question,
  ICHIMON_V1.answer,
  ICHIMON_V1.explanation,
  ...ICHIMON_V1.categories,
  ICHIMON_V1.number,
  ICHIMON_V1.reference,
  ...ICHIMON_V1.attributes,
];

/** 原本の ID として受け付ける形（アプリの ID の一部になるため、英数字と . _ - のみ） */
const ORIGINAL_ID = /^[0-9A-Za-z][0-9A-Za-z._-]*$/;

export interface SetConfig {
  /** 問題 ID の接頭辞（例: rekishi6 → rekishi6-1-001）。一度決めたら変えない */
  readonly key: string;
  /** data/questions/source/<受領日>/ に置いたファイル名 */
  readonly file: string;
  /** 読むシート名。シートが1枚なら省略できる */
  readonly sheet?: string;
  /**
   * 問題集のすべての問題に付けるカテゴリー（例: 歴史500問に 科目 = 歴史）。原本にない列の値を補う。
   * ユーザーの了承を得た値だけを書く（2026-12-01, C-112）。原本に同じ列があれば使わずエラーにする
   */
  readonly fixedCategories?: Readonly<Record<string, string>>;
  /** カテゴリーの列で「値なし」と読む記号（例: 地方の "—"）。ユーザーの了承を得た記号だけ（2026-12-01, C-112） */
  readonly noValueMarkers?: readonly string[];
}

export interface ConvertedQuestion {
  readonly question: Question;
  readonly originalId: string;
  /** 原本の行番号（1 始まり） */
  readonly row: number;
}

export interface ConvertResult {
  readonly questions: readonly ConvertedQuestion[];
  readonly errors: readonly string[];
  /** 正規化（改行コード・前後の空白）で文字が変わったセルの数 */
  readonly normalizedCells: number;
}

function describeCell(cell: CellValue): string {
  return cell.type === 'number' ? `数値 ${cell.raw}` : cell.type === 'boolean' ? `真偽値 ${String(cell.value)}` : '文字列';
}

export function convertIchimonSheet(sheet: Sheet, set: SetConfig): ConvertResult {
  const errors: string[] = [];
  let normalizedCells = 0;
  const rowNumbers = [...sheet.rows.keys()].sort((a, b) => a - b);
  const headerRow = rowNumbers[0];
  if (headerRow === undefined) return { questions: [], errors: [`シート「${sheet.name}」が空です`], normalizedCells };

  // 見出し
  const columns = new Map<string, number>();
  for (const [column, cell] of sheet.rows.get(headerRow) ?? []) {
    if (cell.type !== 'string') {
      errors.push(`${sheet.name}!${headerRow}行目: 見出しが文字列ではありません（${describeCell(cell)}）`);
      continue;
    }
    const name = cell.value.trim();
    if (!KNOWN_HEADERS.includes(name)) errors.push(`${sheet.name}: 知らない見出しの列があります「${name}」（変換方法を決める必要があります）`);
    else if (columns.has(name)) errors.push(`${sheet.name}: 見出し「${name}」が2つあります`);
    else columns.set(name, column);
  }
  for (const required of [ICHIMON_V1.id, ICHIMON_V1.question, ICHIMON_V1.answer]) {
    if (!columns.has(required)) errors.push(`${sheet.name}: 必須の列「${required}」がありません`);
  }
  for (const [axis, value] of Object.entries(set.fixedCategories ?? {})) {
    if (columns.has(axis)) errors.push(`${sheet.name}: 「${axis}」は sets.json の fixedCategories と原本の列の両方にあります（どちらかにしてください）`);
    if (normalizeText(value) === '' || normalizeText(value) !== value) errors.push(`sets.json の fixedCategories「${axis}」の値「${value}」が空か、前後に空白があります`);
  }
  const noValueMarkers = new Set(set.noValueMarkers ?? []);
  const hasReferences = columns.has(ICHIMON_V1.reference);
  if (hasReferences && (!columns.has(ICHIMON_V1.number) || !columns.has(ICHIMON_V1.referenceScope))) {
    errors.push(`${sheet.name}: 「${ICHIMON_V1.reference}」を使うには「${ICHIMON_V1.number}」と「${ICHIMON_V1.referenceScope}」の列が必要です`);
  }
  if (errors.length > 0) return { questions: [], errors, normalizedCells };

  interface Draft {
    readonly row: number;
    readonly originalId: string;
    readonly question: Omit<Question, 'references'>;
    readonly scope?: string;
    readonly number?: number;
    readonly referenceNumbers: readonly number[];
  }
  const drafts: Draft[] = [];

  for (const row of rowNumbers) {
    if (row === headerRow) continue;
    const cells = sheet.rows.get(row) ?? new Map<number, CellValue>();
    const isEmptyRow = [...cells.values()].every((cell) => cell.type === 'string' && normalizeText(cell.value) === '');
    if (isEmptyRow) continue;

    const at = `${sheet.name}!${row}行目`;
    const before = errors.length;
    const fail = (message: string) => errors.push(`${at}: ${message}`);
    const cellOf = (name: string) => {
      const column = columns.get(name);
      return column === undefined ? undefined : cells.get(column);
    };
    const text = (name: string, required: boolean): string | undefined => {
      const cell = cellOf(name);
      if (cell === undefined) {
        if (required) fail(`「${name}」が空です`);
        return undefined;
      }
      if (cell.type !== 'string') {
        fail(`「${name}」が文字列ではありません（${describeCell(cell)}）`);
        return undefined;
      }
      const normalized = normalizeText(cell.value);
      if (normalized !== cell.value) normalizedCells += 1;
      if (normalized === '') {
        if (required) fail(`「${name}」が空です`);
        return undefined;
      }
      return normalized;
    };

    const originalId = text(ICHIMON_V1.id, true);
    if (originalId !== undefined && !ORIGINAL_ID.test(originalId)) fail(`ID「${originalId}」に使えない文字があります（英数字と . _ - のみ）`);
    const question = text(ICHIMON_V1.question, true);
    const answer = text(ICHIMON_V1.answer, true);
    const explanation = text(ICHIMON_V1.explanation, false);

    const categories: Record<string, string> = { ...set.fixedCategories };
    for (const name of ICHIMON_V1.categories) {
      const value = text(name, false);
      if (value !== undefined && !noValueMarkers.has(value)) categories[name] = value;
    }

    const attributes: Record<string, string> = {};
    for (const name of ICHIMON_V1.attributes) {
      const cell = cellOf(name);
      if (cell === undefined) continue;
      if (cell.type === 'number') attributes[name] = cell.raw;
      else if (cell.type === 'string') {
        const value = text(name, false);
        if (value !== undefined) attributes[name] = value;
      } else fail(`「${name}」が文字列ではありません（${describeCell(cell)}）`);
    }

    let number: number | undefined;
    if (columns.has(ICHIMON_V1.number)) {
      const cell = cellOf(ICHIMON_V1.number);
      if (cell === undefined) {
        if (hasReferences) fail(`「${ICHIMON_V1.number}」が空です`);
      } else if (cell.type !== 'number' || !Number.isInteger(cell.value) || cell.value < 1) {
        fail(`「${ICHIMON_V1.number}」が 1 以上の整数ではありません（${describeCell(cell)}）`);
      } else {
        number = cell.value;
      }
    }

    const referenceNumbers: number[] = [];
    const refCell = cellOf(ICHIMON_V1.reference);
    if (refCell !== undefined) {
      const parts =
        refCell.type === 'number' ? [refCell.raw] : refCell.type === 'string' ? normalizeText(refCell.value).split(/[・、,，\s]+/) : null;
      if (parts === null || parts.some((part) => !/^[1-9][0-9]*$/.test(part))) {
        fail(`「${ICHIMON_V1.reference}」を問番号として読めません（${refCell.type === 'string' ? refCell.value : describeCell(refCell)}）`);
      } else {
        for (const n of parts.map(Number)) if (!referenceNumbers.includes(n)) referenceNumbers.push(n);
      }
    }

    if (errors.length > before || originalId === undefined || question === undefined || answer === undefined) continue;
    const scope = categories[ICHIMON_V1.referenceScope];
    drafts.push({
      row,
      originalId,
      question: {
        id: `${set.key}-${originalId}`,
        question,
        answer,
        ...(explanation !== undefined ? { explanation } : {}),
        ...(Object.keys(categories).length > 0 ? { categories } : {}),
        ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
      },
      ...(scope !== undefined ? { scope } : {}),
      ...(number !== undefined ? { number } : {}),
      referenceNumbers,
    });
  }

  // ID と（テスト, 問番号）の重複
  const byOriginalId = new Map<string, number>();
  const byScopeNumber = new Map<string, Draft>();
  for (const draft of drafts) {
    const seen = byOriginalId.get(draft.originalId);
    if (seen !== undefined) errors.push(`${sheet.name}!${draft.row}行目: ID「${draft.originalId}」が ${seen}行目と重複しています`);
    else byOriginalId.set(draft.originalId, draft.row);
    if (draft.scope !== undefined && draft.number !== undefined) {
      const key = JSON.stringify([draft.scope, draft.number]);
      const other = byScopeNumber.get(key);
      if (other !== undefined) {
        errors.push(`${sheet.name}!${draft.row}行目: ${draft.scope} の問番号 ${draft.number} が ${other.row}行目と重複しています`);
      } else {
        byScopeNumber.set(key, draft);
      }
    }
  }

  // 参照の解決（同じテスト内の問番号 → 問題 ID）
  const questions: ConvertedQuestion[] = drafts.map((draft) => {
    const references: QuestionReference[] = [];
    for (const n of draft.referenceNumbers) {
      const target = draft.scope === undefined ? undefined : byScopeNumber.get(JSON.stringify([draft.scope, n]));
      if (target === undefined) {
        errors.push(`${sheet.name}!${draft.row}行目: 参照先 ${draft.scope ?? ''} の問番号 ${n} がありません`);
      } else if (target === draft) {
        errors.push(`${sheet.name}!${draft.row}行目: 自分自身を参照しています`);
      } else {
        references.push({ id: target.question.id, label: `(${n})` });
      }
    }
    const { categories, attributes, ...rest } = draft.question;
    const question: Question = {
      ...rest,
      ...(categories !== undefined ? { categories } : {}),
      ...(references.length > 0 ? { references } : {}),
      ...(attributes !== undefined ? { attributes } : {}),
    };
    return { question, originalId: draft.originalId, row: draft.row };
  });

  return { questions, errors, normalizedCells };
}
