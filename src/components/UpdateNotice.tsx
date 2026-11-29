/**
 * 新しい版の案内（deployment.md）。ホーム画面と起動エラーの画面にだけ出す。学習中は出さない（C-904）。
 * 押したときだけ更新する。中断中の学習は保存済みなので、更新後に「続きから」で再開できる。
 */
import { useAppUpdate } from '../hooks/useAppUpdate';

export function UpdateNotice() {
  const { status, updater } = useAppUpdate();
  if (status !== 'ready' && status !== 'applying') return null;
  return (
    <div
      data-testid="update-notice"
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent bg-accent-soft px-4 py-3"
    >
      <p className="text-base leading-relaxed">
        新しいバージョンがあります。<span className="text-sm text-ink-muted">学習の記録はそのまま残ります。</span>
      </p>
      <button
        type="button"
        data-testid="update-apply"
        className="min-h-12 rounded-lg bg-accent px-5 text-base font-semibold text-white active:bg-accent-strong disabled:opacity-60"
        disabled={status === 'applying'}
        onClick={() => updater.apply()}
      >
        {status === 'applying' ? '更新中…' : '更新する'}
      </button>
    </div>
  );
}
