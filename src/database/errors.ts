/** 同じ出題位置の回答がすでに保存されている（二重記録の防止: C-209） */
export class DuplicateAnswerError extends Error {
  override readonly name = 'DuplicateAnswerError';
  readonly attemptKey: string;
  constructor(attemptKey: string) {
    super(`この問題の回答はすでに保存されています（${attemptKey}）`);
    this.attemptKey = attemptKey;
  }
}

export class SessionNotFoundError extends Error {
  override readonly name = 'SessionNotFoundError';
  readonly sessionId: string;
  constructor(sessionId: string) {
    super(`学習セッションが見つかりません（${sessionId}）`);
    this.sessionId = sessionId;
  }
}

export function isConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'ConstraintError';
}
