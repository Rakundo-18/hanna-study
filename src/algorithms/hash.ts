/**
 * 文字列から 0 以上 1 未満の値を決める（FNV-1a 32bit）。
 * 復習間隔の揺らぎに使う。乱数と違い、同じ回答記録からは常に同じ値になるので、回答記録から状態を作り直しても結果が変わらない。
 */
export function unitFromString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x100000000;
}
