/**
 * 自信度モデル（docs/algorithms/confidence-model.md）: 正誤 × 自信度 → グレード（0〜5）。
 */
import type { Confidence } from '../types/learning';
import type { AlgorithmConfig } from './config';

export function gradeOf(isCorrect: boolean, confidence: Confidence, config: AlgorithmConfig): number {
  return config.confidence.gradeTable[isCorrect ? 'correct' : 'incorrect'][confidence];
}

/** 1回の回答の「できた度合い」（0〜1）= grade / maxGrade */
export function scoreOf(grade: number, config: AlgorithmConfig): number {
  return grade / config.confidence.maxGrade;
}
