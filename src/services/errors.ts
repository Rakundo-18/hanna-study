import type { ValidationIssue } from '../questions/validate';
import type { SessionStatus } from '../types/learning';

export { DuplicateAnswerError, SessionNotFoundError } from '../database/errors';

export class DatasetInvalidError extends Error {
  override readonly name = 'DatasetInvalidError';
  readonly issues: readonly ValidationIssue[];
  constructor(issues: readonly ValidationIssue[]) {
    super(`問題データに ${issues.length} 件のエラーがあります`);
    this.issues = issues;
  }
}

export class SessionNotActiveError extends Error {
  override readonly name = 'SessionNotActiveError';
  readonly status: SessionStatus;
  constructor(sessionId: string, status: SessionStatus) {
    super(`学習セッションはすでに終了しています（${sessionId}: ${status}）`);
    this.status = status;
  }
}

/** 保存しようとした回答が、セッションの出題順と一致しない */
export class AnswerOutOfOrderError extends Error {
  override readonly name = 'AnswerOutOfOrderError';
}

export class NoQuestionsError extends Error {
  override readonly name = 'NoQuestionsError';
  constructor() {
    super('出題できる問題がありません');
  }
}

/** 画面に出すためのエラーの説明。エラーを隠さず、原因が分かる情報を残す */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'QuotaExceededError') {
      return `端末の保存容量が不足しています（${error.message}）`;
    }
    return error.message === '' ? error.name : `${error.message}（${error.name}）`;
  }
  return String(error);
}
