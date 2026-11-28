/**
 * テスト用に最小限の xlsx（ZIP）を組み立てる。
 */
import { crc32, deflateRawSync } from 'node:zlib';

export interface FixtureEntry {
  readonly name: string;
  readonly content: string | Buffer;
  /** 0 = 無圧縮, 8 = deflate */
  readonly method?: 0 | 8;
}

export function buildZip(entries: readonly FixtureEntry[], options: { encrypted?: boolean; badCrc?: boolean; method?: number } = {}): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const data = typeof entry.content === 'string' ? Buffer.from(entry.content, 'utf8') : entry.content;
    const method = options.method ?? entry.method ?? 8;
    const stored = method === 8 ? deflateRawSync(data) : data;
    const name = Buffer.from(entry.name, 'utf8');
    const crc = options.badCrc ? (crc32(data) ^ 1) >>> 0 : crc32(data);
    const flags = (options.encrypted ? 0x1 : 0) | 0x800;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, stored);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(stored.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + stored.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** シート1枚の xlsx。sheetXml は <sheetData> の中身 */
export function buildXlsx(options: {
  readonly sheetData: string;
  readonly sharedStrings?: readonly string[];
  readonly sheetName?: string;
  readonly extraSheets?: readonly string[];
}): Buffer {
  const sheetNames = [options.sheetName ?? 'Sheet1', ...(options.extraSheets ?? [])];
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${NS}><sheets>${sheetNames
    .map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('')}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetNames
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${
          i === 0 ? 'worksheets/sheet1.xml' : `/xl/worksheets/sheet${i + 1}.xml`
        }"/>`,
    )
    .join('')}</Relationships>`;
  const entries: FixtureEntry[] = [
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: rels, method: 0 },
    { name: 'xl/worksheets/sheet1.xml', content: `<worksheet ${NS}><sheetData>${options.sheetData}</sheetData></worksheet>` },
    ...sheetNames.slice(1).map((_, i) => ({
      name: `xl/worksheets/sheet${i + 2}.xml`,
      content: `<worksheet ${NS}><sheetData/></worksheet>`,
    })),
  ];
  if (options.sharedStrings !== undefined) {
    entries.push({
      name: 'xl/sharedStrings.xml',
      content: `<sst ${NS} count="${options.sharedStrings.length}">${options.sharedStrings.join('')}</sst>`,
    });
  }
  return buildZip(entries);
}
