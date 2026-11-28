/**
 * 出題範囲（C-602, C-603）と出題設定の扱い。
 * カテゴリーは1つの軸の中で複数の値を選ぶ（PROPOSED: U-20）。値のない問題は「未分類」として選べる（PROPOSED: U-11）。
 */
import { appConfig } from '../config/app';
import type { QuestionIndex } from '../questions/question-index';
import type { SelectionMode, SelectionSettings, SessionScope } from '../types/learning';

export const SELECTION_MODES: readonly SelectionMode[] = ['mix', 'weak', 'review'];

export const DEFAULT_SELECTION: SelectionSettings = {
  mode: 'mix',
  count: appConfig.defaultQuestionCount,
  scope: { type: 'all' },
};

/** 出題範囲に入る問題 ID（データの並び順） */
export function candidatesForScope(index: QuestionIndex, scope: SessionScope): string[] {
  if (scope.type === 'all') return [...index.ids];
  const values = new Set(scope.values);
  return index.ids.filter((id) => {
    const value = index.byId.get(id)?.categories?.[scope.axis];
    return value === undefined ? scope.includeUncategorized === true : values.has(value);
  });
}

export interface AxisValueCount {
  readonly value: string;
  readonly count: number;
}

/** 軸の値ごとの問題数（データに現れた順）と、値のない問題の数 */
export function axisValueCounts(index: QuestionIndex, axis: string): { values: AxisValueCount[]; uncategorized: number } {
  const counts = new Map<string, number>((index.categoryValues.get(axis) ?? []).map((value) => [value, 0]));
  let uncategorized = 0;
  for (const id of index.ids) {
    const value = index.byId.get(id)?.categories?.[axis];
    if (value === undefined) uncategorized += 1;
    else counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return { values: [...counts].map(([value, count]) => ({ value, count })), uncategorized };
}

/**
 * 保存されていた出題設定を、今の問題データと設定値で確かめる。
 * 使えない部分（消えたカテゴリー、選択肢にない出題数など）は既定値に戻す。
 */
export function normalizeSelection(raw: unknown, index: QuestionIndex): SelectionSettings {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SELECTION;
  const value = raw as Partial<Record<keyof SelectionSettings, unknown>>;
  const mode = SELECTION_MODES.includes(value.mode as SelectionMode) ? (value.mode as SelectionMode) : DEFAULT_SELECTION.mode;
  const count = (appConfig.questionCountOptions as readonly number[]).includes(value.count as number)
    ? (value.count as number)
    : DEFAULT_SELECTION.count;
  return { mode, count, scope: normalizeScope(value.scope, index) };
}

function normalizeScope(raw: unknown, index: QuestionIndex): SessionScope {
  if (typeof raw !== 'object' || raw === null) return { type: 'all' };
  const scope = raw as { type?: unknown; axis?: unknown; values?: unknown; includeUncategorized?: unknown };
  if (scope.type !== 'categories' || typeof scope.axis !== 'string') return { type: 'all' };
  const known = index.categoryValues.get(scope.axis);
  if (known === undefined) return { type: 'all' };
  const values = Array.isArray(scope.values) ? known.filter((item) => (scope.values as unknown[]).includes(item)) : [];
  const includeUncategorized = scope.includeUncategorized === true && axisValueCounts(index, scope.axis).uncategorized > 0;
  if (values.length === 0 && !includeUncategorized) return { type: 'all' };
  return { type: 'categories', axis: scope.axis, values, ...(includeUncategorized ? { includeUncategorized } : {}) };
}
