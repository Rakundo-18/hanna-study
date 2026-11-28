/**
 * 学習日の計算（U-10 の提案: 端末のローカル時刻で boundaryHour 時を日付の区切りにする）。
 * タイムゾーンは回答記録の timezoneOffsetMin（Date#getTimezoneOffset の値。JST は -540）を使う。
 */
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
export const DAY_MS = 24 * HOUR;

/** 区切りの時刻を 0 時に合わせたローカル時刻（ミリ秒） */
function shifted(instantMs: number, timezoneOffsetMin: number, boundaryHour: number): number {
  return instantMs - timezoneOffsetMin * MINUTE - boundaryHour * HOUR;
}

/** その瞬間が属する学習日（YYYY-MM-DD） */
export function studyDateOf(instantMs: number, timezoneOffsetMin: number, boundaryHour: number): string {
  return new Date(shifted(instantMs, timezoneOffsetMin, boundaryHour)).toISOString().slice(0, 10);
}

/** その瞬間が属する学習日の始まり（ミリ秒） */
export function studyDayStartMs(instantMs: number, timezoneOffsetMin: number, boundaryHour: number): number {
  const dayStart = Math.floor(shifted(instantMs, timezoneOffsetMin, boundaryHour) / DAY_MS) * DAY_MS;
  return dayStart + timezoneOffsetMin * MINUTE + boundaryHour * HOUR;
}
