/**
 * 問題履歴（screen-design.md「9」, C-702）。一覧（絞り込み・検索）と、1問の回答履歴。
 */
import { useEffect, useMemo, useState } from 'react';
import { CONFIDENCE_OPTIONS, UNCATEGORIZED_LABEL } from '../../components/labels';
import { CenteredMessage, secondaryButtonClass } from '../../components/ui';
import { statsConfig } from '../../config/stats';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { QuestionHistory, StatsSnapshot } from '../../services/stats-service';
import { filterSummaries, type HistoryFilter } from '../../services/statistics';
import type { MasteryState } from '../../types/learning';

export interface QuestionHistoryScreenProps {
  /** 指定があれば1問の履歴を出す */
  readonly questionId?: string;
  readonly onOpenQuestion: (questionId: string) => void;
  readonly onBack: () => void;
}

export const MASTERY_LABELS: Readonly<Record<MasteryState, string>> = { new: '未学習', learning: '学習中', mastered: '習得済み' };
const confidenceLabel = (value: string) => CONFIDENCE_OPTIONS.find((option) => option.value === value)?.label ?? value;
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const formatDate = (iso: string) => new Date(iso).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' });

function Header({ title, backLabel, onBack }: { readonly title: string; readonly backLabel: string; readonly onBack: () => void }) {
  return (
    <header className="safe-px safe-pt flex items-center gap-4 border-b border-rule pb-3">
      <button type="button" data-testid="back-button" className="min-h-12 rounded-lg px-3 text-base text-ink-muted active:bg-surface" onClick={onBack}>
        ← {backLabel}
      </button>
      <h1 className="text-lg font-bold">{title}</h1>
    </header>
  );
}

export function QuestionHistoryScreen({ questionId, onOpenQuestion, onBack }: QuestionHistoryScreenProps) {
  return questionId === undefined ? (
    <QuestionList onOpenQuestion={onOpenQuestion} onBack={onBack} />
  ) : (
    <QuestionDetail questionId={questionId} onBack={onBack} />
  );
}

/** 絞り込みの「カテゴリー」の選択肢の値: "" = すべて、"<軸>\u0000<値>"、値なし（未分類）は "<軸>\u0000" */
const SEP = '\u0000';

function QuestionList({ onOpenQuestion, onBack }: Omit<QuestionHistoryScreenProps, 'questionId'>) {
  const { index, stats } = useAppContext();
  const [snapshot, setSnapshot] = useState<StatsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mastery, setMastery] = useState<HistoryFilter['mastery']>('all');
  const [weakOnly, setWeakOnly] = useState(false);
  const [category, setCategory] = useState('');
  const [text, setText] = useState('');
  const [limit, setLimit] = useState<number>(statsConfig.historyPageSize);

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

  const summaries = useMemo(() => (snapshot === null ? [] : stats.summaries(snapshot)), [snapshot, stats]);
  const categoryOptions = (index.dataset.categoryAxes ?? []).flatMap((axis) => [
    ...(index.categoryValues.get(axis) ?? []).map((value) => ({ key: `${axis}${SEP}${value}`, label: `${axis}: ${value}` })),
    ...(summaries.some((item) => item.question.categories?.[axis] === undefined) ? [{ key: `${axis}${SEP}`, label: `${axis}: ${UNCATEGORIZED_LABEL}` }] : []),
  ]);
  const [axis, value] = category === '' ? [undefined, undefined] : category.split(SEP);
  const filtered = filterSummaries(summaries, {
    mastery,
    weakOnly,
    text,
    ...(axis !== undefined ? { category: { axis, value: value === '' || value === undefined ? null : value } } : {}),
  });

  if (snapshot === null) {
    return error === null ? <CenteredMessage title="読み込み中…" /> : (
      <CenteredMessage title="履歴を読み込めませんでした">
        <p role="alert" className="text-incorrect">{error}</p>
      </CenteredMessage>
    );
  }

  const fieldClass = 'min-h-12 rounded-lg border border-rule bg-surface px-3 text-base';
  return (
    <div className="min-h-dvh">
      <Header title="問題ごとの履歴" backLabel="統計" onBack={onBack} />
      <main data-testid="question-history-screen" className="safe-px mx-auto flex max-w-3xl flex-col gap-4 py-6">
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            data-testid="history-search"
            aria-label="問題文・答えで検索"
            placeholder="問題文・答えで検索"
            className={`${fieldClass} min-w-0 flex-1 basis-60`}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <select data-testid="history-mastery" aria-label="習得状態" className={fieldClass} value={mastery} onChange={(event) => setMastery(event.target.value as HistoryFilter['mastery'])}>
            <option value="all">すべての状態</option>
            {(Object.keys(MASTERY_LABELS) as MasteryState[]).map((state) => (
              <option key={state} value={state}>{MASTERY_LABELS[state]}</option>
            ))}
          </select>
          {categoryOptions.length > 0 && (
            <select data-testid="history-category" aria-label="カテゴリー" className={`${fieldClass} max-w-full`} value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">すべてのカテゴリー</option>
              {categoryOptions.map((option) => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            data-testid="history-weak-only"
            aria-pressed={weakOnly}
            className={`min-h-12 rounded-lg px-4 text-base ${weakOnly ? 'border-2 border-accent bg-accent-soft' : 'border border-rule bg-surface'}`}
            onClick={() => setWeakOnly(!weakOnly)}
          >
            苦手のみ
          </button>
        </div>
        <p data-testid="history-count" className="text-sm text-ink-muted tabular-nums">{filtered.length} 問</p>

        <ul className="flex flex-col divide-y divide-rule border-y border-rule">
          {filtered.slice(0, limit).map((item) => (
            <li key={item.question.id}>
              <button
                type="button"
                data-testid="history-row"
                data-question-id={item.question.id}
                className="flex w-full flex-col gap-1 py-3 text-left active:bg-surface"
                onClick={() => onOpenQuestion(item.question.id)}
              >
                <span className="line-clamp-2 text-base">{item.question.question}</span>
                <span className="text-sm text-ink-muted tabular-nums">
                  {MASTERY_LABELS[item.mastery]}
                  {item.isWeak && ' ・ 苦手'}
                  {item.attempts > 0 && ` ・ 回答 ${item.attempts} 回（正解 ${item.correctCount}）`}
                  {item.lastAnsweredAt !== undefined && ` ・ 最終 ${formatDate(item.lastAnsweredAt)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {filtered.length > limit && (
          <button type="button" className={secondaryButtonClass} onClick={() => setLimit(limit + statsConfig.historyPageSize)}>
            さらに表示（残り {filtered.length - limit} 問）
          </button>
        )}
      </main>
    </div>
  );
}

function QuestionDetail({ questionId, onBack }: { readonly questionId: string; readonly onBack: () => void }) {
  const { index, stats } = useAppContext();
  const [history, setHistory] = useState<QuestionHistory | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    stats.questionHistory(questionId).then(
      (value) => !cancelled && setHistory(value ?? null),
      (reason: unknown) => !cancelled && setError(describeError(reason)),
    );
    return () => {
      cancelled = true;
    };
  }, [stats, questionId]);

  if (history === undefined) {
    return error === null ? <CenteredMessage title="読み込み中…" /> : (
      <CenteredMessage title="履歴を読み込めませんでした">
        <p role="alert" className="text-incorrect">{error}</p>
      </CenteredMessage>
    );
  }
  if (history === null) {
    return (
      <div className="min-h-dvh">
        <Header title="問題の履歴" backLabel="一覧" onBack={onBack} />
        <p className="safe-px py-8 text-ink-muted">この問題は問題データにありません。</p>
      </div>
    );
  }

  const { question, state, answers } = history;
  const labels = (index.dataset.categoryAxes ?? []).flatMap((axis) => (question.categories?.[axis] === undefined ? [] : [question.categories[axis]]));
  return (
    <div className="min-h-dvh">
      <Header title="問題の履歴" backLabel="一覧" onBack={onBack} />
      <main data-testid="question-detail" className="safe-px mx-auto flex max-w-3xl flex-col gap-6 py-6">
        <article className="flex flex-col gap-3 rounded-2xl border border-rule bg-surface px-6 py-6">
          {labels.length > 0 && <p className="text-sm text-ink-muted">{labels.join(' ・ ')}</p>}
          {(question.references ?? []).map((ref) => {
            const target = index.byId.get(ref.id);
            return target === undefined ? null : (
              <p key={ref.id} className="study-text rounded-lg bg-paper px-3 py-2 text-sm leading-relaxed">
                参照 {ref.label} {target.question} → <span className="font-bold">{target.answer}</span>
              </p>
            );
          })}
          <p className="study-text text-xl leading-relaxed">{question.question}</p>
          <p className="study-text border-t border-rule pt-3 text-xl font-bold">{question.answer}</p>
          {question.explanation !== undefined && <p className="study-text text-base leading-relaxed">{question.explanation}</p>}
        </article>

        <dl data-testid="question-state" className="grid grid-cols-2 gap-x-6 gap-y-3 text-base tabular-nums sm:grid-cols-4">
          <div><dt className="text-sm text-ink-muted">習得状態</dt><dd className="font-semibold">{MASTERY_LABELS[state?.mastery ?? 'new']}</dd></div>
          <div><dt className="text-sm text-ink-muted">回答</dt><dd className="font-semibold">{state === undefined ? '—' : `${state.attempts} 回（正解 ${state.correctCount}）`}</dd></div>
          <div><dt className="text-sm text-ink-muted">次の復習</dt><dd data-testid="question-due" className="font-semibold">{state === undefined ? '—' : formatDate(state.dueAt)}</dd></div>
          <div><dt className="text-sm text-ink-muted">間違えた回数</dt><dd className="font-semibold">{state?.lapses ?? 0} 回</dd></div>
        </dl>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">回答の履歴</h2>
          {answers.length === 0 ? (
            <p className="text-ink-muted">まだ回答していません。</p>
          ) : (
            <ol data-testid="answer-history" className="flex flex-col divide-y divide-rule border-y border-rule">
              {answers.map((answer) => (
                <li key={answer.id} data-testid="answer-history-row" className="flex flex-wrap items-baseline justify-between gap-2 py-3 tabular-nums">
                  <span className="text-sm text-ink-muted">{formatDateTime(answer.answeredAt)}</span>
                  <span className={`font-bold ${answer.isCorrect ? 'text-correct' : 'text-incorrect'}`}>{answer.isCorrect ? '○ 正解' : '× 不正解'}</span>
                  <span>{confidenceLabel(answer.confidence)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
}
