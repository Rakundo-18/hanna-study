import { useEffect, useState } from 'react';

/**
 * 画面の状態（key）が変わった直後の一定時間、入力を受け付けない（interaction-design.md「連打対策」）。
 * 「答えを見る」の連打が、同じ位置に出た「正解」ボタンのタップに化けるのを防ぐ。
 * key が変わったその描画から false になるため、新しいボタンが一瞬でも押せる状態にはならない。
 */
export function useInputGuard(key: string, guardMs: number): boolean {
  const [readyKey, setReadyKey] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setReadyKey(key), guardMs);
    return () => window.clearTimeout(timer);
  }, [key, guardMs]);
  return readyKey === key;
}
