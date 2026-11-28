/**
 * 統計のグラフ部品（ライブラリを使わず HTML/CSS で描く: technical-stack.md）。
 * 決まり（dataviz）: 2軸にしない／細い棒・4px の角丸・基線から伸ばす／隣り合う塗りは 2px の隙間／
 * 文字は文字色（データの色を使わない）／2系列以上は凡例を出し、値は数字でも読める。
 */
import type { ReactNode } from 'react';

export const CHART_COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4'] as const;

export const percent = (value: number | null, digits = 0): string => (value === null ? '—' : `${(value * 100).toFixed(digits)}%`);

export interface Segment {
  readonly label: string;
  readonly value: number;
  /** Tailwind の背景色クラス */
  readonly color: string;
}

/** 1つの全体を部分に分けた帯（例: 習得状態の内訳）。凡例に件数と割合を出す */
export function SegmentedBar({ segments, testId }: { readonly segments: readonly Segment[]; readonly testId?: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  return (
    <div data-testid={testId} className="flex flex-col gap-3">
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-chart-empty" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join('、')}>
        {total > 0 &&
          segments
            .filter((segment) => segment.value > 0)
            .map((segment) => (
              <div key={segment.label} className={`h-full ${segment.color}`} style={{ width: `${(segment.value / total) * 100}%` }} title={`${segment.label} ${segment.value}`} />
            ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2">
            <span className={`inline-block h-3 w-3 rounded-sm ${segment.color}`} aria-hidden="true" />
            <span>{segment.label}</span>
            <span className="font-semibold">{segment.value}</span>
            <span className="text-ink-muted">{total === 0 ? '' : percent(segment.value / total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface Column {
  readonly key: string;
  /** 軸の目盛りに出す短いラベル（間引いて表示） */
  readonly label: string;
  /** null = 値なし（例: 回答のない日の正答率） */
  readonly value: number | null;
  readonly title: string;
}

/** 1系列の縦棒（例: 日ごとの回答数）。目盛りは 0・中間・最大の3本 */
export function ColumnChart({
  columns,
  max,
  formatTick,
  testId,
}: {
  readonly columns: readonly Column[];
  readonly max: number;
  readonly formatTick: (value: number) => string;
  readonly testId?: string;
}) {
  const top = Math.max(max, 1);
  const ticks = [top, top / 2, 0];
  const labelEvery = Math.max(1, Math.ceil(columns.length / 6));
  return (
    <div data-testid={testId} className="flex gap-2">
      <div className="flex h-32 flex-col justify-between text-right text-xs text-ink-muted tabular-nums" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
            {formatTick(tick)}
          </span>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="relative h-32 border-b border-rule">
          <div className="absolute inset-x-0 top-0 border-t border-rule/60" aria-hidden="true" />
          <div className="absolute inset-x-0 top-1/2 border-t border-rule/60" aria-hidden="true" />
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {columns.map((column) => (
              <div key={column.key} className="flex h-full flex-1 items-end justify-center" title={column.title}>
                {column.value !== null && column.value > 0 && (
                  <div className="w-full max-w-6 rounded-t bg-chart-2" style={{ height: `${Math.min(1, column.value / top) * 100}%` }} />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-[2px] text-xs text-ink-muted tabular-nums" aria-hidden="true">
          {columns.map((column, i) => (
            <span key={column.key} className="flex-1 overflow-visible whitespace-nowrap text-center">
              {i % labelEvery === 0 || i === columns.length - 1 ? column.label : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 0〜1 の値を横棒で（例: カテゴリーの正答率）。空きの部分は同じ色相の淡い段階 */
export function Meter({ value, label }: { readonly value: number | null; readonly label: string }) {
  return (
    <div className="flex items-center gap-3" title={`${label} ${percent(value)}`}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-chart-empty" role="img" aria-label={`${label} ${percent(value)}`}>
        {value !== null && <div className="h-full rounded-full bg-chart-2" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />}
      </div>
      <span className="w-12 text-right text-sm tabular-nums">{percent(value)}</span>
    </div>
  );
}

/** 数字の並び（統計の上段）。カードの格子にせず1行に並べる（screen-design.md） */
export function FigureRow({ items }: { readonly items: ReadonlyArray<{ readonly label: string; readonly value: ReactNode; readonly testId?: string }> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1">
          <dt className="text-sm text-ink-muted">{item.label}</dt>
          <dd data-testid={item.testId} className="text-3xl font-semibold tabular-nums">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
