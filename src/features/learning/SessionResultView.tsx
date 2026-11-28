/**
 * セッション結果（screen-design.md「6」）。正解数・自信度の内訳・要注意の問題・習得状態の変化。
 */
import { useEffect, useState } from 'react';
import { SegmentedBar } from '../../components/charts';
import { CONFIDENCE_OPTIONS } from '../../components/labels';
import { primaryButtonClass, secondaryButtonClass } from '../../components/ui';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { SessionReport } from '../../services/statistics';
import type { Session } from '../../types/learning';

const CHART_BY_CONFIDENCE = { high: 'bg-chart-1', medium: 'bg-chart-2', low: 'bg-chart-3', unknown: 'bg-chart-4' } as const;

export interface SessionResultViewProps {
  readonly session: Session;
  readonly onExit: () => void;
  readonly onOpenSession: (sessionId: string) => void;
}

export function SessionResultView({ session, onExit, onOpenSession }: SessionResultViewProps) {
  const { index, learning, stats } = useAppContext();
  const [report, setReport] = useState<SessionReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    stats.sessionReport(session.id).then(
      (value) => !cancelled && setReport(value?.report ?? null),
      (reason: unknown) => !cancelled && setError(describeError(reason)),
    );
    return () => {
      cancelled = true;
    };
  }, [stats, session.id]);

  const again = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const next = await learning.startSession({ mode: session.mode, count: session.requestedCount, scope: session.scope });
      onOpenSession(next.id);
    } catch (reason) {
      setError(describeError(reason));
      setStarting(false);
    }
  };

  const completed = session.status === 'completed';
  return (
    <main data-testid="session-ended" data-status={session.status} className="safe-px safe-pt safe-pb mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{completed ? 'おつかれさまでした' : 'この学習は終了しています'}</h1>
        {report !== null && (
          <p data-testid="session-result" className="text-lg tabular-nums">
            {report.answered} 問に回答しました（正解 {report.correct} 問）
          </p>
        )}
        {!completed && (
          <p className="text-base text-ink-muted">
            全 {session.actualCount} 問のうち {session.answeredCount} 問の時点で終了しました。回答済みの記録は保存されています。
          </p>
        )}
      </header>

      {report !== null && report.answered > 0 && (
        <>
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-bold">自信度の内訳</h2>
            <SegmentedBar
              testId="result-confidence"
              segments={CONFIDENCE_OPTIONS.map((option) => ({ label: option.label, value: report.confidence[option.value], color: CHART_BY_CONFIDENCE[option.value] }))}
            />
          </section>

          <p data-testid="result-mastery" className="text-base tabular-nums">
            習得済みになった問題 <span className="font-bold">{report.newlyMastered.length}</span> 問 ・ 学習中に戻った問題{' '}
            <span className="font-bold">{report.demoted.length}</span> 問
          </p>

          <section className="flex flex-col gap-3">
            <h2 className="text-base font-bold">要注意（{report.attention.length} 問）</h2>
            {report.attention.length === 0 ? (
              <p className="text-ink-muted">自信ありで間違えた問題・自信がないまま正解した問題はありませんでした。</p>
            ) : (
              <ul data-testid="result-attention" className="flex flex-col divide-y divide-rule border-y border-rule">
                {report.attention.map((item) => {
                  const question = index.byId.get(item.questionId);
                  return (
                    <li key={item.questionId} data-testid="attention-row" className="flex flex-col gap-1 py-3">
                      <span className="text-sm font-semibold text-ink-muted">
                        {item.kind === 'confidentError' ? '× 自信ありで不正解（思い違いの可能性）' : '○ 正解したが自信なし（まだ定着していない可能性）'}
                      </span>
                      <span className="line-clamp-2 text-base">{question?.question ?? item.questionId}</span>
                      <span className="text-base font-bold">{question?.answer}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {error !== null && (
        <p role="alert" className="text-incorrect">
          {error}
        </p>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <button type="button" data-testid="again-button" className={secondaryButtonClass} disabled={starting} onClick={again}>
          もう一度同じ設定で
        </button>
        <button type="button" data-testid="home-button" className={primaryButtonClass} onClick={onExit}>
          ホームへ
        </button>
      </div>
    </main>
  );
}
