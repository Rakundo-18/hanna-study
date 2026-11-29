/**
 * 設定（screen-design.md「10. 設定」）: 開き方・保存状態・データの件数・版。
 * バックアップ・復元と学習データの消去は U-01 の確定後（Phase 5）。
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { TabBar, type TabName } from '../../components/TabBar';
import { SampleDataNotice, secondaryButtonClass } from '../../components/ui';
import { buildInfo } from '../../config/build';
import { useAppContext } from '../../hooks/useAppContext';
import { useAppUpdate } from '../../hooks/useAppUpdate';
import type { UpdateStatus } from '../../services/app-update';
import { describeError } from '../../services/errors';
import { formatBytes, type StorageStatus } from '../../services/storage-status';
import type { DataSummary } from '../../services/system-service';

export interface SettingsScreenProps {
  readonly onTab: (tab: TabName) => void;
}

const PERSISTENCE_TEXT = {
  granted: '保護されています。端末の容量が少なくなっても、ブラウザが自動で記録を消すことはありません（自分で消した場合を除く）。',
  denied: '保護されていません。端末の容量が少なくなると、ブラウザが記録を消すことがあります。ホーム画面に追加したアプリから使うと許可されやすくなります。',
  unsupported: 'この環境では確認できません。',
} as const;

const UPDATE_TEXT: Record<UpdateStatus, string> = {
  disabled: '開発中のため、オフライン機能は止めています。',
  unsupported: 'この環境ではオフラインで使えません（HTTPS で配信すると使えます）。',
  checking: '確認しています…',
  current: '最新の状態です。オフラインでも使えます。',
  ready: '新しいバージョンがあります。',
  applying: '更新しています…',
  failed: 'オフライン機能を準備できませんでした。インターネットにつながっているときに開き直してください。',
};

function formatBuiltAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function SettingsScreen({ onTab }: SettingsScreenProps) {
  const { system, index } = useAppContext();
  const { status: updateStatus, updater } = useAppUpdate();
  const [summary, setSummary] = useState<DataSummary | null>(null);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [checking, setChecking] = useState(false);
  const displayMode = system.displayMode();

  const loadStorage = useCallback(() => system.storageStatus().then(setStorage), [system]);

  useEffect(() => {
    let cancelled = false;
    system.dataSummary().then(
      (value) => !cancelled && setSummary(value),
      (reason: unknown) => !cancelled && setError(describeError(reason)),
    );
    system.storageStatus().then((value) => !cancelled && setStorage(value));
    return () => {
      cancelled = true;
    };
  }, [system]);

  const askPersistence = async () => {
    setRequesting(true);
    try {
      await system.requestPersistence();
      await loadStorage();
    } finally {
      setRequesting(false);
    }
  };

  const checkUpdate = async () => {
    setChecking(true);
    try {
      await updater.check();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <main data-testid="settings-screen" className="safe-px safe-pt mx-auto flex w-full max-w-xl flex-1 flex-col gap-10 pb-10 pt-8">
        <h1 className="text-2xl font-bold">設定</h1>
        {index.isSample && <SampleDataNotice />}
        {error !== null && (
          <p role="alert" className="rounded-lg border border-incorrect bg-surface px-4 py-3 text-base text-incorrect">
            {error}
          </p>
        )}

        <Section title="開き方">
          {displayMode === 'standalone' ? (
            <p data-testid="display-mode" data-mode="standalone" className="text-base leading-relaxed">
              ホーム画面に追加したアプリで開いています。
            </p>
          ) : (
            <div data-testid="display-mode" data-mode="browser" className="flex flex-col gap-2 rounded-lg border border-rule bg-surface px-4 py-3">
              <p className="text-base font-semibold leading-relaxed">Safari で開いています。</p>
              <p className="text-sm leading-relaxed text-ink-muted">
                Safari とホーム画面のアプリでは、学習の記録が別々に保存されます。学習はホーム画面に追加したアプリで行ってください。
                追加するには、共有ボタン（四角から矢印が出ているアイコン）から「ホーム画面に追加」を選びます。
              </p>
            </div>
          )}
        </Section>

        <Section title="保存状態">
          <Row label="記録の保護">
            <span data-testid="persistence" data-state={storage?.persistence ?? 'loading'}>
              {storage === null ? '確認しています…' : PERSISTENCE_TEXT[storage.persistence]}
            </span>
          </Row>
          {storage?.persistence === 'denied' && (
            <button type="button" className={secondaryButtonClass} disabled={requesting} onClick={askPersistence}>
              もう一度、保護を求める
            </button>
          )}
          {storage !== null && storage.usageBytes !== null && (
            <Row label="使用容量の目安">
              <span data-testid="storage-usage" className="tabular-nums">
                {formatBytes(storage.usageBytes)}
                {storage.quotaBytes !== null && <span className="text-ink-muted"> ／ 上限 {formatBytes(storage.quotaBytes)}</span>}
              </span>
            </Row>
          )}
          <p className="text-sm leading-relaxed text-ink-muted">学習の記録はこの端末の中だけに保存されます。バックアップの機能は準備中です。</p>
        </Section>

        <Section title="データ">
          {summary === null ? (
            <p className="text-ink-muted">読み込み中…</p>
          ) : (
            <>
              <Row label="問題">
                <span data-testid="data-questions" className="tabular-nums">{summary.questionCount} 問</span>
              </Row>
              <Row label="回答の記録">
                <span data-testid="data-answers" className="tabular-nums">{summary.answerCount} 件</span>
              </Row>
              <Row label="学習した回数">
                <span data-testid="data-sessions" className="tabular-nums">{summary.sessionCount} 回</span>
              </Row>
            </>
          )}
        </Section>

        <Section title="バージョン">
          <Row label="アプリ">
            <span data-testid="app-version" className="tabular-nums">
              {buildInfo.appVersion}
              <span className="text-ink-muted">（{formatBuiltAt(buildInfo.builtAt)}）</span>
            </span>
          </Row>
          <Row label="問題データ">
            <span data-testid="dataset-version" className="tabular-nums">{summary?.datasetVersion ?? index.dataset.version}</span>
          </Row>
          <Row label="更新">
            <span data-testid="update-status" data-status={updateStatus}>
              {UPDATE_TEXT[updateStatus]}
            </span>
          </Row>
          {updateStatus === 'ready' ? (
            <button
              type="button"
              data-testid="settings-update-apply"
              className="flex min-h-14 w-full items-center justify-center rounded-xl bg-accent px-6 text-lg font-semibold text-white active:bg-accent-strong"
              onClick={() => updater.apply()}
            >
              更新する
            </button>
          ) : (
            updateStatus === 'current' && (
              <button type="button" data-testid="update-check" className={secondaryButtonClass} disabled={checking} onClick={checkUpdate}>
                {checking ? '確認しています…' : '新しいバージョンを確認'}
              </button>
            )
          )}
        </Section>
      </main>
      <TabBar current="settings" onSelect={onTab} />
    </div>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-rule pb-3 sm:flex-row sm:gap-6">
      <span className="shrink-0 text-sm text-ink-muted sm:w-32 sm:pt-0.5">{label}</span>
      <span className="text-base leading-relaxed">{children}</span>
    </div>
  );
}
