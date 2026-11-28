/**
 * 学習画面の状態遷移（docs/design/interaction-design.md）。
 *
 *   question ─答えを見る→ revealed ─正解/不正解→ judged ─自信度→ saving ─保存完了→ question（次の問題）
 *                            ▲                        │
 *                            └──── 正誤の選び直し ────┘
 *
 * 決められた順序以外の操作は無視する（自信度を選ぶ前に次へ進む手段はない: C-206）。
 * 保存に失敗したら judged に戻し、エラーを表示する（次へは進まない）。
 */
import type { Confidence } from '../../types/learning';

export type FlowPhase = 'question' | 'revealed' | 'judged' | 'saving';

export interface FlowState {
  readonly phase: FlowPhase;
  /** セッション内の出題位置（0 始まり） */
  readonly position: number;
  readonly shownAt: string;
  readonly revealedAt: string | null;
  readonly isCorrect: boolean | null;
  /** 保存中の自信度 */
  readonly confidence: Confidence | null;
  readonly error: string | null;
}

export type FlowAction =
  | { readonly type: 'reveal'; readonly at: string }
  | { readonly type: 'judge'; readonly isCorrect: boolean }
  | { readonly type: 'rejudge' }
  | { readonly type: 'chooseConfidence'; readonly confidence: Confidence }
  | { readonly type: 'saveSucceeded'; readonly nextPosition: number; readonly at: string }
  | { readonly type: 'saveFailed'; readonly message: string };

export function initialFlowState(position: number, at: string): FlowState {
  return { phase: 'question', position, shownAt: at, revealedAt: null, isCorrect: null, confidence: null, error: null };
}

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case 'reveal':
      return state.phase === 'question' ? { ...state, phase: 'revealed', revealedAt: action.at } : state;
    case 'judge':
      return state.phase === 'revealed' ? { ...state, phase: 'judged', isCorrect: action.isCorrect, error: null } : state;
    case 'rejudge':
      return state.phase === 'judged' ? { ...state, phase: 'revealed', isCorrect: null, error: null } : state;
    case 'chooseConfidence':
      return state.phase === 'judged' ? { ...state, phase: 'saving', confidence: action.confidence, error: null } : state;
    case 'saveSucceeded':
      return state.phase === 'saving' ? initialFlowState(action.nextPosition, action.at) : state;
    case 'saveFailed':
      return state.phase === 'saving' ? { ...state, phase: 'judged', confidence: null, error: action.message } : state;
  }
}
