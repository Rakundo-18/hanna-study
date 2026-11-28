import type { ReactNode } from 'react';

/** 学習外の画面で使う、開発用サンプルの表示（C-107: サンプルを本番データと取り違えないため） */
export function SampleDataNotice() {
  return (
    <p
      data-testid="sample-notice"
      className="rounded-lg border border-rule bg-surface px-4 py-3 text-sm leading-relaxed text-ink-muted"
    >
      開発用サンプルの問題で動いています。本番の問題データはまだ登録されていません。
    </p>
  );
}

/** 画面中央のメッセージ（読み込み中・エラー） */
export function CenteredMessage({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <main className="safe-px safe-pt safe-pb mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4">
      <h1 className="text-xl font-bold">{title}</h1>
      {children}
    </main>
  );
}

export const primaryButtonClass =
  'flex min-h-16 w-full items-center justify-center rounded-xl bg-accent px-6 text-xl font-semibold text-white active:bg-accent-strong';

export const secondaryButtonClass =
  'flex min-h-14 w-full items-center justify-center rounded-xl border border-rule bg-surface px-6 text-lg text-ink active:bg-paper';
