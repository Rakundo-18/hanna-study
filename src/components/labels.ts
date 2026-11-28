import type { Bucket, Confidence, SelectionMode, SelectionSettings } from '../types/learning';

/** 自信度の表示（C-205, C-304）。並び順: 自信あり → 少し不安 → 自信なし → 全く分からない（screen-design.md） */
export const CONFIDENCE_OPTIONS: ReadonlyArray<{
  readonly value: Confidence;
  readonly label: string;
  /** 単一色相の濃淡（ui-ux-guidelines.md）。文字とのコントラストは 4.5:1 以上 */
  readonly className: string;
}> = [
  { value: 'high', label: '自信あり', className: 'bg-confidence-high text-white' },
  { value: 'medium', label: '少し不安', className: 'bg-confidence-medium text-ink' },
  { value: 'low', label: '自信なし', className: 'bg-confidence-low text-ink' },
  { value: 'unknown', label: '全く分からない', className: 'border border-rule bg-confidence-unknown text-ink' },
];

/** 出題モード（C-401, F-6-1）。説明は screen-design.md の例にならう（PROPOSED） */
export const MODE_OPTIONS: ReadonlyArray<{ readonly value: SelectionMode; readonly name: string; readonly description: string }> = [
  { value: 'mix', name: '総合おまかせ', description: '苦手・復習時期・未学習の問題をバランスよく' },
  { value: 'weak', name: '苦手克服', description: '間違えた・自信がなかった問題を中心に' },
  { value: 'review', name: '忘却対策', description: '復習の時期が来た・忘れかけている問題を中心に' },
];

/** 出題で選ばれた理由（バケット）の表示名 */
export const BUCKET_LABELS: Readonly<Record<Bucket, string>> = {
  weak: '苦手',
  due: '復習時期',
  new: '未学習',
  mastered: '習得済み',
  upcoming: '学習中',
};

/** 未分類（カテゴリーの値がない問題: U-11） */
export const UNCATEGORIZED_LABEL = '未分類';

export function modeName(mode: SelectionMode): string {
  return MODE_OPTIONS.find((option) => option.value === mode)?.name ?? mode;
}

/** 「総合おまかせ ・ 10問 ・ 時代: 江戸・明治」の形の要約 */
export function describeSelection(settings: SelectionSettings): string {
  const { scope } = settings;
  let range = 'すべての問題';
  if (scope.type === 'categories') {
    const values = [...scope.values, ...(scope.includeUncategorized === true ? [UNCATEGORIZED_LABEL] : [])];
    const shown = values.slice(0, 3).join('・') + (values.length > 3 ? ` ほか${values.length - 3}` : '');
    range = `${scope.axis}: ${shown}`;
  }
  return `${modeName(settings.mode)} ・ ${settings.count}問 ・ ${range}`;
}
