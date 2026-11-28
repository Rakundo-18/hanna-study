/**
 * 学習画面（問題表示 → 答え表示 → 正誤・自信度評価）。同じ画面の状態変化として実装する（screen-design.md 3〜5）。
 * 学習中はタブやメニューを出さず、左上の「中断」だけを置く（C-904）。
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import { CONFIDENCE_OPTIONS } from '../../components/labels';
import { CenteredMessage, primaryButtonClass } from '../../components/ui';
import { appConfig } from '../../config/app';
import { useAppContext } from '../../hooks/useAppContext';
import { useInputGuard } from '../../hooks/useInputGuard';
import { DuplicateAnswerError, describeError } from '../../services/errors';
import type { SessionResult } from '../../services/learning-service';
import type { Confidence, Session } from '../../types/learning';
import { flowReducer, initialFlowState } from './flow';

export interface LearningScreenProps {
  readonly sessionId: string;
  readonly onExit: () => void;
}

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly session: Session };

export function LearningScreen({ sessionId, onExit }: LearningScreenProps) {
  const { learning } = useAppContext();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    learning.getSession(sessionId).then(
      (session) => {
        if (!cancelled) setLoad(session === undefined ? { status: 'missing' } : { status: 'ready', session });
      },
      (reason: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: describeError(reason) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [learning, sessionId]);

  switch (load.status) {
    case 'loading':
      return <CenteredMessage title="読み込み中…" />;
    case 'missing':
      return (
        <CenteredMessage title="学習セッションが見つかりません">
          <HomeButton onExit={onExit} />
        </CenteredMessage>
      );
    case 'error':
      return (
        <CenteredMessage title="学習セッションを読み込めませんでした">
          <p role="alert" className="text-incorrect">
            {load.message}
          </p>
          <HomeButton onExit={onExit} />
        </CenteredMessage>
      );
    case 'ready':
      return load.session.status === 'active' ? (
        <ActiveSession
          key={load.session.id}
          initialSession={load.session}
          onEnded={(session) => setLoad({ status: 'ready', session })}
          onExit={onExit}
        />
      ) : (
        <SessionEnded session={load.session} onExit={onExit} />
      );
  }
}

function HomeButton({ onExit }: { readonly onExit: () => void }) {
  return (
    <button type="button" data-testid="home-button" className={primaryButtonClass} onClick={onExit}>
      ホームへ
    </button>
  );
}

/** 長い問題文は文字を小さくする（22px より下げず、あふれる分はスクロール: ui-ux-guidelines.md） */
const LONG_QUESTION_CHARS = 100;
const LONG_ANSWER_CHARS = 30;

interface ActiveSessionProps {
  readonly initialSession: Session;
  readonly onEnded: (session: Session) => void;
  readonly onExit: () => void;
}

function ActiveSession({ initialSession, onEnded, onExit }: ActiveSessionProps) {
  const { index, learning } = useAppContext();
  const [session, setSession] = useState(initialSession);
  const [flow, dispatch] = useReducer(flowReducer, initialSession.answeredCount, (position: number) =>
    initialFlowState(position, new Date().toISOString()),
  );
  const ready = useInputGuard(`${flow.position}:${flow.phase}`, appConfig.inputGuardMs);
  const savingRef = useRef(false);
  const scrollRef = useRef<HTMLElement>(null);
  const answerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [flow.position]);

  useEffect(() => {
    if (flow.phase === 'revealed') answerRef.current?.scrollIntoView({ block: 'nearest' });
  }, [flow.phase]);

  const item = session.items[flow.position];
  const question = item === undefined ? undefined : index.byId.get(item.questionId);
  if (item === undefined || question === undefined) {
    return (
      <CenteredMessage title="問題を表示できません">
        <p role="alert" className="text-incorrect">
          出題順の {flow.position + 1} 問目（{item?.questionId ?? '不明'}）が問題データにありません。
        </p>
        <HomeButton onExit={onExit} />
      </CenteredMessage>
    );
  }

  const locked = !ready || flow.phase === 'saving';

  const applySaved = (updated: Session) => {
    setSession(updated);
    if (updated.status !== 'active') {
      onEnded(updated);
      return;
    }
    dispatch({ type: 'saveSucceeded', nextPosition: updated.answeredCount, at: new Date().toISOString() });
  };

  const chooseConfidence = async (confidence: Confidence) => {
    const { phase, position, isCorrect, shownAt, revealedAt } = flow;
    if (locked || phase !== 'judged' || isCorrect === null || revealedAt === null || savingRef.current) return;
    savingRef.current = true;
    dispatch({ type: 'chooseConfidence', confidence });
    try {
      applySaved(
        await learning.recordAnswer({
          sessionId: session.id,
          position,
          questionId: item.questionId,
          isCorrect,
          confidence,
          shownAt,
          revealedAt,
        }),
      );
    } catch (reason) {
      if (reason instanceof DuplicateAnswerError) {
        // すでに保存済み（二重送信）。保存されている進捗に合わせて続ける
        const latest = await learning.getSession(session.id).catch(() => undefined);
        if (latest !== undefined && latest.answeredCount > position) {
          applySaved(latest);
          return;
        }
      }
      dispatch({ type: 'saveFailed', message: describeError(reason) });
    } finally {
      savingRef.current = false;
    }
  };

  const total = session.actualCount;
  const answered = session.answeredCount;
  const showAnswer = flow.phase !== 'question';
  // カテゴリーは categoryAxes の順に小さく並べる
  const categoryLabels = (index.dataset.categoryAxes ?? []).flatMap((axis) => {
    const value = question.categories?.[axis];
    return value === undefined ? [] : [value];
  });
  // 問題文が前提にしている問題（ADR-0006）。参照先の問題文と答えを添え、この問題だけで答えられるようにする
  const references = (question.references ?? []).flatMap((ref) => {
    const target = index.byId.get(ref.id);
    return target === undefined ? [] : [{ ref, target }];
  });
  const questionSize =
    question.question.length > LONG_QUESTION_CHARS ? 'text-[1.375rem]' : 'text-[1.375rem] sm:text-[1.625rem]';
  const answerSize = question.answer.length > LONG_ANSWER_CHARS ? questionSize : 'text-[1.5rem] sm:text-[1.875rem]';

  return (
    <div
      data-testid="learning-screen"
      data-phase={flow.phase}
      data-question-id={question.id}
      data-position={flow.position}
      className="flex h-dvh flex-col"
    >
      <header className="safe-px safe-pt flex items-center gap-4 border-b border-rule pb-3">
        <button
          type="button"
          data-testid="interrupt-button"
          className="min-h-12 rounded-lg px-3 text-base text-ink-muted active:bg-surface"
          disabled={flow.phase === 'saving'}
          onClick={onExit}
        >
          中断
        </button>
        <div
          role="progressbar"
          aria-label="回答済みの割合"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-rule"
        >
          <div className="h-full bg-accent" style={{ width: `${(answered / total) * 100}%` }} />
        </div>
        <p className="text-right leading-tight tabular-nums">
          <span data-testid="progress" className="block text-lg font-semibold">
            {flow.position + 1} / {total}
          </span>
          <span data-testid="answered-count" className="block text-xs text-ink-muted">
            回答済み {answered}
          </span>
        </p>
      </header>

      <main ref={scrollRef} className="safe-px flex-1 overflow-y-auto py-6">
        <article className="mx-auto flex max-w-3xl flex-col gap-2 rounded-2xl border border-rule bg-surface px-6 py-8 sm:px-10 sm:py-10">
          {categoryLabels.length > 0 && (
            <p data-testid="question-category" className="text-sm text-ink-muted">
              {categoryLabels.join(' ・ ')}
            </p>
          )}
          {references.length > 0 && (
            <aside
              data-testid="question-references"
              aria-label="この問題が前提にしている問題"
              className="mb-2 flex flex-col gap-3 rounded-xl border border-rule bg-paper px-4 py-3"
            >
              {references.map(({ ref, target }) => (
                <div key={ref.id} data-testid="question-reference" className="flex flex-col gap-1">
                  <p className="text-sm font-semibold text-ink-muted">参照 {ref.label}</p>
                  <p className="study-text text-base leading-relaxed">{target.question}</p>
                  <p className="study-text text-base font-bold leading-relaxed">→ {target.answer}</p>
                </div>
              ))}
            </aside>
          )}
          <p data-testid="question-text" className={`study-text max-w-[38em] leading-[1.7] ${questionSize}`}>
            {question.question}
          </p>

          {showAnswer && (
            <section ref={answerRef} data-testid="answer-section" className="mt-6 border-t border-rule pt-6">
              <h2 className="text-sm font-semibold text-ink-muted">答え</h2>
              <p data-testid="answer-text" className={`study-text mt-1 font-bold leading-[1.6] ${answerSize}`}>
                {question.answer}
              </p>
              {question.explanation !== undefined && (
                <div data-testid="explanation" className="mt-6">
                  <h3 className="text-sm font-semibold text-ink-muted">解説</h3>
                  <p className="study-text mt-1 max-w-[38em] text-lg leading-[1.8]">{question.explanation}</p>
                </div>
              )}
            </section>
          )}
        </article>
      </main>

      <footer className="safe-px safe-pb border-t border-rule pt-4">
        <div className="mx-auto max-w-3xl">
          {flow.phase === 'question' && (
            <button
              type="button"
              data-testid="reveal-button"
              className={primaryButtonClass}
              disabled={locked}
              onClick={() => dispatch({ type: 'reveal', at: new Date().toISOString() })}
            >
              答えを見る
            </button>
          )}

          {flow.phase === 'revealed' && (
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                data-testid="judge-correct"
                className="min-h-16 rounded-xl border-2 border-correct bg-surface text-xl font-bold text-correct active:bg-paper"
                disabled={locked}
                onClick={() => dispatch({ type: 'judge', isCorrect: true })}
              >
                ○ 正解
              </button>
              <button
                type="button"
                data-testid="judge-incorrect"
                className="min-h-16 rounded-xl border-2 border-incorrect bg-surface text-xl font-bold text-incorrect active:bg-paper"
                disabled={locked}
                onClick={() => dispatch({ type: 'judge', isCorrect: false })}
              >
                × 不正解
              </button>
            </div>
          )}

          {(flow.phase === 'judged' || flow.phase === 'saving') && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4">
                <p
                  data-testid="judged-result"
                  className={`text-lg font-bold ${flow.isCorrect === true ? 'text-correct' : 'text-incorrect'}`}
                >
                  {flow.isCorrect === true ? '○ 正解' : '× 不正解'}
                </p>
                <button
                  type="button"
                  data-testid="rejudge-button"
                  className="min-h-12 rounded-lg border border-rule bg-surface px-4 text-base text-ink-muted active:bg-paper"
                  disabled={locked}
                  onClick={() => dispatch({ type: 'rejudge' })}
                >
                  正誤を選び直す
                </button>
              </div>
              <p className="text-base text-ink-muted">自信度を選ぶと記録して次へ進みます</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {CONFIDENCE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={`confidence-${option.value}`}
                    className={`min-h-16 rounded-xl px-2 text-lg font-semibold ${option.className}`}
                    disabled={locked}
                    onClick={() => void chooseConfidence(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {flow.error !== null && (
                <p role="alert" data-testid="save-error" className="text-base leading-relaxed text-incorrect">
                  保存できませんでした。もう一度自信度を選んでください。
                  <br />
                  {flow.error}
                </p>
              )}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}

function SessionEnded({ session, onExit }: { readonly session: Session; readonly onExit: () => void }) {
  const { learning } = useAppContext();
  const [result, setResult] = useState<SessionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    learning.getSessionResult(session.id).then(
      (value) => {
        if (!cancelled) setResult(value ?? null);
      },
      (reason: unknown) => {
        if (!cancelled) setError(describeError(reason));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [learning, session.id]);

  const completed = session.status === 'completed';
  return (
    <CenteredMessage title={completed ? 'おつかれさまでした' : 'この学習は終了しています'}>
      <div data-testid="session-ended" data-status={session.status} className="flex flex-col gap-2">
        {result !== null && (
          <p data-testid="session-result" className="text-lg tabular-nums">
            {result.answeredCount} 問に回答しました（正解 {result.correctCount} 問）
          </p>
        )}
        {!completed && (
          <p className="text-base text-ink-muted">
            全 {session.actualCount} 問のうち {session.answeredCount} 問の時点で終了しました。回答済みの記録は保存されています。
          </p>
        )}
        {error !== null && (
          <p role="alert" className="text-incorrect">
            {error}
          </p>
        )}
      </div>
      <HomeButton onExit={onExit} />
    </CenteredMessage>
  );
}
