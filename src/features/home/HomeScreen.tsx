/**
 * ホーム画面（screen-design.md「1. ホーム」）。主要操作は画面下部に置く（ui-ux-guidelines.md）。
 * 学習開始まで最短1タップ（前回の設定で開始）。設定を変えるときは出題設定画面へ。
 */
import { useEffect, useState } from 'react';
import { describeSelection } from '../../components/labels';
import { TabBar, type TabName } from '../../components/TabBar';
import { CenteredMessage, SampleDataNotice, primaryButtonClass, secondaryButtonClass } from '../../components/ui';
import { UpdateNotice } from '../../components/UpdateNotice';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { HomeSummary } from '../../services/learning-service';

export interface HomeScreenProps {
  readonly onOpenSession: (sessionId: string) => void;
  readonly onOpenSelection: () => void;
  readonly onTab: (tab: TabName) => void;
}

export function HomeScreen({ onOpenSession, onOpenSelection, onTab }: HomeScreenProps) {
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

  if (summary === null) {
    return error === null ? (
      <CenteredMessage title="読み込み中…" />
    ) : (
      <CenteredMessage title="読み込めませんでした">
        <p role="alert" className="text-incorrect">
          {error}
        </p>
      </CenteredMessage>
    );
  }

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setError(null);
    try {
      const session = await learning.startSession(summary.lastSelection);
      onOpenSession(session.id);
    } catch (reason) {
      setError(`${describeError(reason)}。「設定を変えて始める」から出題範囲を確かめてください。`);
      setStarting(false);
    }
  };

  const active = summary.activeSession;

  return (
    <div className="flex min-h-dvh flex-col">
    <main data-testid="home-screen" className="safe-px safe-pt mx-auto flex w-full max-w-xl flex-1 flex-col gap-8">
      <header className="flex flex-col gap-3 pt-10">
        <h1 className="text-3xl font-bold tracking-wide">OneQuestion</h1>
        <p data-testid="home-stats" className="text-base text-ink-muted tabular-nums">
          問題 {index.dataset.questions.length} 問 ・ 回答記録 {summary.answerCount} 件
        </p>
        {index.isSample && <SampleDataNotice />}
        <UpdateNotice />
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

        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-testid="start-button"
            className={active === null ? primaryButtonClass : secondaryButtonClass}
            disabled={starting}
            onClick={start}
          >
            {active === null ? '学習を始める' : '新しく始める'}
          </button>
          <p data-testid="last-selection" className="text-center text-sm text-ink-muted">
            {describeSelection(summary.lastSelection)}
          </p>
        </div>

        <button
          type="button"
          data-testid="open-selection"
          className={secondaryButtonClass}
          disabled={starting}
          onClick={onOpenSelection}
        >
          設定を変えて始める
        </button>

        {active !== null && (
          <p className="text-sm leading-relaxed text-ink-muted">
            新しく始めると、中断中の学習は終了します。回答済みの記録は残ります。
          </p>
        )}
      </section>
    </main>
    <TabBar current="home" onSelect={onTab} />
    </div>
  );
}
