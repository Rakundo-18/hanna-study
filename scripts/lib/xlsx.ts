/**
 * xlsx（Office Open XML のスプレッドシート）の最小限の読み込み。依存パッケージは使わない（Node の zlib のみ）。
 *
 * 文字列・数値・真偽値のセルだけを読む。数式の再計算・書式・結合セルなど、問題ファイルに不要な機能は扱わない。
 * 想定外の内容（暗号化、ZIP64、未対応の圧縮方式、エラー値・日付型のセル、DTD など）は推測で読まず、例外にする。
 * 読み取った文字列は一切加工しない（ふりがな〈rPh〉は本文ではないので含めない）。
 */
import { crc32, inflateRawSync } from 'node:zlib';

export type CellValue =
  | { readonly type: 'string'; readonly value: string }
  | { readonly type: 'number'; readonly value: number; readonly raw: string }
  | { readonly type: 'boolean'; readonly value: boolean };

export interface Sheet {
  readonly name: string;
  /** 行番号（1 始まり） → 列番号（0 始まり） → 値。空のセルは含まない */
  readonly rows: ReadonlyMap<number, ReadonlyMap<number, CellValue>>;
}

export interface Workbook {
  readonly sheets: readonly Sheet[];
}

// ---------------------------------------------------------------- ZIP

function readZip(buffer: Buffer): Map<string, Buffer> {
  const EOCD = 0x06054b50;
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP として読めません（xlsx ではない可能性があります）');
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (entryCount === 0xffff || directoryOffset === 0xffffffff) throw new Error('ZIP64 形式の xlsx には対応していません');

  const entries = new Map<string, Buffer>();
  let p = directoryOffset;
  for (let n = 0; n < entryCount; n += 1) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP の目次が壊れています');
    const flags = buffer.readUInt16LE(p + 8);
    const method = buffer.readUInt16LE(p + 10);
    const expectedCrc = buffer.readUInt32LE(p + 16);
    const compressedSize = buffer.readUInt32LE(p + 20);
    const size = buffer.readUInt32LE(p + 24);
    const nameLength = buffer.readUInt16LE(p + 28);
    const extraLength = buffer.readUInt16LE(p + 30);
    const commentLength = buffer.readUInt16LE(p + 32);
    const localOffset = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLength);
    if ((flags & 0x1) !== 0) throw new Error(`暗号化された xlsx には対応していません（${name}）`);
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`ZIP の項目が壊れています（${name}）`);
    const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const stored = buffer.subarray(start, start + compressedSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(stored);
    else if (method === 8) data = inflateRawSync(stored);
    else throw new Error(`未対応の圧縮方式です（${method}: ${name}）`);
    if (data.length !== size || crc32(data) !== expectedCrc) throw new Error(`展開した内容が壊れています（${name}）`);
    entries.set(name, data);
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

// ---------------------------------------------------------------- XML

interface XmlElement {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: (XmlElement | string)[];
}

const ENTITY = /&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);|&/g;
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodeEntities(text: string): string {
  return text.replace(ENTITY, (whole, body: string | undefined) => {
    if (body === undefined) throw new Error(`XML の文字参照が不正です: ${whole}`);
    if (body.startsWith('#x')) return String.fromCodePoint(parseInt(body.slice(2), 16));
    if (body.startsWith('#')) return String.fromCodePoint(parseInt(body.slice(1), 10));
    return NAMED[body] ?? whole;
  });
}

/** 名前空間の接頭辞を除いた要素名（"x:c" → "c"） */
function localName(name: string): string {
  const colon = name.indexOf(':');
  return colon < 0 ? name : name.slice(colon + 1);
}

function parseXml(source: string): XmlElement {
  // XML 1.0 の規定どおり、改行コードは解析前に LF にそろえる（文字参照 &#13; で書かれた CR は残る）
  const text = source.replace(/\r\n?/g, '\n');
  const root: XmlElement = { name: '#document', attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  const top = () => stack[stack.length - 1] as XmlElement;
  const find = (token: string, from: number) => {
    const at = text.indexOf(token, from);
    if (at < 0) throw new Error(`XML が途中で終わっています（${token} がありません）`);
    return at;
  };
  let pos = 0;
  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    if (lt < 0 || lt > pos) top().children.push(decodeEntities(text.slice(pos, lt < 0 ? undefined : lt)));
    if (lt < 0) break;
    if (text.startsWith('<?', lt)) {
      pos = find('?>', lt) + 2;
    } else if (text.startsWith('<!--', lt)) {
      pos = find('-->', lt) + 3;
    } else if (text.startsWith('<![CDATA[', lt)) {
      const end = find(']]>', lt);
      top().children.push(text.slice(lt + 9, end));
      pos = end + 3;
    } else if (text.startsWith('<!', lt)) {
      throw new Error('DOCTYPE などの宣言を含む XML には対応していません');
    } else if (text.startsWith('</', lt)) {
      const end = find('>', lt);
      const closing = localName(text.slice(lt + 2, end).trim());
      const open = stack.pop();
      if (open === undefined || open.name !== closing) throw new Error(`XML の開始タグと終了タグが対応していません（${closing}）`);
      pos = end + 1;
    } else {
      let end = lt + 1;
      let quote: string | null = null;
      for (; end < text.length; end += 1) {
        const ch = text[end];
        if (quote !== null) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '>') {
          break;
        }
      }
      if (end >= text.length) throw new Error('XML のタグが閉じていません');
      const selfClosing = text[end - 1] === '/';
      const inner = text.slice(lt + 1, selfClosing ? end - 1 : end);
      const nameMatch = /^[^\s/>]+/.exec(inner);
      if (nameMatch === null) throw new Error('XML の要素名がありません');
      const attrs: Record<string, string> = {};
      for (const m of inner.slice(nameMatch[0].length).matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        attrs[m[1] as string] = decodeEntities(m[2] ?? m[3] ?? '');
      }
      const element: XmlElement = { name: localName(nameMatch[0]), attrs, children: [] };
      top().children.push(element);
      if (!selfClosing) stack.push(element);
      pos = end + 1;
    }
  }
  if (stack.length !== 1) throw new Error('XML の要素が閉じていません');
  const document = root.children.find((child): child is XmlElement => typeof child !== 'string');
  if (document === undefined) throw new Error('XML に要素がありません');
  return document;
}

function elements(parent: XmlElement, name: string): XmlElement[] {
  return parent.children.filter((child): child is XmlElement => typeof child !== 'string' && child.name === name);
}

function firstElement(parent: XmlElement, name: string): XmlElement | undefined {
  return elements(parent, name)[0];
}

function textContent(element: XmlElement): string {
  return element.children.map((child) => (typeof child === 'string' ? child : textContent(child))).join('');
}

/** OOXML の文字のエスケープ（_x000D_ など）を戻す */
function decodeOoxmlEscapes(text: string): string {
  return text.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** 共有文字列・インライン文字列の本文（<t> と書式付きの <r><t>。ふりがな <rPh> は含めない） */
function richText(element: XmlElement): string {
  let text = '';
  for (const child of element.children) {
    if (typeof child === 'string') continue;
    if (child.name === 't') text += textContent(child);
    else if (child.name === 'r') text += elements(child, 't').map(textContent).join('');
  }
  return decodeOoxmlEscapes(text);
}

// ---------------------------------------------------------------- Workbook

function columnIndex(ref: string): number {
  const letters = /^([A-Z]+)\d*$/.exec(ref)?.[1];
  if (letters === undefined) throw new Error(`セル番地が不正です: ${ref}`);
  let index = 0;
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
  return index - 1;
}

function readEntry(entries: Map<string, Buffer>, name: string): XmlElement {
  const data = entries.get(name);
  if (data === undefined) throw new Error(`xlsx に ${name} がありません`);
  return parseXml(data.toString('utf8'));
}

function resolveTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ['xl'];
  for (const part of target.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

function readSheet(name: string, xml: XmlElement, sharedStrings: readonly string[]): Sheet {
  const rows = new Map<number, Map<number, CellValue>>();
  const sheetData = firstElement(xml, 'sheetData');
  let rowNumber = 0;
  for (const row of sheetData === undefined ? [] : elements(sheetData, 'row')) {
    rowNumber = row.attrs['r'] !== undefined ? Number(row.attrs['r']) : rowNumber + 1;
    const cells = new Map<number, CellValue>();
    let column = -1;
    for (const cell of elements(row, 'c')) {
      const ref = cell.attrs['r'];
      column = ref !== undefined ? columnIndex(ref) : column + 1;
      const at = ref ?? `${rowNumber}行目 ${column + 1}列目`;
      const type = cell.attrs['t'] ?? 'n';
      const v = firstElement(cell, 'v');
      let value: CellValue | undefined;
      switch (type) {
        case 's': {
          if (v === undefined) break;
          const text = sharedStrings[Number(textContent(v))];
          if (text === undefined) throw new Error(`${name}!${at}: 共有文字列の番号が範囲外です`);
          value = { type: 'string', value: text };
          break;
        }
        case 'inlineStr': {
          const is = firstElement(cell, 'is');
          if (is !== undefined) value = { type: 'string', value: richText(is) };
          break;
        }
        case 'str':
          if (v !== undefined) value = { type: 'string', value: decodeOoxmlEscapes(textContent(v)) };
          break;
        case 'b':
          if (v !== undefined) value = { type: 'boolean', value: textContent(v) === '1' };
          break;
        case 'n': {
          if (v === undefined) break;
          const raw = textContent(v);
          const number = Number(raw);
          if (raw.trim() === '' || Number.isNaN(number)) throw new Error(`${name}!${at}: 数値として読めません（${raw}）`);
          value = { type: 'number', value: number, raw };
          break;
        }
        case 'e':
          throw new Error(`${name}!${at}: エラー値のセルがあります（${v === undefined ? '' : textContent(v)}）`);
        default:
          throw new Error(`${name}!${at}: 未対応のセルの種類です（t="${type}"）`);
      }
      if (value !== undefined) cells.set(column, value);
    }
    if (cells.size > 0) rows.set(rowNumber, cells);
  }
  return { name, rows };
}

export function readXlsx(buffer: Buffer): Workbook {
  const entries = readZip(buffer);
  const workbook = readEntry(entries, 'xl/workbook.xml');
  const rels = readEntry(entries, 'xl/_rels/workbook.xml.rels');
  const targets = new Map(elements(rels, 'Relationship').map((rel) => [rel.attrs['Id'], rel.attrs['Target']]));
  const sharedStrings = entries.has('xl/sharedStrings.xml')
    ? elements(readEntry(entries, 'xl/sharedStrings.xml'), 'si').map(richText)
    : [];

  const sheetsElement = firstElement(workbook, 'sheets');
  const sheets = (sheetsElement === undefined ? [] : elements(sheetsElement, 'sheet')).map((sheet) => {
    const name = sheet.attrs['name'] ?? '';
    const relId = Object.entries(sheet.attrs).find(([key]) => localName(key) === 'id' && key.includes(':'))?.[1];
    const target = relId === undefined ? undefined : targets.get(relId);
    if (target === undefined) throw new Error(`シート「${name}」の本体が見つかりません`);
    return readSheet(name, readEntry(entries, resolveTarget(target)), sharedStrings);
  });
  return { sheets };
}
