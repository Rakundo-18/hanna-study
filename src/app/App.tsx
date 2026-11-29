/**
 * アプリのルート: 起動処理と画面の切り替え。
 * 起動に失敗した場合はエラーを隠さずに表示する。データの消去はユーザー操作以外では行わない。
 */
import { useEffect, useState } from 'react';
import { CenteredMessage, primaryButtonClass } from '../components/ui';
import { UpdateNotice } from '../components/UpdateNotice';
import { HomeScreen } from '../features/home/HomeScreen';
import { LearningScreen } from '../features/learning/LearningScreen';
import { SelectionScreen } from '../features/selection/SelectionScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { CategoryStatsScreen } from '../features/stats/CategoryStatsScreen';
import { QuestionHistoryScreen } from '../features/stats/QuestionHistoryScreen';
import { StatsScreen } from '../features/stats/StatsScreen';
import type { TabName } from '../components/TabBar';
import { AppContext } from '../hooks/useAppContext';
import { AppUpdateContext } from '../hooks/useAppUpdate';
import { bootstrapApp, type AppContextValue } from '../services/bootstrap';
import { DatasetInvalidError, describeError } from '../services/errors';
import { getAppUpdater } from './pwa';
import { navigate, useRoute } from './router';

type BootState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly value: AppContextValue }
  | { readonly status: 'failed'; readonly error: unknown };

/** 開発時の StrictMode で効果が2回走っても、起動処理は1回だけにする */
let bootPromise: Promise<AppContextValue> | null = null;

export function App() {
  const [boot, setBoot] = useState<BootState>({ status: 'loading' });
  const [dbNotice, setDbNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    bootPromise ??= bootstrapApp({
      onBlocked: () => setDbNotice('別のタブで古い版のアプリが開いています。そのタブを閉じてください。'),
      onVersionChange: () => setDbNotice('別のタブで新しい版のアプリが開かれました。このタブを再読み込みしてください。'),
    });
    bootPromise.then(
      (value) => {
        if (!cancelled) setBoot({ status: 'ready', value });
      },
      (error: unknown) => {
        if (!cancelled) setBoot({ status: 'failed', error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AppUpdateContext.Provider value={getAppUpdater()}>
      {dbNotice !== null && (
        <p role="alert" className="safe-px bg-incorrect py-2 text-center text-sm text-white">
          {dbNotice}
        </p>
      )}
      {boot.status === 'loading' && <CenteredMessage title="読み込み中…" />}
      {boot.status === 'failed' && <BootFailure error={boot.error} />}
      {boot.status === 'ready' && (
        <AppContext.Provider value={boot.value}>
          <Screens />
        </AppContext.Provider>
      )}
    </AppUpdateContext.Provider>
  );
}

function Screens() {
  const route = useRoute();
  const goHome = () => navigate({ name: 'home' });
  const openSession = (sessionId: string) => navigate({ name: 'learn', sessionId });
  const onTab = (tab: TabName) => navigate({ name: tab });
  switch (route.name) {
    case 'home':
      return <HomeScreen onOpenSession={openSession} onOpenSelection={() => navigate({ name: 'select' })} onTab={onTab} />;
    case 'stats':
      return (
        <StatsScreen
          onTab={onTab}
          onOpenCategories={() => navigate({ name: 'statsCategories' })}
          onOpenQuestions={() => navigate({ name: 'statsQuestions' })}
        />
      );
    case 'statsCategories':
      return <CategoryStatsScreen onBack={() => navigate({ name: 'stats' })} />;
    case 'statsQuestions':
      return (
        <QuestionHistoryScreen
          key={route.questionId ?? 'list'}
          {...(route.questionId !== undefined ? { questionId: route.questionId } : {})}
          onOpenQuestion={(questionId) => navigate({ name: 'statsQuestions', questionId })}
          onBack={() => navigate(route.questionId === undefined ? { name: 'stats' } : { name: 'statsQuestions' })}
        />
      );
    case 'settings':
      return <SettingsScreen onTab={onTab} />;
    case 'select':
      return <SelectionScreen onStarted={openSession} onBack={goHome} />;
    case 'learn':
      return <LearningScreen key={route.sessionId} sessionId={route.sessionId} onExit={goHome} onOpenSession={openSession} />;
  }
}

function BootFailure({ error }: { readonly error: unknown }) {
  return (
    <CenteredMessage title="起動できませんでした">
      <UpdateNotice />
      <p role="alert" data-testid="boot-error" className="text-base leading-relaxed text-incorrect">
        {describeError(error)}
      </p>
      {error instanceof DatasetInvalidError && (
        <ul className="max-h-[50dvh] list-disc overflow-y-auto pl-6 text-sm leading-relaxed">
          {error.issues.map((issue, i) => (
            <li key={i}>{issue.message}</li>
          ))}
        </ul>
      )}
      <p className="text-sm leading-relaxed text-ink-muted">学習記録は削除されていません。</p>
      <button type="button" className={primaryButtonClass} onClick={() => window.location.reload()}>
        再読み込み
      </button>
    </CenteredMessage>
  );
}
