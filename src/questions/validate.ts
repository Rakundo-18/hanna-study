/**
 * 問題データの検証（C-105, docs/data/import-rules.md「検証項目」）。
 *
 * アプリ（実行時）と scripts/（Node）の両方から使う。
 * Node から直接読み込めるよう、このファイルは実行時の import を持たない（型の import のみ）。
 *
 * 検証はデータを一切書き換えない。返す dataset は、既知のフィールドだけを元の値のまま写したもの。
 */
import type { Question, QuestionDataset, QuestionReference } from '../types/question';

export type IssueLevel = 'error' | 'warning';

export type IssueCode =
  | 'dataset-not-object'
  | 'dataset-field-invalid'
  | 'questions-not-array'
  | 'no-questions'
  | 'question-not-object'
  | 'required-missing'
  | 'type-invalid'
  | 'empty-string'
  | 'duplicate-id'
  | 'id-removed'
  | 'category-axis-unknown'
  | 'reference-invalid'
  | 'reference-missing'
  | 'unknown-field'
  | 'duplicate-content'
  | 'category-variant'
  | 'category-incomplete'
  | 'reference-label-not-in-text'
  | 'surrounding-whitespace';

export interface ValidationIssue {
  readonly level: IssueLevel;
  readonly code: IssueCode;
  readonly message: string;
  /** 問題配列内の位置（0 始まり） */
  readonly index?: number;
  readonly questionId?: string;
}

export interface DatasetSummary {
  readonly questionCount: number;
  /** 軸 → [値, 件数][]（軸は categoryAxes の順、値はデータに現れた順） */
  readonly categoryCounts: ReadonlyArray<readonly [axis: string, values: ReadonlyArray<readonly [value: string, count: number]>]>;
  /** カテゴリーを1つも持たない問題の数 */
  readonly uncategorizedCount: number;
  readonly explanationCount: number;
  readonly taggedCount: number;
  /** 別の問題を参照している問題の数 */
  readonly referencingCount: number;
}

export type ValidationResult =
  | {
      readonly ok: true;
      readonly dataset: QuestionDataset;
      readonly warnings: readonly ValidationIssue[];
      readonly summary: DatasetSummary;
    }
  | {
      readonly ok: false;
      readonly errors: readonly ValidationIssue[];
      readonly warnings: readonly ValidationIssue[];
    };

export interface ValidateOptions {
  /**
   * 以前の版までに発行済みの問題 ID（data/questions/id-map.json など）。
   * ここにある ID がデータから消えていたらエラーにする（DATA-07）。
   */
  readonly registeredIds?: Iterable<string>;
  /** ユーザーの確認を経て、意図的に削除した ID。消えていてもエラーにしない */
  readonly retiredIds?: Iterable<string>;
}

const DATASET_FIELDS = ['datasetId', 'version', 'source', 'isSample', 'categoryAxes', 'questions'] as const;
const QUESTION_FIELDS = ['id', 'question', 'answer', 'explanation', 'categories', 'tags', 'references', 'attributes'] as const;
const REQUIRED_TEXT_FIELDS = ['id', 'question', 'answer'] as const;

/** 前後に空白（全角空白・改行を含む）があるか */
const SURROUNDING_WHITESPACE = /^\s|\s$/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBlank(value: string): boolean {
  return value.trim().length === 0;
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && !isBlank(value);
}

/** 表記揺れの検出用キー（比較にだけ使い、データは変えない） */
function variantKey(value: string): string {
  return value.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
}

/** 空でない文字列値だけを持つ、空でないオブジェクトか */
function isStringMap(value: unknown): value is Record<string, string> {
  return (
    isRecord(value) &&
    Object.keys(value).length > 0 &&
    Object.entries(value).every(([key, item]) => !isBlank(key) && isNonBlankString(item))
  );
}

export function validateDataset(raw: unknown, options: ValidateOptions = {}): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const error = (issue: Omit<ValidationIssue, 'level'>) => errors.push({ level: 'error', ...issue });
  const warn = (issue: Omit<ValidationIssue, 'level'>) => warnings.push({ level: 'warning', ...issue });

  if (!isRecord(raw)) {
    error({ code: 'dataset-not-object', message: 'データセットがオブジェクトではありません' });
    return { ok: false, errors, warnings };
  }

  for (const field of ['datasetId', 'version', 'source'] as const) {
    if (!isNonBlankString(raw[field])) {
      error({ code: 'dataset-field-invalid', message: `データセットの ${field} が空、または文字列ではありません` });
    }
  }
  if ('isSample' in raw && typeof raw['isSample'] !== 'boolean') {
    error({ code: 'dataset-field-invalid', message: 'データセットの isSample は true / false で指定してください' });
  }
  let categoryAxes: string[] | undefined;
  if ('categoryAxes' in raw) {
    const axes = raw['categoryAxes'];
    if (!Array.isArray(axes) || axes.length === 0 || !axes.every(isNonBlankString) || new Set(axes).size !== axes.length) {
      error({ code: 'dataset-field-invalid', message: 'categoryAxes は重複のない、空でない文字列の配列にしてください' });
    } else {
      categoryAxes = [...(axes as string[])];
    }
  }
  for (const key of Object.keys(raw)) {
    if (!(DATASET_FIELDS as readonly string[]).includes(key)) {
      warn({ code: 'unknown-field', message: `データセットに未定義の項目「${key}」があります（アプリでは使われません）` });
    }
  }

  const rawQuestions = raw['questions'];
  if (!Array.isArray(rawQuestions)) {
    error({ code: 'questions-not-array', message: 'questions が配列ではありません' });
    return { ok: false, errors, warnings };
  }
  if (rawQuestions.length === 0) {
    error({ code: 'no-questions', message: '問題が1件もありません' });
  }

  const questions: Question[] = [];
  const firstIndexById = new Map<string, number>();
  const firstIndexByContent = new Map<string, number>();
  const variantsByAxis = new Map<string, Map<string, Set<string>>>();
  const pendingReferences: { index: number; questionId: string; label: string; question: string; refs: QuestionReference[] }[] = [];
  const unknownAxes = new Set<string>();

  rawQuestions.forEach((item: unknown, index: number) => {
    if (!isRecord(item)) {
      error({ code: 'question-not-object', index, message: `${index + 1}件目: 問題がオブジェクトではありません` });
      return;
    }
    const idValue = item['id'];
    const questionId = typeof idValue === 'string' ? idValue : undefined;
    const label = questionId ? `${index + 1}件目（${questionId}）` : `${index + 1}件目`;
    const at = questionId === undefined ? { index } : { index, questionId };
    let valid = true;
    const invalid = (code: IssueCode, message: string) => {
      error({ code, ...at, message: `${label}: ${message}` });
      valid = false;
    };

    for (const field of REQUIRED_TEXT_FIELDS) {
      const value = item[field];
      if (value === undefined || value === null) {
        invalid('required-missing', `必須項目 ${field} がありません`);
      } else if (typeof value !== 'string') {
        invalid('type-invalid', `${field} が文字列ではありません`);
      } else if (isBlank(value)) {
        invalid('empty-string', `${field} が空です`);
      } else if (SURROUNDING_WHITESPACE.test(value)) {
        warn({ code: 'surrounding-whitespace', ...at, message: `${label}: ${field} の前後に空白があります` });
      }
    }

    if ('explanation' in item) {
      const value = item['explanation'];
      if (typeof value !== 'string') {
        invalid('type-invalid', 'explanation が文字列ではありません');
      } else if (isBlank(value)) {
        // ない情報は「空文字」ではなく「項目の省略」で表す（question-schema.md）
        invalid('empty-string', 'explanation が空です（ない場合は項目ごと省略してください）');
      } else if (SURROUNDING_WHITESPACE.test(value)) {
        warn({ code: 'surrounding-whitespace', ...at, message: `${label}: explanation の前後に空白があります` });
      }
    }

    if ('categories' in item) {
      const categories = item['categories'];
      if (!isStringMap(categories)) {
        invalid('type-invalid', 'categories は「軸 → 空でない文字列」のオブジェクトにしてください（ない場合は項目ごと省略）');
      } else {
        for (const [axis, value] of Object.entries(categories)) {
          if (categoryAxes === undefined || !categoryAxes.includes(axis)) {
            unknownAxes.add(axis);
            valid = false;
          }
          if (SURROUNDING_WHITESPACE.test(value)) {
            warn({ code: 'surrounding-whitespace', ...at, message: `${label}: カテゴリー「${axis}」の値の前後に空白があります` });
          }
          const byKey = variantsByAxis.get(axis) ?? new Map<string, Set<string>>();
          const variants = byKey.get(variantKey(value)) ?? new Set<string>();
          variants.add(value);
          byKey.set(variantKey(value), variants);
          variantsByAxis.set(axis, byKey);
        }
      }
    }

    if ('tags' in item) {
      const tags = item['tags'];
      if (!Array.isArray(tags) || !tags.every(isNonBlankString)) {
        invalid('type-invalid', 'tags は空でない文字列の配列にしてください');
      }
    }

    let references: QuestionReference[] | undefined;
    if ('references' in item) {
      const value = item['references'];
      const refs =
        Array.isArray(value) && value.length > 0 && value.every((ref) => isRecord(ref) && isNonBlankString(ref['id']) && isNonBlankString(ref['label']))
          ? (value as { id: string; label: string }[]).map((ref) => ({ id: ref.id, label: ref.label }))
          : undefined;
      if (refs === undefined) {
        invalid('reference-invalid', 'references は { id, label }（どちらも空でない文字列）の配列にしてください');
      } else if (new Set(refs.map((ref) => ref.id)).size !== refs.length) {
        invalid('reference-invalid', 'references に同じ問題が2回以上あります');
      } else if (questionId !== undefined && refs.some((ref) => ref.id === questionId)) {
        invalid('reference-invalid', '自分自身を参照しています');
      } else {
        references = refs;
      }
    }

    if ('attributes' in item && !isStringMap(item['attributes'])) {
      invalid('type-invalid', 'attributes は「名前 → 空でない文字列」のオブジェクトにしてください（ない場合は項目ごと省略）');
    }

    for (const key of Object.keys(item)) {
      if (!(QUESTION_FIELDS as readonly string[]).includes(key)) {
        warn({ code: 'unknown-field', ...at, message: `${label}: 未定義の項目「${key}」があります（アプリでは使われません）` });
      }
    }

    if (questionId !== undefined) {
      const firstIndex = firstIndexById.get(questionId);
      if (firstIndex !== undefined) {
        invalid('duplicate-id', `ID「${questionId}」が ${firstIndex + 1}件目と重複しています`);
      } else {
        firstIndexById.set(questionId, index);
      }
    }

    if (!valid || questionId === undefined) return;

    const question: Question = {
      id: questionId,
      question: item['question'] as string,
      answer: item['answer'] as string,
      ...(typeof item['explanation'] === 'string' ? { explanation: item['explanation'] } : {}),
      ...(isRecord(item['categories']) ? { categories: { ...(item['categories'] as Record<string, string>) } } : {}),
      ...(Array.isArray(item['tags']) ? { tags: [...(item['tags'] as string[])] } : {}),
      ...(references !== undefined ? { references } : {}),
      ...(isRecord(item['attributes']) ? { attributes: { ...(item['attributes'] as Record<string, string>) } } : {}),
    };
    questions.push(question);
    if (references !== undefined) {
      pendingReferences.push({ index, questionId, label, question: question.question, refs: references });
    }

    const contentKey = JSON.stringify([question.question, question.answer]);
    const sameContentIndex = firstIndexByContent.get(contentKey);
    if (sameContentIndex !== undefined) {
      warn({ code: 'duplicate-content', ...at, message: `${label}: 問題文と答えが ${sameContentIndex + 1}件目と同じです` });
    } else {
      firstIndexByContent.set(contentKey, index);
    }
  });

  if (unknownAxes.size > 0) {
    const names = [...unknownAxes].map((axis) => `「${axis}」`).join(' / ');
    error({ code: 'category-axis-unknown', message: `categoryAxes にないカテゴリーの軸が使われています: ${names}` });
  }

  for (const pending of pendingReferences) {
    for (const ref of pending.refs) {
      if (!firstIndexById.has(ref.id)) {
        error({
          code: 'reference-missing',
          index: pending.index,
          questionId: pending.questionId,
          message: `${pending.label}: 参照先の問題「${ref.id}」がデータにありません`,
        });
      } else if (!pending.question.includes(ref.label)) {
        warn({
          code: 'reference-label-not-in-text',
          index: pending.index,
          questionId: pending.questionId,
          message: `${pending.label}: 参照の呼び方「${ref.label}」が問題文にありません`,
        });
      }
    }
  }

  for (const [axis, byKey] of variantsByAxis) {
    for (const variants of byKey.values()) {
      if (variants.size > 1) {
        const names = [...variants].map((name) => `「${name}」`).join(' / ');
        warn({ code: 'category-variant', message: `カテゴリー「${axis}」の表記揺れの可能性: ${names}` });
      }
    }
  }

  if (categoryAxes !== undefined) {
    for (const axis of categoryAxes) {
      const missing = questions.filter((question) => question.categories?.[axis] === undefined).map((question) => question.id);
      if (missing.length > 0) {
        const examples = missing.slice(0, 5).join(', ');
        warn({
          code: 'category-incomplete',
          message: `カテゴリー「${axis}」の値がない問題が ${missing.length} 問あります（${examples}${missing.length > 5 ? ' ほか' : ''}）。扱いは U-11`,
        });
      }
    }
  }

  if (options.registeredIds) {
    const retired = new Set(options.retiredIds ?? []);
    for (const id of options.registeredIds) {
      if (!firstIndexById.has(id) && !retired.has(id)) {
        error({
          code: 'id-removed',
          questionId: id,
          message: `以前の版にあった ID「${id}」がデータにありません（意図的な削除はユーザーの確認後に retiredIds へ登録）`,
        });
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const dataset: QuestionDataset = {
    datasetId: raw['datasetId'] as string,
    version: raw['version'] as string,
    source: raw['source'] as string,
    ...(raw['isSample'] === true ? { isSample: true } : {}),
    ...(categoryAxes !== undefined ? { categoryAxes } : {}),
    questions,
  };
  return { ok: true, dataset, warnings, summary: summarizeDataset(dataset) };
}

/** 問題数・カテゴリー別件数などの集計（C-105, DATA-05） */
export function summarizeDataset(dataset: QuestionDataset): DatasetSummary {
  const axes = dataset.categoryAxes ?? [];
  const counts = new Map<string, Map<string, number>>(axes.map((axis) => [axis, new Map<string, number>()]));
  let uncategorizedCount = 0;
  let explanationCount = 0;
  let taggedCount = 0;
  let referencingCount = 0;
  for (const question of dataset.questions) {
    const categories = question.categories ?? {};
    if (Object.keys(categories).length === 0) uncategorizedCount += 1;
    for (const [axis, value] of Object.entries(categories)) {
      const byValue = counts.get(axis);
      if (byValue !== undefined) byValue.set(value, (byValue.get(value) ?? 0) + 1);
    }
    if (question.explanation !== undefined) explanationCount += 1;
    if (question.tags !== undefined && question.tags.length > 0) taggedCount += 1;
    if (question.references !== undefined && question.references.length > 0) referencingCount += 1;
  }
  return {
    questionCount: dataset.questions.length,
    categoryCounts: axes.map((axis) => [axis, [...(counts.get(axis) ?? new Map<string, number>()).entries()]] as const),
    uncategorizedCount,
    explanationCount,
    taggedCount,
    referencingCount,
  };
}
