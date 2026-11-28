/**
 * カテゴリー別統計（screen-design.md「8」, C-702, C-703）。
 * 正答率と平均自信度を別々の横棒で並べ、「正答率は高いが自信が低い」カテゴリーに印を付ける。
 */
import { useEffect, useState } from 'react';
import { Meter, percent } from '../../components/charts';
import { UNCATEGORIZED_LABEL } from '../../components/labels';
import { CenteredMessage } from '../../components/ui';
import { statsConfig } from '../../config/stats';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { StatsSnapshot } from '../../services/stats-service';

export interface CategoryStatsScreenProps {
  readonly onBack: () => void;
}

type Sort = 'data' | 'weakness';

export function CategoryStatsScreen({ onBack }: CategoryStatsScreenProps) {
  const { index, stats } = useAppContext();
  const axes = index.dataset.categoryAxes ?? [];
  const [axis, setAxis] = useState(axes[0] ?? '');
  const [sort, setSort] = useState<Sort>('data');
  const [snapshot, setSnapshot] = useState<StatsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    stats.loadSnapshot().then(
      (value) => !cancelled && setSnapshot(value),
      (reason: unknown) => !cancelled && setError(describeError(reason)),
    );
    return () => {
      cancelled = true;
    };
  }, [stats]);

  const header = (
    <header className="safe-px safe-pt flex items-center gap-4 border-b border-rule pb-3">
      <button type="button" data-testid="back-button" className="min-h-12 rounded-lg px-3 text-base text-ink-muted active:bg-surface" onClick={onBack}>
        ← 統計
      </button>
      <h1 className="text-lg font-bold">カテゴリー別の統計</h1>
    </header>
  );

  if (axes.length === 0) {
    return (
      <div className="min-h-dvh">
        {header}
        <p className="safe-px py-8 text-ink-muted">この問題データにはカテゴリーがありません。</p>
      </div>
    );
  }
  if (snapshot === null) {
    return error === null ? <CenteredMessage title="読み込み中…" /> : (
      <CenteredMessage title="統計を読み込めませんでした">
        <p role="alert" className="text-incorrect">{error}</p>
      </CenteredMessage>
    );
  }

  const rows = stats.categoryRows(snapshot, axis);
  const sorted = sort === 'weakness' ? [...rows].sort((a, b) => (b.weakness ?? -1) - (a.weakness ?? -1)) : rows;

  return (
    <div className="min-h-dvh">
      {header}
      <main data-testid="category-stats-screen" className="safe-px mx-auto flex max-w-3xl flex-col gap-6 py-6">
        <div role="radiogroup" aria-label="カテゴリーの軸" className="flex flex-wrap gap-2">
          {axes.map((name) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={axis === name}
              data-testid={`category-axis-${name}`}
              className={`min-h-12 rounded-lg px-4 text-base ${axis === name ? 'border-2 border-accent bg-accent-soft' : 'border border-rule bg-surface'}`}
              onClick={() => setAxis(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-ink-muted">
            <span className="mr-1 font-bold text-ink">▲</span>＝正答率は高い（{percent(statsConfig.highAccuracy)}以上）が、自信が低い（平均{' '}
            {percent(statsConfig.lowConfidence)} 未満）
          </p>
          <button
            type="button"
            data-testid="sort-weakness"
            aria-pressed={sort === 'weakness'}
            className={`min-h-12 rounded-lg px-4 text-base ${sort === 'weakness' ? 'border-2 border-accent bg-accent-soft' : 'border border-rule bg-surface'}`}
            onClick={() => setSort(sort === 'weakness' ? 'data' : 'weakness')}
          >
            苦手度の高い順
          </button>
        </div>

        <ul className="flex flex-col divide-y divide-rule border-y border-rule">
          {sorted.map((row) => (
            <li key={row.value ?? UNCATEGORIZED_LABEL} data-testid="category-row" data-value={row.value ?? ''} className="flex flex-col gap-2 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-lg font-bold">
                  {row.highAccuracyLowConfidence && (
                    <span data-testid="high-accuracy-low-confidence" className="mr-1" aria-label="正答率は高いが自信が低い">
                      ▲
                    </span>
                  )}
                  {row.value ?? UNCATEGORIZED_LABEL}
                </p>
                <p className="text-sm text-ink-muted tabular-nums">
                  {row.questionCount} 問 ・ 回答 {row.answers} 回 ・ 苦手度 {percent(row.weakness)} ・ 習得率 {percent(row.masteredRate)}
                </p>
              </div>
              <div className="grid grid-cols-[5rem_1fr] items-center gap-x-3 gap-y-1 text-sm">
                <span className="text-ink-muted">正答率</span>
                <Meter value={row.correctRate} label="正答率" />
                <span className="text-ink-muted">平均自信度</span>
                <Meter value={row.averageConfidence} label="平均自信度" />
              </div>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
