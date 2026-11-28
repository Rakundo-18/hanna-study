/**
 * ホーム画面（Phase 1 は最小限: docs/development/tasks.md 1-9）。
 * 主要操作は画面下部に置く（ui-ux-guidelines.md）。学習開始まで1タップ。
 */
import { useEffect, useState } from 'react';
import { CenteredMessage, SampleDataNotice, primaryButtonClass, secondaryButtonClass } from '../../components/ui';
import { appConfig } from '../../config/app';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { HomeSummary } from '../../services/learning-service';

export interface HomeScreenProps {
  readonly onOpenSession: (sessionId: string) => void;
}

export function HomeScreen({ onOpenSession }: HomeScreenProps) {
  const { index, learning } = useAppContext();
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    learning.getHomeSummary().then(
      (value) => {
        if (!cancelled) setSummary(value);
      },
      (reason: unknown) => {
        if (!cancelled) setError(describeError(reason));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [learning]);

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setError(null);
    try {
      const session = await learning.startSession({ count: appConfig.defaultQuestionCount });
      onOpenSession(session.id);
    } catch (reason) {
      setError(describeError(reason));
      setStarting(false);
    }
  };

  if (summary === null && error === null) {
    return <CenteredMessage title="読み込み中…" />;
  }

  const questionCount = index.dataset.questions.length;
  const plannedCount = Math.min(appConfig.defaultQuestionCount, questionCount);
  const active = summary?.activeSession ?? null;

  return (
    <main
      data-testid="home-screen"
      className="safe-px safe-pt safe-pb mx-auto flex min-h-dvh max-w-xl flex-col gap-8"
    >
      <header className="flex flex-col gap-3 pt-10">
        <h1 className="text-3xl font-bold tracking-wide">OneQuestion</h1>
        {summary !== null && (
          <p data-testid="home-stats" className="text-base text-ink-muted tabular-nums">
            問題 {questionCount} 問 ・ 回答記録 {summary.answerCount} 件
          </p>
        )}
        {index.isSample && <SampleDataNotice />}
      </header>

      <section className="mt-auto flex flex-col gap-4 pb-6">
        {error !== null && (
          <p role="alert" className="rounded-lg border border-incorrect bg-surface px-4 py-3 text-base text-incorrect">
            {error}
          </p>
        )}

        {active !== null && (
          <button
            type="button"
            data-testid="resume-button"
            className={primaryButtonClass}
            disabled={starting}
            onClick={() => onOpenSession(active.id)}
          >
            続きから（{active.answeredCount} / {active.actualCount}）
          </button>
        )}

        <button
          type="button"
          data-testid="start-button"
          className={active === null ? primaryButtonClass : secondaryButtonClass}
          disabled={starting}
          onClick={start}
        >
          {active === null ? '学習を始める' : '新しく始める'}
        </button>

        <p className="text-sm leading-relaxed text-ink-muted">
          {plannedCount} 問・全問題（暫定の出題順: 未回答の問題 → 前回の回答が古い問題）
        </p>
        {active !== null && (
          <p className="text-sm leading-relaxed text-ink-muted">
            新しく始めると、中断中の学習は終了します。回答済みの記録は残ります。
          </p>
        )}
      </section>
    </main>
  );
}
