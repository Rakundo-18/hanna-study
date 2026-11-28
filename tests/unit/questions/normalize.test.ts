import { describe, expect, it } from 'vitest';
import { normalizeText } from '../../../src/questions/normalize';

describe('normalizeText（DATA-06: 許可された正規化以外で文言が変わらない）', () => {
  it('改行コードを \\n に統一する', () => {
    expect(normalizeText('一行目\r\n二行目\r三行目\n四行目')).toBe('一行目\n二行目\n三行目\n四行目');
  });

  it('前後の半角スペース・タブ・改行を除く', () => {
    expect(normalizeText(' \t\n問題文\n \t')).toBe('問題文');
  });

  it('文中の空白・空行は変えない', () => {
    expect(normalizeText('A  B\n\nC\t D')).toBe('A  B\n\nC\t D');
  });

  it('全角スペースは前後でも除かない（字下げの可能性）', () => {
    expect(normalizeText('　字下げ　')).toBe('　字下げ　');
  });

  it('全角/半角・記号・合成文字・丸数字などを変えない', () => {
    const samples = ['ＡＢＣ１２３', 'ｶﾀｶﾅﾞ', '①②③', 'が', '“引用”「括弧」', 'H₂O', '…', '〜～', '①（注）'];
    for (const text of samples) {
      expect(normalizeText(text)).toBe(text);
    }
  });
});
