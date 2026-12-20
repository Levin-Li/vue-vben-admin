import type { CrudFieldConfig } from './types';

export interface BuildExcelXlsxOptions<T extends Record<string, any>> {
  fields: CrudFieldConfig[];
  formatCellValue: (field: CrudFieldConfig, record: T) => any;
  getFieldHeader: (field: CrudFieldConfig) => any;
  getFieldWidth?: (field: CrudFieldConfig) => number | undefined;
  records: T[];
  cellStyles?: Array<Array<ExcelCellStyle | undefined>>;
  headerRows?: string[][];
  headerStyles?: Array<Array<ExcelCellStyle | undefined>>;
  additionalSheets?: Omit<BuildExcelXlsxOptions<T>, 'additionalSheets'>[];
  headerMerges?: {r:number;c:number;rows:number;cols:number}[];
  worksheetName?: string;
}

const EXCEL_COLUMN_WIDTH_MAX = 255;
const EXCEL_COLUMN_WIDTH_MIN = 1;

// 先清除真实空字符，再做长度限制和 OOXML 转义，保留用户输入的字面文本。
function removeExcelNulls(text: string) {
  return text.replaceAll('\u0000', '');
}

export function escapeExcelXmlValue(value: any) {
  let xmlText = '';
  const input = removeExcelNulls(String(value ?? ''));

  // 保留回车和看似 OOXML 转义的原始文本，避免 Excel 回读时改变内容。
  for (let index = 0; index < input.length;) {
    const character = String.fromCodePoint(input.codePointAt(index) ?? 0);
    const codePoint = character.codePointAt(0) ?? 0;

    if (character === '_' && /^_x[0-9a-f]{4}_/i.test(input.slice(index, index + 7))) {
      xmlText += '_x005F_';
    } else if (codePoint === 13 || (codePoint < 32 && codePoint !== 9 && codePoint !== 10)
      || codePoint === 65_534 || codePoint === 65_535) {
      xmlText += `_x${codePoint.toString(16).toUpperCase().padStart(4, '0')}_`;
    } else if (
      codePoint === 9 ||
      codePoint === 10 ||
      (codePoint >= 32 &&
        (codePoint < 55_296 || codePoint > 57_343) &&
        (codePoint & 65_535) < 65_534)
    ) {
      xmlText += character;
    }
    index += character.length;
  }

  return xmlText
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function getSafeWorksheetName(name?: string) {
  const safeName = removeExcelNulls(String(name || 'Sheet1'))
    .replaceAll(/[\\/?*[\]:]/g, '')
    .slice(0, 31)
    .trim();

  return safeName || 'Sheet1';
}

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ZIP32_LIMIT = 4_294_967_295;
const XLSX_COLUMN_LIMIT = 16_384;

// OOXML 列宽按字符计数，不使用旧版 SpreadsheetML 的点数换算。
export function getXlsxColumnWidth(value: unknown) {
  const width = Number(value);

  return Number.isFinite(width) &&
    width >= EXCEL_COLUMN_WIDTH_MIN &&
    width <= EXCEL_COLUMN_WIDTH_MAX
    ? width
    : undefined;
}

function getXlsxColumnName(index: number) {
  let column = index + 1;
  let name = '';

  while (column > 0) {
    column -= 1;
    name = String.fromCodePoint(65 + (column % 26)) + name;
    column = Math.floor(column / 26);
  }

  return name;
}

// ZIP STORE 条目必须有真实 CRC32；导入测试夹具的零 CRC 不能用于 Excel 成品。
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;

  for (let bit = 0; bit < 8; bit += 1) {
    value = (value >>> 1) ^ (value & 1 ? 3_988_292_384 : 0);
  }

  return value >>> 0;
});

function getCrc32(bytes: Uint8Array) {
  let crc = 4_294_967_295;

  for (const byte of bytes) {
    crc = (crcTable[(crc ^ byte) & 255] ?? 0) ^ (crc >>> 8);
  }

  return (crc ^ 4_294_967_295) >>> 0;
}

function zipStoredXml(entries: Array<[string, string]>) {
  const encoder = new TextEncoder();
  const files = entries.map(([name, xml]) => {
    const nameBytes = encoder.encode(name);
    const content = encoder.encode(xml);

    return { nameBytes, content, crc: getCrc32(content) };
  });
  const localSize = files.reduce(
    (total, file) => total + 30 + file.nameBytes.length + file.content.length,
    0,
  );
  const directorySize = files.reduce(
    (total, file) => total + 46 + file.nameBytes.length,
    0,
  );
  const totalSize = localSize + directorySize + 22;

  if (
    files.length > 65_535 ||
    files.some((file) => file.content.length > ZIP32_LIMIT) ||
    totalSize > ZIP32_LIMIT
  ) {
    throw new Error('导出文件超过 XLSX 格式大小限制');
  }

  const archive = new Uint8Array(totalSize);
  const view = new DataView(archive.buffer);
  const write16 = (offset: number, value: number) =>
    view.setUint16(offset, value, true);
  const write32 = (offset: number, value: number) =>
    view.setUint32(offset, value, true);
  const localOffsets: number[] = [];
  let offset = 0;

  // 本地条目头、文件名与 XML 内容连续写入。
  for (const file of files) {
    localOffsets.push(offset);
    write32(offset, 67_324_752);
    write16(offset + 4, 20);
    write16(offset + 6, 2048);
    write32(offset + 14, file.crc);
    write32(offset + 18, file.content.length);
    write32(offset + 22, file.content.length);
    write16(offset + 26, file.nameBytes.length);
    archive.set(file.nameBytes, offset + 30);
    archive.set(file.content, offset + 30 + file.nameBytes.length);
    offset += 30 + file.nameBytes.length + file.content.length;
  }

  // 中央目录重复记录 CRC、长度和本地头偏移，供 Excel 校验与定位。
  for (const [index, file] of files.entries()) {
    write32(offset, 33_639_248);
    write16(offset + 4, 20);
    write16(offset + 6, 20);
    write16(offset + 8, 2048);
    write32(offset + 16, file.crc);
    write32(offset + 20, file.content.length);
    write32(offset + 24, file.content.length);
    write16(offset + 28, file.nameBytes.length);
    write32(offset + 42, localOffsets[index] ?? 0);
    archive.set(file.nameBytes, offset + 46);
    offset += 46 + file.nameBytes.length;
  }

  // EOCD 标明目录大小、位置和条目数；ZIP32 不使用数据描述符。
  write32(offset, 101_010_256);
  write16(offset + 8, files.length);
  write16(offset + 10, files.length);
  write32(offset + 12, directorySize);
  write32(offset + 16, localSize);

  return archive;
}

export interface ExcelCellStyle {
  color?:string; background?:string; bold?:boolean; icon?:string; bar?:number; fill?:string;
}

// 每种颜色、字体与填充只登记一次。数据条固定在导出时的比例，保留单元格文本精度。
function excelStyles() {
  const fonts=['<font><sz val="11"/><name val="Calibri"/></font>'];
  const fills=['<fill><patternFill patternType="none"/></fill>','<fill><patternFill patternType="gray125"/></fill>'];
  const xfs=['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const indexes=new Map<string,number>();
  function register(list:string[],xml:string) {
    const old=indexes.get(xml);
    if(old!==undefined)return old;
    if(list.length>=60000)throw new Error('工作簿样式过多，请减少条件格式');
    indexes.set(xml,list.length);
    return list.push(xml)-1;
  }
  function rgb(color?:string) {
    if(!color)return '';
    if(!/^#[0-9a-f]{6}$/i.test(color))throw new Error('颜色格式无效');
    return 'FF'+color.slice(1).toUpperCase();
  }
  function attr(p?:ExcelCellStyle) {
    if(!p)return '';
    const text=rgb(p.color),bg=rgb(p.background),bar=rgb(p.fill);
    const font=text||p.bold?register(fonts,`<font>${p.bold?'<b/>':''}<sz val="11"/>${text?'<color rgb="'+text+'"/>':''}<name val="Calibri"/></font>`):0;
    let fill=0;
    if(bg||bar) {
      const ratio=Math.min(100,Math.max(0,Math.round(p.bar??0)))/100;
      const color=bar && ratio===1?bar:bg;
      const stop=(pos:number,c:string)=>`<stop position="${pos}"><color rgb="${c}"/></stop>`;
      const content=bar && ratio>0 && ratio<1 ?
        `<gradientFill degree="0">${stop(0,bar)}${stop(ratio,bar)}${stop(ratio+0.0001,bg||'FFFFFFFF')}${stop(1,bg||'FFFFFFFF')}</gradientFill>` :
        `<patternFill patternType="solid"><fgColor rgb="${color||'FFFFFFFF'}"/><bgColor indexed="64"/></patternFill>`;
      fill=register(fills,`<fill>${content}</fill>`);
    }
    return ' s="'+register(xfs,`<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyFont="1" applyFill="1"/>`)+'"';
  }
  function xml(){
    const group=(key:string,items:string[])=>`<${key} count="${items.length}">${items.join('')}</${key}>`;
    return `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${group('fonts',fonts)}${group('fills',fills)}<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${group('cellXfs',xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
  return {attr,xml};
}

// 单元格统一使用 inlineStr，避免证照号、长编号及公式样式文本被 Excel 改写。
function buildWorksheet<T extends Record<string, any>>({
  fields,
  formatCellValue,
  getFieldHeader,
  getFieldWidth,
  records,
  cellStyles, headerStyles, headerRows, headerMerges = [],
}: BuildExcelXlsxOptions<T>, styles: ReturnType<typeof excelStyles>) {
  if (fields.length > XLSX_COLUMN_LIMIT) {
    throw new Error('导出字段数超过 XLSX 工作表上限');
  }

  const columns = fields
    .map((field, index) => {
      const width = getXlsxColumnWidth(getFieldWidth?.(field));

      return width === undefined
        ? ''
        : `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
    })
    .join('');

  const cell = (columnIndex: number, rowIndex: number, value: any, paint?:ExcelCellStyle) =>
    `<c r="${getXlsxColumnName(columnIndex)}${rowIndex}"${styles.attr(paint)} t="inlineStr"><is><t xml:space="preserve">${escapeExcelXmlValue(paint?.icon?paint.icon+" "+String(value??""):value)}</t></is></c>`;
  const labels = headerRows ?? [fields.map(field=>getFieldHeader(field))];
  if (!labels.length || labels.some(row=>row.length!==fields.length) || labels.length+records.length>1048576)
    throw new Error('导出表头宽度或工作表行数不合法');
  const occupied = new Set<string>();
  const merges = headerMerges.map(({r,c,rows,cols})=>{
    if (![r,c,rows,cols].every(Number.isInteger) || r<0 || c<0 || rows<1 || cols<1 ||
        r+rows>labels.length || c+cols>fields.length || rows*cols<2) throw new Error('导出表头合并范围不合法');
    for(let i=r;i<r+rows;i++) for(let j=c;j<c+cols;j++) {
      const id=[i,j].join();
      if(occupied.has(id)) throw new Error('导出表头合并范围重叠');
      occupied.add(id);
    }
    return `<mergeCell ref="${getXlsxColumnName(c)}${r+1}:${getXlsxColumnName(c+cols-1)}${r+rows}"/>`;
  });
  for(const {r,c} of headerMerges) occupied.delete([r,c].join());
  const header = labels.map((row,r)=>`<row r="${r+1}">${row.map((value,c)=>
    occupied.has([r,c].join())?'':cell(c,r+1,value,headerStyles?.[r]?.[c])).join('')}</row>`).join('');
  const mergeXml = merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : '';
  const rows = records
    .map(
      (record, recordIndex) =>
        `<row r="${recordIndex + labels.length + 1}">${fields
          .map((field, index) =>
            cell(index, recordIndex + labels.length + 1, formatCellValue(field, record),cellStyles?.[recordIndex]?.[index]),
          )
          .join('')}</row>`,
    )
    .join('');
  const worksheet = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${columns ? `<cols>${columns}</cols>` : ''}<sheetData>${header}${rows}</sheetData>${mergeXml}</worksheet>`;

  return worksheet;
}

// 工作簿共用样式表；每张表独立验证行列、合并范围和文本编码。
export function buildExcelXlsx<T extends Record<string, any>>(options: BuildExcelXlsxOptions<T>) {
  const list = [options, ...(options.additionalSheets ?? [])];
  if (list.length > 100) throw new Error('工作表不能超过 100 张');
  const styles = excelStyles();
  const styled = list.some(item => item.cellStyles || item.headerStyles);
  const names = new Set<string>();
  const sheets = list.map((item, i) => {
    const name = getSafeWorksheetName(item.worksheetName).replace(/^'+|'+$/g, '').replace(/[\uD800-\uDFFF]$/u, '') || 'Sheet';
    if (names.has(name.toUpperCase())) throw new Error('工作表名称重复');
    names.add(name.toUpperCase());
    return { id: i + 1, name: escapeExcelXmlValue(name), content: buildWorksheet(item, styles) };
  });
  const types = sheets.map(s => `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  const tabs = sheets.map(s => `<sheet name="${s.name}" sheetId="${s.id}" r:id="rId${s.id}"/>`).join('');
  const links = sheets.map(s => `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`).join('');
  const styleLink = styled ? `<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` : '';
  return zipStoredXml([
    [
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${types}${styled?'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>':''}</Types>`,
    ],
    [
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tabs}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links}${styleLink}</Relationships>`,
    ],
    ...(styled ? [['xl/styles.xml',styles.xml()] as [string,string]] : []),
    ...sheets.map(s => [`xl/worksheets/sheet${s.id}.xml`, s.content] as [string,string]),
  ]);
}

export function downloadExcelXlsx(bytes: Uint8Array, fileName: string) {
  const content = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([content], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
