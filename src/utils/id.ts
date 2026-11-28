/**
 * ID の生成。
 * crypto.randomUUID は安全なコンテキスト（HTTPS / localhost）でしか使えず、
 * 開発中に iPad から http://<PC の IP> で開くと存在しない。getRandomValues はどちらでも使える。
 */
function randomHex(byteLength: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** UUID v4 */
export function createUuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** 学習セッション ID。例: s-20261128-100000-ab12（端末のローカル時刻＋乱数） */
export function createSessionId(now: Date): string {
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `s-${date}-${time}-${randomHex(2)}`;
}
