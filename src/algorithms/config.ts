/**
 * アルゴリズムのパラメータ（C-410, docs/algorithms/overview.md）。数値はここに集約し、コードに直書きしない。
 * 値はすべて PROPOSED（U-02〜U-04, U-10）。実データで調整する前提の初期値。
 *
 * paramsVersion を変えると、起動時に全問題状態を回答記録から再計算する（ADR-0003）。
 * 値を変えたら docs/algorithms/ の該当文書（パラメータ表・変更履歴）も更新する。
 */
import type { Bucket, Confidence, SelectionMode } from '../types/learning';

/** バケット内で抽出するときの重み（W = 苦手度、F = 忘れかけ度） */
export type WeightSpec =
  | { readonly kind: 'uniform' }
  | { readonly kind: 'linear'; readonly weakness: number; readonly forgetting: number }
  /** min(期限超過率, overdueCap) の2乗 */
  | { readonly kind: 'overdueSquared' };

export interface ModeConfig {
  /** バケットの分類の優先順（複数に当てはまるときは先のバケット） */
  readonly precedence: readonly Bucket[];
  /** 出題数に対する各バケットの枠の割合 */
  readonly quotas: Readonly<Record<Bucket, number>>;
  readonly weights: Readonly<Record<Bucket, WeightSpec>>;
  /** 枠を配り直しても足りないとき、残りの全候補から抽出する重み */
  readonly fallbackWeight: WeightSpec;
}

export interface AlgorithmConfig {
  /**
   * 問題状態の計算方法の版。
   * 1 = Phase 1（回数の集計のみ）/ 2 = Phase 2（グレード・間隔反復・習得判定）
   */
  readonly paramsVersion: number;
  /** 学習日の区切り（端末のローカル時刻。この時刻より前は前日扱い: U-10） */
  readonly studyDay: { readonly boundaryHour: number };
  /** confidence-model.md */
  readonly confidence: {
    readonly gradeTable: Readonly<Record<'correct' | 'incorrect', Readonly<Record<Confidence, number>>>>;
    readonly maxGrade: number;
    /** これ以上を想起成功とみなす */
    readonly passGrade: number;
  };
  /** forgetting-model.md */
  readonly scheduling: {
    readonly initialEase: number;
    readonly minEase: number;
    readonly maxEase: number;
    /** 易しさ係数の更新式 ease + base − d × (linear + d × quadratic)（d = maxGrade − grade） */
    readonly easeFormula: { readonly base: number; readonly linear: number; readonly quadratic: number };
    readonly firstIntervalDays: number;
    readonly secondIntervalDays: number;
    /** passGrade（低自信の正解）のときの間隔の伸び率 */
    readonly lowConfidenceMultiplier: number;
    /** このグレード以下を誤答（lapse）とする */
    readonly lapseMaxGrade: number;
    readonly maxIntervalDays: number;
    readonly fuzzRatio: number;
    readonly fuzzMinDays: number;
    /** 忘れかけ度の基準（復習予定日ちょうどでの想起確率） */
    readonly targetRetention: number;
    /** 忘れかけ度の計算に使う安定度の下限（日） */
    readonly minStabilityDays: number;
  };
  /** mastery-model.md */
  readonly mastery: {
    readonly windowSize: number;
    readonly minGradeInWindow: number;
    readonly highGrade: number;
    readonly minHighCount: number;
    readonly minDistinctStudyDays: number;
  };
  /** question-selection.md */
  readonly selection: {
    readonly weaknessDecay: number;
    /** 苦手度の計算と問題状態の recent に使う直近の回答数 */
    readonly weaknessHistoryLimit: number;
    readonly lapseBonusPer: number;
    readonly lapseBonusMax: number;
    readonly confidentErrorBonus: number;
    readonly confidentErrorWindow: number;
    readonly weakThreshold: number;
    readonly minWeight: number;
    readonly overdueCap: number;
    /** 先頭のこの問数のうち少なくとも1問は weak / new 以外にする */
    readonly easyStartWindow: number;
    /** 未学習の問題の選び方（U-02）。random = 均等な無作為抽出 / dataOrder = データの並び順 */
    readonly newQuestionOrder: 'random' | 'dataOrder';
    readonly modes: Readonly<Record<SelectionMode, ModeConfig>>;
  };
}

const linear = (weakness: number, forgetting: number): WeightSpec => ({ kind: 'linear', weakness, forgetting });

export const algorithmConfig: AlgorithmConfig = {
  paramsVersion: 2,
  studyDay: { boundaryHour: 4 },
  confidence: {
    gradeTable: {
      correct: { high: 5, medium: 4, low: 3, unknown: 2 },
      incorrect: { high: 0, medium: 1, low: 1, unknown: 1 },
    },
    maxGrade: 5,
    passGrade: 3,
  },
  scheduling: {
    initialEase: 2.5,
    minEase: 1.3,
    maxEase: 3.0,
    easeFormula: { base: 0.1, linear: 0.08, quadratic: 0.02 },
    firstIntervalDays: 1,
    secondIntervalDays: 3,
    lowConfidenceMultiplier: 1.2,
    lapseMaxGrade: 1,
    maxIntervalDays: 180,
    fuzzRatio: 0.05,
    fuzzMinDays: 3,
    targetRetention: 0.9,
    minStabilityDays: 0.5,
  },
  mastery: {
    windowSize: 3,
    minGradeInWindow: 4,
    highGrade: 5,
    minHighCount: 2,
    minDistinctStudyDays: 2,
  },
  selection: {
    weaknessDecay: 0.6,
    weaknessHistoryLimit: 10,
    lapseBonusPer: 0.05,
    lapseBonusMax: 0.2,
    confidentErrorBonus: 0.15,
    confidentErrorWindow: 3,
    weakThreshold: 0.4,
    minWeight: 0.05,
    overdueCap: 5,
    easyStartWindow: 3,
    newQuestionOrder: 'random',
    modes: {
      mix: {
        precedence: ['new', 'weak', 'due', 'mastered', 'upcoming'],
        quotas: { weak: 0.35, due: 0.3, new: 0.2, mastered: 0.1, upcoming: 0.05 },
        weights: {
          weak: linear(0.6, 0.4),
          due: linear(0.4, 0.6),
          new: { kind: 'uniform' },
          mastered: linear(0, 1),
          upcoming: linear(0.5, 0.5),
        },
        fallbackWeight: linear(0.6, 0.4),
      },
      weak: {
        precedence: ['new', 'weak', 'due', 'mastered', 'upcoming'],
        quotas: { weak: 0.7, due: 0.15, new: 0.1, mastered: 0.05, upcoming: 0 },
        weights: {
          weak: linear(0.8, 0.2),
          due: linear(0.5, 0.5),
          new: { kind: 'uniform' },
          mastered: linear(0, 1),
          upcoming: linear(0.5, 0.5),
        },
        fallbackWeight: linear(0.8, 0.2),
      },
      review: {
        precedence: ['new', 'due', 'weak', 'mastered', 'upcoming'],
        quotas: { weak: 0.05, due: 0.8, new: 0.1, mastered: 0.05, upcoming: 0 },
        weights: {
          weak: linear(1, 0),
          due: { kind: 'overdueSquared' },
          new: { kind: 'uniform' },
          mastered: linear(0, 1),
          upcoming: linear(0, 1),
        },
        fallbackWeight: linear(0, 1),
      },
    },
  },
};
