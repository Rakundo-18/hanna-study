/**
 * 出題選択（docs/algorithms/question-selection.md）。3つの出題モードで「どの問題を・どの順で」出すかを決める。
 *
 *   1. 候補をバケット（new / weak / due / mastered / upcoming）に分類する（モードごとの優先順）
 *   2. 出題数をモードの割合で各バケットに配る（端数は割合の大きいバケットから）
 *   3. 問題が足りないバケットの枠を、まだ問題が残っているバケットに割合の比で配り直す
 *   4. それでも足りなければ、残りの全候補からモードの重みで抽出する
 *   5. バケット内は重み付きの非復元抽出（Efraimidis–Spirakis）。最後に並べ替える
 *
 * 純粋関数。現在時刻と乱数生成器は引数で受け取る（同じ状態・同じ乱数なら同じ結果）。
 */
import type { Bucket, QuestionState, SelectionMode, SessionItem } from '../types/learning';
import type { AlgorithmConfig, WeightSpec } from './config';
import { forgettingOf } from './scheduling';
import { weaknessOf } from './weakness';

export const SELECTION_STRATEGY = 'bucket-weighted-v1';

/** 表の順（同じ割合のときはこの順） */
export const BUCKETS: readonly Bucket[] = ['weak', 'due', 'new', 'mastered', 'upcoming'];

export interface SelectionInput {
  /** 出題範囲内の問題 ID（データの並び順。孤立履歴は含めない） */
  readonly candidates: readonly string[];
  /** 問題 ID → 問題状態（未学習の問題は含まない） */
  readonly states: ReadonlyMap<string, QuestionState>;
  readonly mode: SelectionMode;
  readonly count: number;
  readonly now: Date;
  /** 0 以上 1 未満の一様乱数 */
  readonly rng: () => number;
  readonly config: AlgorithmConfig;
}

export interface SelectedItem extends SessionItem {
  readonly bucket: Bucket;
}

export interface SelectionResult {
  readonly items: readonly SelectedItem[];
  readonly requested: number;
  /** min(count, 候補数)（C-409） */
  readonly actual: number;
}

export interface ClassifiedCandidate {
  readonly id: string;
  /** 候補の並び順 */
  readonly order: number;
  readonly bucket: Bucket;
  readonly weakness: number;
  readonly forgetting: number;
  readonly overdueRatio: number;
}

type BucketCounts = Record<Bucket, number>;
const zeroCounts = (): BucketCounts => ({ weak: 0, due: 0, new: 0, mastered: 0, upcoming: 0 });

export function classifyCandidates(
  candidates: readonly string[],
  states: ReadonlyMap<string, QuestionState>,
  mode: SelectionMode,
  now: Date,
  config: AlgorithmConfig,
): ClassifiedCandidate[] {
  const nowMs = now.getTime();
  const { precedence } = config.selection.modes[mode];
  const { weakThreshold } = config.selection;
  const seen = new Set<string>();
  const result: ClassifiedCandidate[] = [];
  for (const id of candidates) {
    if (seen.has(id)) continue;
    seen.add(id);
    const order = result.length;
    const state = states.get(id);
    if (state === undefined) {
      result.push({ id, order, bucket: 'new', weakness: 0, forgetting: 0, overdueRatio: 0 });
      continue;
    }
    const weakness = weaknessOf(state, config);
    const { forgetting, overdueRatio } = forgettingOf(state, nowMs, config);
    const isWeak = state.mastery === 'learning' && weakness >= weakThreshold;
    const isDue = Date.parse(state.dueAt) <= nowMs;
    const isMastered = state.mastery === 'mastered';
    let bucket: Bucket = 'upcoming';
    for (const name of precedence) {
      if ((name === 'weak' && isWeak) || (name === 'due' && isDue) || (name === 'mastered' && isMastered) || name === 'upcoming') {
        bucket = name;
        break;
      }
    }
    result.push({ id, order, bucket, weakness, forgetting, overdueRatio });
  }
  return result;
}

function groupByBucket(items: readonly ClassifiedCandidate[]): Record<Bucket, ClassifiedCandidate[]> {
  const groups: Record<Bucket, ClassifiedCandidate[]> = { weak: [], due: [], new: [], mastered: [], upcoming: [] };
  for (const item of items) groups[item.bucket].push(item);
  return groups;
}

/** amount を割合の比で配る（切り捨て → 端数は割合の大きい順に1ずつ） */
function distribute(amount: number, buckets: readonly Bucket[], quotas: Readonly<Record<Bucket, number>>): BucketCounts {
  const result = zeroCounts();
  const total = buckets.reduce((sum, bucket) => sum + quotas[bucket], 0);
  if (amount <= 0 || buckets.length === 0 || total <= 0) return result;
  for (const bucket of buckets) result[bucket] = Math.floor((amount * quotas[bucket]) / total);
  let remainder = amount - buckets.reduce((sum, bucket) => sum + result[bucket], 0);
  const ranked = [...buckets].sort((a, b) => quotas[b] - quotas[a]);
  for (let i = 0; remainder > 0; i = (i + 1) % ranked.length) {
    result[ranked[i] as Bucket] += 1;
    remainder -= 1;
  }
  return result;
}

export interface Allocation {
  /** バケットごとの出題数 */
  readonly slots: BucketCounts;
  /** 割合のあるバケットでは埋まらず、残りの全候補から抽出する数 */
  readonly fallback: number;
}

/** 手順 2〜4 の枠の計算 */
export function allocate(available: Readonly<BucketCounts>, quotas: Readonly<Record<Bucket, number>>, total: number): Allocation {
  const withQuota = BUCKETS.filter((bucket) => quotas[bucket] > 0);
  const slots = distribute(total, withQuota, quotas);
  let leftover = 0;
  for (const bucket of BUCKETS) {
    if (slots[bucket] > available[bucket]) {
      leftover += slots[bucket] - available[bucket];
      slots[bucket] = available[bucket];
    }
  }
  while (leftover > 0) {
    const open = withQuota.filter((bucket) => available[bucket] > slots[bucket]);
    if (open.length === 0) break;
    const share = distribute(leftover, open, quotas);
    leftover = 0;
    for (const bucket of open) {
      const added = Math.min(share[bucket], available[bucket] - slots[bucket]);
      slots[bucket] += added;
      leftover += share[bucket] - added;
    }
  }
  return { slots, fallback: leftover };
}

function weightOf(spec: WeightSpec, candidate: ClassifiedCandidate, config: AlgorithmConfig): number {
  const s = config.selection;
  let weight: number;
  switch (spec.kind) {
    case 'uniform':
      weight = 1;
      break;
    case 'linear':
      weight = spec.weakness * candidate.weakness + spec.forgetting * candidate.forgetting;
      break;
    case 'overdueSquared':
      weight = Math.pow(Math.min(candidate.overdueRatio, s.overdueCap), 2);
      break;
  }
  // どの問題にも選ばれる可能性を残す（C-408）
  return Math.max(s.minWeight, weight);
}

/** 重み付きの非復元抽出（Efraimidis–Spirakis）: key = ln(u) / 重み の大きい順に k 件 */
function weightedSample(
  pool: readonly ClassifiedCandidate[],
  k: number,
  weight: (candidate: ClassifiedCandidate) => number,
  rng: () => number,
): ClassifiedCandidate[] {
  if (k <= 0) return [];
  return pool
    .map((candidate) => ({ candidate, key: Math.log(rng()) / weight(candidate) }))
    .sort((a, b) => b.key - a.key || a.candidate.order - b.candidate.order)
    .slice(0, k)
    .map((entry) => entry.candidate);
}

/** 乱数で並べ替え、先頭 easyStartWindow 問のうち少なくとも1問を weak / new 以外にする */
function arrange(items: readonly ClassifiedCandidate[], rng: () => number, config: AlgorithmConfig): ClassifiedCandidate[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j] as ClassifiedCandidate, list[i] as ClassifiedCandidate];
  }
  const window = Math.min(config.selection.easyStartWindow, list.length);
  const isEasy = (item: ClassifiedCandidate) => item.bucket !== 'weak' && item.bucket !== 'new';
  if (window > 0 && !list.slice(0, window).some(isEasy)) {
    const easyIndex = list.findIndex((item, index) => index >= window && isEasy(item));
    if (easyIndex >= 0) {
      const target = Math.floor(rng() * window);
      [list[target], list[easyIndex]] = [list[easyIndex] as ClassifiedCandidate, list[target] as ClassifiedCandidate];
    }
  }
  return list;
}

function countByBucket(items: readonly ClassifiedCandidate[]): BucketCounts {
  const counts = zeroCounts();
  for (const item of items) counts[item.bucket] += 1;
  return counts;
}

export function selectQuestions(input: SelectionInput): SelectionResult {
  const { count, mode, rng, config } = input;
  if (!Number.isInteger(count) || count < 0) throw new RangeError(`出題数は 0 以上の整数にしてください: ${count}`);
  const modeConfig = config.selection.modes[mode];
  const candidates = classifyCandidates(input.candidates, input.states, mode, input.now, config);
  const actual = Math.min(count, candidates.length);
  const { slots, fallback } = allocate(countByBucket(candidates), modeConfig.quotas, actual);

  const groups = groupByBucket(candidates);
  const picked: ClassifiedCandidate[] = [];
  for (const bucket of BUCKETS) {
    const pool = groups[bucket];
    const chosen =
      bucket === 'new' && config.selection.newQuestionOrder === 'dataOrder'
        ? pool.slice(0, slots[bucket])
        : weightedSample(pool, slots[bucket], (candidate) => weightOf(modeConfig.weights[bucket], candidate, config), rng);
    picked.push(...chosen);
  }
  if (fallback > 0) {
    const pickedIds = new Set(picked.map((candidate) => candidate.id));
    const rest = candidates.filter((candidate) => !pickedIds.has(candidate.id));
    picked.push(...weightedSample(rest, fallback, (candidate) => weightOf(modeConfig.fallbackWeight, candidate, config), rng));
  }

  const items = arrange(picked, rng, config).map((candidate) => ({ questionId: candidate.id, bucket: candidate.bucket }));
  return { items, requested: count, actual };
}

export interface SelectionPreview {
  readonly requested: number;
  readonly actual: number;
  /** バケットごとの候補数 */
  readonly available: Readonly<BucketCounts>;
  /** バケットごとの出題数の目安（fallback は含まない） */
  readonly planned: Readonly<BucketCounts>;
  /** 残りの候補から抽出する数（どのバケットになるかは抽出しだい） */
  readonly fallback: number;
}

/** 出題設定画面の「内訳の目安」。抽出はせず、枠の計算だけを行う */
export function previewSelection(input: Omit<SelectionInput, 'rng'>): SelectionPreview {
  const candidates = classifyCandidates(input.candidates, input.states, input.mode, input.now, input.config);
  const actual = Math.min(input.count, candidates.length);
  const available = countByBucket(candidates);
  const { slots, fallback } = allocate(available, input.config.selection.modes[input.mode].quotas, actual);
  return { requested: input.count, actual, available, planned: slots, fallback };
}
