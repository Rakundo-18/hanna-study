/**
 * 問題ファイルを変換するときに許可された正規化（docs/data/import-rules.md「変換規則」1）。
 *
 * - 改行コードを \n に統一する
 * - 前後の空白（半角スペース・タブ・改行）を除く
 *
 * それ以外（全角/半角、句読点、誤字、文中の空白、全角スペース）は一切変えない。
 * 全角スペースは字下げとして意味を持つことがあるため、前後でも除かない（PROPOSED。必要なら取り込み時にユーザーに確認）。
 *
 * scripts/ から Node で直接読み込めるよう、実行時の import を持たない。
 */
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/^[ \t\n]+|[ \t\n]+$/g, '');
}
