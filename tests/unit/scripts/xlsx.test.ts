import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readXlsx } from '../../../scripts/lib/xlsx.ts';
import { buildXlsx, buildZip } from './xlsx-fixture.ts';

function onlySheet(buffer: Buffer) {
  const { sheets } = readXlsx(buffer);
  expect(sheets).toHaveLength(1);
  return sheets[0]!;
}

describe('readXlsx', () => {
  it('共有文字列・数値・真偽値・インライン文字列を読む。空のセルは含めない', () => {
    const sheet = onlySheet(
      buildXlsx({
        sheetName: '問題',
        sharedStrings: ['<si><t>ID</t></si>', '<si><t>問題文</t></si>', '<si><t>q-1</t></si>'],
        sheetData:
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
          '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"><v>42</v></c><c r="C3" t="inlineStr"><is><t>インライン</t></is></c>' +
          '<c r="D3" t="b"><v>1</v></c><c r="E3"/><c r="AA3"><v>3.1400000000000001</v></c></row>',
      }),
    );
    expect(sheet.name).toBe('問題');
    expect([...sheet.rows.keys()]).toEqual([1, 3]);
    expect([...(sheet.rows.get(1) ?? [])]).toEqual([
      [0, { type: 'string', value: 'ID' }],
      [2, { type: 'string', value: '問題文' }],
    ]);
    const row3 = sheet.rows.get(3);
    expect(row3?.get(0)).toEqual({ type: 'string', value: 'q-1' });
    expect(row3?.get(1)).toEqual({ type: 'number', value: 42, raw: '42' });
    expect(row3?.get(2)).toEqual({ type: 'string', value: 'インライン' });
    expect(row3?.get(3)).toEqual({ type: 'boolean', value: true });
    expect(row3?.has(4)).toBe(false);
    expect(row3?.get(26)).toEqual({ type: 'number', value: 3.14, raw: '3.1400000000000001' });
  });

  it('書式付きの文字列は本文をつなぎ、ふりがな（rPh）は含めない', () => {
    const sheet = onlySheet(
      buildXlsx({
        sharedStrings: [
          '<si><r><rPr><b/></rPr><t>聖徳</t></r><r><t xml:space="preserve">太子 </t></r><rPh sb="0" eb="2"><t>しょうとく</t></rPh><phoneticPr fontId="1"/></si>',
        ],
        sheetData: '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
      }),
    );
    expect(sheet.rows.get(1)?.get(0)).toEqual({ type: 'string', value: '聖徳太子 ' });
  });

  it('文字参照・OOXML のエスケープ・改行を元の文字に戻す', () => {
    const sheet = onlySheet(
      buildXlsx({
        sharedStrings: ['<si><t>A&amp;B &lt;C&gt; &quot;D&quot; &#x3042;&#12354;</t></si>', '<si><t>1行目_x000D_\n2行目_x005F_x0041_</t></si>'],
        sheetData: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="str"><v>式の結果</v></c></row>',
      }),
    );
    const row = sheet.rows.get(1);
    expect(row?.get(0)).toEqual({ type: 'string', value: 'A&B <C> "D" ああ' });
    expect(row?.get(1)).toEqual({ type: 'string', value: '1行目\r\n2行目_x0041_' });
    expect(row?.get(2)).toEqual({ type: 'string', value: '式の結果' });
  });

  it('名前空間の接頭辞付きの要素・セル番地の省略にも対応する', () => {
    const buffer = buildZip([
      {
        name: 'xl/workbook.xml',
        content:
          '<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="r"><x:sheets><x:sheet name="S" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>',
      },
      { name: 'xl/_rels/workbook.xml.rels', content: '<Relationships><Relationship Id="rId1" Target="worksheets/s.xml"/></Relationships>' },
      {
        name: 'xl/worksheets/s.xml',
        content: '<x:worksheet xmlns:x="m"><x:sheetData><x:row><x:c t="inlineStr"><x:is><x:t>a</x:t></x:is></x:c><x:c><x:v>2</x:v></x:c></x:row></x:sheetData></x:worksheet>',
      },
    ]);
    const sheet = onlySheet(buffer);
    expect(sheet.rows.get(1)?.get(0)).toEqual({ type: 'string', value: 'a' });
    expect(sheet.rows.get(1)?.get(1)).toEqual({ type: 'number', value: 2, raw: '2' });
  });

  it('シートが複数あれば、すべて名前つきで返す', () => {
    const { sheets } = readXlsx(buildXlsx({ sheetData: '', extraSheets: ['二枚目'] }));
    expect(sheets.map((sheet) => sheet.name)).toEqual(['Sheet1', '二枚目']);
  });

  it('想定外の内容は推測で読まず、例外にする', () => {
    const cell = (c: string) => buildXlsx({ sheetData: `<row r="1">${c}</row>` });
    expect(() => readXlsx(cell('<c r="A1" t="e"><v>#N/A</v></c>'))).toThrow(/エラー値/);
    expect(() => readXlsx(cell('<c r="A1" t="d"><v>2026-11-28</v></c>'))).toThrow(/未対応のセル/);
    expect(() => readXlsx(cell('<c r="A1" t="s"><v>5</v></c>'))).toThrow(/共有文字列/);
    expect(() => readXlsx(cell('<c r="A1"><v>abc</v></c>'))).toThrow(/数値として読めません/);
    expect(() => readXlsx(buildXlsx({ sheetData: '', sharedStrings: ['<si><t>&nbsp;</t></si>'] }))).toThrow(/文字参照/);

    const minimal = [{ name: 'xl/workbook.xml', content: '<workbook/>' }];
    expect(() => readXlsx(buildZip(minimal, { encrypted: true }))).toThrow(/暗号化/);
    expect(() => readXlsx(buildZip(minimal, { badCrc: true }))).toThrow(/壊れています/);
    expect(() => readXlsx(buildZip(minimal, { method: 12 }))).toThrow(/圧縮方式/);
    expect(() => readXlsx(Buffer.from('これは xlsx ではない'))).toThrow(/ZIP として読めません/);
    expect(() =>
      readXlsx(buildZip([{ name: 'xl/workbook.xml', content: '<!DOCTYPE x [<!ENTITY a "b">]><workbook/>' }])),
    ).toThrow(/DOCTYPE/);
  });

  it('受領した原本（小6社会 歴史500問）を読める', () => {
    const path = resolve(
      import.meta.dirname,
      '../../../data/questions/source/2026-11-28/小6社会 歴史500問 一問一答（タグ付き）.xlsx',
    );
    const { sheets } = readXlsx(readFileSync(path));
    expect(sheets.map((sheet) => sheet.name)).toEqual(['歴史500問']);
    const rows = sheets[0]!.rows;
    expect(rows.size).toBe(501);
    expect([...(rows.get(1)?.values() ?? [])].map((cell) => (cell.type === 'string' ? cell.value : null))).toEqual([
      'ID',
      'テスト',
      '問番号',
      '問題文',
      '答え',
      '問題の種類',
      '時代',
      '分野',
      '参照する問(同テスト内)',
      '問題文中の年',
    ]);
  });
});
