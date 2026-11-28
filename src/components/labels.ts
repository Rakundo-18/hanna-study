import type { Confidence } from '../types/learning';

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
