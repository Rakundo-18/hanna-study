/**
 * 学習統計（screen-design.md「7」, C-701〜C-704）。正答率と自信度は別の軸として並べる（C-703）。
 */
import { useEffect, useState } from 'react';
import { ColumnChart, FigureRow, SegmentedBar, percent } from '../../components/charts';
import { CONFIDENCE_OPTIONS } from '../../components/labels';
import { TabBar, type TabName } from '../../components/TabBar';
import { CenteredMessage, secondaryButtonClass } from '../../components/ui';
import { statsConfig } from '../../config/stats';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { StatsSnapshot } from '../../services/stats-service';
import type { TrendPoint } from '../../services/statistics';

export interface StatsScreenProps {
  readonly onTab: (tab: TabName) => void;
  readonly onOpenCategories: () => void;
  readonly onOpenQuestions: () => void;
}

const CHART_BY_CONFIDENCE = { high: 'bg-chart-1', medium: 'bg-chart-2', low: 'bg-chart-3', unknown: 'bg-chart-4' } as const;
type Period = (typeof statsConfig.trendPeriods)[number] | 'all';

const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const pointLabel = (point: TrendPoint) => (point.from === point.to ? shortDate(point.from) : `${shortDate(point.from)}〜`);

/** 学習日のカレンダーの濃さ（1日の回答数） */
function heatClass(answers: number): string {
  if (answers === 0) return 'bg-chart-empty';
  if (answers < 10) return 'bg-chart-4';
  if (answers < 20) return 'bg-chart-3';
  if (answers < 30) return 'bg-chart-2';
  return 'bg-chart-1';
}

export function StatsScreen({ onTab, onOpenCategories, onOpenQuestions }: StatsScreenProps) {
  const { stats } = useAppContext();
  const [snapshot, setSnapshot] = useState<StatsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>(7);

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

  if (snapshot === null) {
    return error === null ? <CenteredMessage title="読み込み中…" /> : (
      <CenteredMessage title="統計を読み込めませんでした">
        <p role="alert" className="text-incorrect">{error}</p>
      </CenteredMessage>
    );
  }

  const overview = stats.overview(snapshot);
  const trend = stats.trend(snapshot, period);
  const calendar = stats.calendar(snapshot);
  const maxAnswers = Math.max(...trend.map((point) => point.answers), 1);

  return (
    <div className="flex min-h-dvh flex-col">
      <main data-testid="stats-screen" className="safe-px safe-pt mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 pb-10 pt-8">
        <h1 className="text-2xl font-bold">学習統計</h1>

        <FigureRow
          items={[
            { label: '総回答数', value: overview.totalAnswers, testId: 'stat-total' },
            { label: '正答率', value: percent(overview.correctRate), testId: 'stat-correct-rate' },
            { label: '学習済み問題数', value: <>{overview.learnedQuestions}<span className="text-base font-normal text-ink-muted"> / {overview.questionCount}</span></>, testId: 'stat-learned' },
            { label: '連続学習日数', value: <>{overview.streak}<span className="text-base font-normal text-ink-muted"> 日</span></>, testId: 'stat-streak' },
          ]}
        />
        <p className="-mt-6 text-sm leading-relaxed text-ink-muted tabular-nums">
          今日 {overview.todayAnswers} 問 ・ 学習した日数 {overview.studyDays} 日 ・ 各問題の最新の回答の正答率 {percent(overview.latestCorrectRate)}
          {overview.orphanAnswers > 0 && ` ・ 問題データから消えた問題の回答 ${overview.orphanAnswers} 件は含めていません`}
        </p>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">習得状態</h2>
          <SegmentedBar
            testId="mastery-bar"
            segments={[
              { label: '習得済み', value: overview.mastery.mastered, color: 'bg-chart-1' },
              { label: '学習中', value: overview.mastery.learning, color: 'bg-chart-3' },
              { label: '未学習', value: overview.mastery.new, color: 'bg-chart-empty' },
            ]}
          />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">正誤と自信度</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            正解のうち「自信なし」「全く分からない」だった回答: <span className="font-semibold text-ink tabular-nums">{percent(overview.shakyCorrectRate)}</span>（まだ定着していない可能性があります）
          </p>
          <div className="overflow-x-auto">
            <table data-testid="confidence-matrix" className="w-full min-w-[28rem] border-collapse text-sm tabular-nums">
              <thead>
                <tr className="text-ink-muted">
                  <th className="py-2 text-left font-normal" />
                  {CONFIDENCE_OPTIONS.map((option) => (
                    <th key={option.value} className="px-2 py-2 text-right font-normal">{option.label}</th>
                  ))}
                  <th className="px-2 py-2 text-right font-normal">計</th>
                </tr>
              </thead>
              <tbody>
                {(['correct', 'incorrect'] as const).map((row) => {
                  const counts = overview.matrix[row];
                  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
                  return (
                    <tr key={row} className="border-t border-rule">
                      <th className="py-3 text-left font-semibold">{row === 'correct' ? '○ 正解' : '× 不正解'}</th>
                      {CONFIDENCE_OPTIONS.map((option) => (
                        <td key={option.value} className="px-2 py-3 text-right">
                          <span className="font-semibold">{counts[option.value]}</span>
                          <span className="ml-1 text-xs text-ink-muted">{total === 0 ? '' : percent(counts[option.value] / total)}</span>
                        </td>
                      ))}
                      <td className="px-2 py-3 text-right font-semibold">{total}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <SegmentedBar
            segments={CONFIDENCE_OPTIONS.map((option) => ({ label: option.label, value: overview.confidence[option.value], color: CHART_BY_CONFIDENCE[option.value] }))}
          />
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">推移</h2>
            <div role="radiogroup" aria-label="期間" className="flex gap-2">
              {[...statsConfig.trendPeriods, 'all' as const].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={period === value}
                  data-testid={`period-${value}`}
                  className={`min-h-12 rounded-lg px-4 text-base ${period === value ? 'border-2 border-accent bg-accent-soft' : 'border border-rule bg-surface'}`}
                  onClick={() => setPeriod(value)}
                >
                  {value === 'all' ? '全期間' : `${value}日`}
                </button>
              ))}
            </div>
          </div>
          <h3 className="text-sm text-ink-muted">回答数{trend.length > 0 && trend[0]?.from !== trend[0]?.to ? '（週ごと）' : '（日ごと）'}</h3>
          <ColumnChart
            testId="trend-answers"
            max={maxAnswers}
            formatTick={(value) => String(Math.round(value))}
            columns={trend.map((point) => ({ key: point.from, label: pointLabel(point), value: point.answers, title: `${pointLabel(point)} ${point.answers} 問` }))}
          />
          <h3 className="text-sm text-ink-muted">正答率（回答のない期間は空き）</h3>
          <ColumnChart
            testId="trend-correct"
            max={1}
            formatTick={(value) => percent(value)}
            columns={trend.map((point) => ({
              key: point.from,
              label: pointLabel(point),
              value: point.answers === 0 ? null : point.correct / point.answers,
              title: `${pointLabel(point)} ${point.answers === 0 ? '回答なし' : percent(point.correct / point.answers)}`,
            }))}
          />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">学習した日</h2>
          <div className="flex gap-1" data-testid="study-calendar" aria-label={`直近 ${statsConfig.calendarWeeks} 週の学習日`}>
            <div className="flex flex-col gap-1 pr-1 text-xs text-ink-muted" aria-hidden="true">
              {['月', '火', '水', '木', '金', '土', '日'].map((day) => (
                <span key={day} className="flex h-5 items-center">{day}</span>
              ))}
            </div>
            {calendar.map((week, w) => (
              <div key={w} className="flex flex-1 flex-col gap-1">
                {week.map((day, d) =>
                  day === null ? (
                    <span key={d} className="h-5" />
                  ) : (
                    <span key={day.date} className={`h-5 max-w-8 rounded-sm ${heatClass(day.answers)}`} title={`${shortDate(day.date)} ${day.answers} 問`} />
                  ),
                )}
              </div>
            ))}
          </div>
          <p className="flex items-center gap-2 text-xs text-ink-muted">
            少ない
            {['bg-chart-empty', 'bg-chart-4', 'bg-chart-3', 'bg-chart-2', 'bg-chart-1'].map((color) => (
              <span key={color} className={`inline-block h-3 w-3 rounded-sm ${color}`} aria-hidden="true" />
            ))}
            多い（1日 0 / 1〜9 / 10〜19 / 20〜29 / 30問以上）
          </p>
        </section>

        <section className="flex flex-col gap-3 sm:flex-row">
          <button type="button" data-testid="open-category-stats" className={secondaryButtonClass} onClick={onOpenCategories}>
            カテゴリー別の統計
          </button>
          <button type="button" data-testid="open-question-history" className={secondaryButtonClass} onClick={onOpenQuestions}>
            問題ごとの履歴
          </button>
        </section>
      </main>
      <TabBar current="stats" onSelect={onTab} />
    </div>
  );
}
