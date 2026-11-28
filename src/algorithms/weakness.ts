/**
 * 苦手度 weakness（0〜1）。docs/algorithms/question-selection.md「1. 問題ごとの指標」。
 *
 *   w_k        = weaknessDecay ^ k（k = 0 が最新。直近 weaknessHistoryLimit 件まで）
 *   base       = Σ w_k × (1 − score_k) / Σ w_k
 *   lapseBonus = min(lapseBonusMax, lapseBonusPer × lapses)
 *   ceBonus    = confidentErrorBonus（直近 confidentErrorWindow 件に確信的誤答があれば）
 *   weakness   = min(1, base + lapseBonus + ceBonus)
 */
import type { QuestionState } from '../types/learning';
import type { AlgorithmConfig } from './config';
import { scoreOf } from './confidence';
import { isConfidentError } from './state';

export function weaknessOf(state: Pick<QuestionState, 'recent' | 'lapses'>, config: AlgorithmConfig): number {
  const s = config.selection;
  const { recent } = state;
  const length = Math.min(recent.length, s.weaknessHistoryLimit);
  let weighted = 0;
  let total = 0;
  let w = 1;
  let confidentError = false;
  for (let k = 0; k < length; k += 1) {
    const answer = recent[k] as (typeof recent)[number];
    weighted += w * (1 - scoreOf(answer.grade, config));
    total += w;
    w *= s.weaknessDecay;
    if (k < s.confidentErrorWindow && isConfidentError(answer)) confidentError = true;
  }
  const base = total === 0 ? 0 : weighted / total;
  const lapseBonus = Math.min(s.lapseBonusMax, s.lapseBonusPer * state.lapses);
  return Math.min(1, base + lapseBonus + (confidentError ? s.confidentErrorBonus : 0));
}
