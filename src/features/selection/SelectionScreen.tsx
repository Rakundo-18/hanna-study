/**
 * 出題設定画面（screen-design.md「2. 出題設定」, C-604）。
 * モード・出題数・出題範囲を1画面で選び、対象問題数と内訳の目安を見てから始める。開始ボタンは下部に固定。
 */
import { useEffect, useRef, useState } from 'react';
import { BUCKET_LABELS, MODE_OPTIONS, UNCATEGORIZED_LABEL } from '../../components/labels';
import { CenteredMessage, primaryButtonClass } from '../../components/ui';
import { appConfig } from '../../config/app';
import { useAppContext } from '../../hooks/useAppContext';
import { describeError } from '../../services/errors';
import type { SelectionPlan } from '../../services/learning-service';
import { axisValueCounts } from '../../services/scope';
import type { Bucket, SelectionMode, SelectionSettings, SessionScope } from '../../types/learning';

export interface SelectionScreenProps {
  readonly onStarted: (sessionId: string) => void;
  readonly onBack: () => void;
}

/** 内訳を並べる順 */
const BREAKDOWN_ORDER: readonly Bucket[] = ['weak', 'due', 'new', 'mastered', 'upcoming'];

/** 選択中は太い枠と薄い下地の両方で示す（色の違いだけに頼らない） */
const choiceClass = (selected: boolean) =>
  `rounded-xl text-ink ${selected ? 'border-2 border-accent bg-accent-soft' : 'border border-rule bg-surface active:bg-paper'}`;

export function SelectionScreen({ onStarted, onBack }: SelectionScreenProps) {
  const { index, learning } = useAppContext();
  const [settings, setSettings] = useState<SelectionSettings | null>(null);
  const [plan, setPlan] = useState<SelectionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    learning.getLastSelection().then(
      (value) => {
        if (!cancelled) setSettings(value);
      },
      (reason: unknown) => {
        if (!cancelled) setError(describeError(reason));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [learning]);

  useEffect(() => {
    if (settings === null) return;
    const request = ++requestRef.current;
    learning.planSelection(settings).then(
      (value) => {
        if (request === requestRef.current) setPlan(value);
      },
      (reason: unknown) => {
        if (request === requestRef.current) setError(describeError(reason));
      },
    );
  }, [learning, settings]);

  if (settings === null) {
    return error === null ? (
      <CenteredMessage title="読み込み中…" />
    ) : (
      <CenteredMessage title="出題設定を読み込めませんでした">
        <p role="alert" className="text-incorrect">
          {error}
        </p>
      </CenteredMessage>
    );
  }

  const axes = index.dataset.categoryAxes ?? [];
  const { scope } = settings;
  const update = (patch: Partial<SelectionSettings>) => setSettings({ ...settings, ...patch });
  const setScope = (next: SessionScope) => update({ scope: next });
  const chooseAxis = (axis: string) => {
    if (scope.type === 'categories' && scope.axis === axis) return;
    setScope({ type: 'categories', axis, values: [] });
  };
  const toggleValue = (value: string) => {
    if (scope.type !== 'categories') return;
    const values = scope.values.includes(value) ? scope.values.filter((item) => item !== value) : [...scope.values, value];
    setScope({ ...scope, values });
  };
  const toggleUncategorized = () => {
    if (scope.type !== 'categories') return;
    const { includeUncategorized, ...rest } = scope;
    setScope(includeUncategorized === true ? rest : { ...rest, includeUncategorized: true });
  };

  const axisCounts = scope.type === 'categories' ? axisValueCounts(index, scope.axis) : null;
  const nothingChosen = scope.type === 'categories' && scope.values.length === 0 && scope.includeUncategorized !== true;
  const canStart = plan !== null && plan.actual > 0 && !starting;

  let target = '対象の問題を数えています…';
  if (nothingChosen) target = `${scope.type === 'categories' ? scope.axis : 'カテゴリー'}を1つ以上選んでください`;
  else if (plan !== null && plan.targetCount === 0) target = '対象の問題がありません';
  else if (plan !== null && plan.actual < settings.count) target = `対象が ${plan.actual} 問のため ${plan.actual} 問出題します`;
  else if (plan !== null) target = `対象 ${plan.targetCount} 問 → ${plan.actual} 問出題`;

  const breakdown =
    plan === null || plan.actual === 0
      ? ''
      : [
          ...BREAKDOWN_ORDER.filter((bucket) => plan.planned[bucket] > 0).map(
            (bucket) => `${BUCKET_LABELS[bucket]} ${plan.planned[bucket]}`,
          ),
          ...(plan.fallback > 0 ? [`そのほか ${plan.fallback}`] : []),
        ].join(' ・ ');

  const start = async () => {
    if (!canStart) return;
    setStarting(true);
    setError(null);
    try {
      const session = await learning.startSession(settings);
      onStarted(session.id);
    } catch (reason) {
      setError(describeError(reason));
      setStarting(false);
    }
  };

  return (
    <div data-testid="selection-screen" className="flex h-dvh flex-col">
      <header className="safe-px safe-pt flex items-center gap-4 border-b border-rule pb-3">
        <button type="button" data-testid="back-button" className="min-h-12 rounded-lg px-3 text-base text-ink-muted active:bg-surface" onClick={onBack}>
          ← ホーム
        </button>
        <h1 className="text-lg font-bold">出題設定</h1>
      </header>

      <main className="safe-px flex-1 overflow-y-auto py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-8">
          <section className="flex flex-col gap-3" aria-labelledby="mode-heading">
            <h2 id="mode-heading" className="text-sm font-semibold text-ink-muted">
              出題モード
            </h2>
            <div role="radiogroup" aria-labelledby="mode-heading" className="flex flex-col gap-3">
              {MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.mode === option.value}
                  data-testid={`mode-${option.value}`}
                  className={`flex min-h-16 flex-col items-start justify-center gap-1 px-5 py-3 text-left ${choiceClass(settings.mode === option.value)}`}
                  onClick={() => update({ mode: option.value as SelectionMode })}
                >
                  <span className="text-lg font-bold">{option.name}</span>
                  <span className="text-sm text-ink-muted">{option.description}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="count-heading">
            <h2 id="count-heading" className="text-sm font-semibold text-ink-muted">
              出題数
            </h2>
            <div role="radiogroup" aria-labelledby="count-heading" className="grid grid-cols-5 gap-2">
              {appConfig.questionCountOptions.map((count) => (
                <button
                  key={count}
                  type="button"
                  role="radio"
                  aria-checked={settings.count === count}
                  data-testid={`count-${count}`}
                  className={`min-h-14 text-lg font-semibold tabular-nums ${choiceClass(settings.count === count)}`}
                  onClick={() => update({ count })}
                >
                  {count}
                </button>
              ))}
            </div>
          </section>

          {axes.length > 0 && (
            <section className="flex flex-col gap-3" aria-labelledby="scope-heading">
              <h2 id="scope-heading" className="text-sm font-semibold text-ink-muted">
                出題範囲
              </h2>
              <div role="radiogroup" aria-labelledby="scope-heading" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  role="radio"
                  aria-checked={scope.type === 'all'}
                  data-testid="scope-all"
                  className={`min-h-12 px-4 text-base ${choiceClass(scope.type === 'all')}`}
                  onClick={() => setScope({ type: 'all' })}
                >
                  すべての問題
                </button>
                {axes.map((axis) => (
                  <button
                    key={axis}
                    type="button"
                    role="radio"
                    aria-checked={scope.type === 'categories' && scope.axis === axis}
                    data-testid={`scope-axis-${axis}`}
                    className={`min-h-12 px-4 text-base ${choiceClass(scope.type === 'categories' && scope.axis === axis)}`}
                    onClick={() => chooseAxis(axis)}
                  >
                    {axis}で選ぶ
                  </button>
                ))}
              </div>
              {scope.type === 'categories' && axisCounts !== null && (
                <div role="group" aria-label={`${scope.axis}（複数選べます）`} className="flex flex-wrap gap-2">
                  {axisCounts.values.map(({ value, count }) => {
                    const selected = scope.values.includes(value);
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={selected}
                        data-testid="scope-value"
                        data-value={value}
                        className={`min-h-12 px-4 text-base ${choiceClass(selected)}`}
                        onClick={() => toggleValue(value)}
                      >
                        {value} <span className="text-sm text-ink-muted tabular-nums">{count}</span>
                      </button>
                    );
                  })}
                  {axisCounts.uncategorized > 0 && (
                    <button
                      type="button"
                      aria-pressed={scope.includeUncategorized === true}
                      data-testid="scope-uncategorized"
                      className={`min-h-12 px-4 text-base ${choiceClass(scope.includeUncategorized === true)}`}
                      onClick={toggleUncategorized}
                    >
                      {UNCATEGORIZED_LABEL} <span className="text-sm text-ink-muted tabular-nums">{axisCounts.uncategorized}</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      <footer className="safe-px safe-pb border-t border-rule pt-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p data-testid="selection-target" className="text-lg font-semibold tabular-nums">
              {target}
            </p>
            {breakdown !== '' && (
              <p data-testid="selection-breakdown" className="text-sm text-ink-muted tabular-nums">
                内訳の目安: {breakdown}
              </p>
            )}
          </div>
          {error !== null && (
            <p role="alert" className="text-base text-incorrect">
              {error}
            </p>
          )}
          <button
            type="button"
            data-testid="selection-start"
            className={`${primaryButtonClass} disabled:opacity-40`}
            disabled={!canStart}
            onClick={start}
          >
            学習を始める
          </button>
        </div>
      </footer>
    </div>
  );
}
