import { decimal } from '../report-view/report-number-format';

export const sheetKinds = {
  TEXT: '文字',
  FIELD: '字段',
  ADD: '相加',
  SUB: '相减',
  MUL: '相乘',
  DIV: '相除',
  RATE: '比率',
};
export const sheetStyles = {
  TITLE: '表头',
  TEXT: '正文',
  TOTAL: '合计',
  VALUE: '数值',
};
export interface SheetCell {
  id: string;
  span: number;
  style: keyof typeof sheetStyles;
  kind: keyof typeof sheetKinds;
  field?: string;
  text?: string;
  left?: string;
  right?: string;
}
export type Sheet = SheetCell[][];

// 计算只引用已经出现的单元格，前后端共同限制区域大小。
export function sheetError(rows: Sheet, fields: string[]) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 64)
    return '请设置 1 至 64 行';
  const ids = new Set<string>();
  let width = 0;
  for (const [i, row] of rows.entries()) {
    if (!Array.isArray(row) || !row.length || row.length > 24)
      return '请设置 1 至 24 列';
    let columns = 0;
    for (const cell of row) {
      if (
        !cell ||
        typeof cell.id !== 'string' ||
        !/^[a-z]\w{0,63}$/i.test(cell.id) ||
        ids.has(cell.id) ||
        ids.size >= 256 ||
        !Number.isInteger(cell.span) ||
        cell.span < 1 ||
        cell.span > 24 ||
        !Object.hasOwn(sheetStyles, cell.style) ||
        !Object.hasOwn(sheetKinds, cell.kind)
      )
        return '请核对单元格标识、样式和宽度，最多 256 个单元格';
      if (
        cell.kind === 'TEXT'
          ? typeof cell.text !== 'string' || cell.text.length > 128
          : cell.kind === 'FIELD'
            ? !fields.includes(cell.field ?? '')
            : !ids.has(cell.left ?? '') || !ids.has(cell.right ?? '')
      )
        return cell.id + ' 请检查文字、展示字段或之前的单元格';
      columns += cell.span;
      ids.add(cell.id);
    }
    width ||= columns;
    if (width !== columns || columns > 24)
      return '第 ' + (i + 1) + ' 行与表头宽度不一致或超出 24 列';
  }
}

// 使用十进制定点数，十二位小数四舍五入，不使用浮点运算或执行用户代码。
const unit = 10n ** 12n;
function divide(a: bigint, b: bigint) {
  const x = a < 0n ? -a : a,
    y = b < 0n ? -b : b;
  return a < 0n !== b < 0n ? -((x + y / 2n) / y) : (x + y / 2n) / y;
}
function amount(raw: unknown) {
  const text = decimal(raw);
  if (!text) return;
  const [whole, part = ''] = text.replace(/^[+-]/, '').split('.');
  return (
    divide(BigInt(whole + part) * unit, 10n ** BigInt(part.length)) *
    (text.startsWith('-') ? -1n : 1n)
  );
}
function display(v: bigint) {
  const text = String(v < 0n ? -v : v).padStart(13, '0');
  const fraction = text.slice(-12).replace(/0+$/, '');
  return (
    (v < 0n ? '-' : '') + text.slice(0, -12) + (fraction ? '.' + fraction : '')
  );
}

// 每个授权结果行独立展开。空值、非数值和零分母不产生虚假的零。
export function sheetValues(sheet: Sheet, fields: string[], row: unknown[]) {
  const values = new Map<string, bigint>();
  return sheet.map((line) =>
    line.map((c) => {
      if (c.kind === 'TEXT') return c.text ?? '';
      if (c.kind === 'FIELD') {
        const raw = row[fields.indexOf(c.field!)];
        const n = amount(raw);
        if (n !== undefined) values.set(c.id, n);
        return raw == null ? '' : String(raw);
      }
      const a = values.get(c.left!),
        b = values.get(c.right!);
      if (a === undefined || b === undefined) return '';
      const v =
        c.kind === 'ADD'
          ? a + b
          : c.kind === 'SUB'
            ? a - b
            : c.kind === 'MUL'
              ? divide(a * b, unit)
              : b === 0n
                ? undefined
                : divide(a * unit, b);
      if (v === undefined || String(v).length > 384) return '';
      values.set(c.id, v);
      return c.kind === 'RATE'
        ? display(divide(v * 10000n, unit) * (unit / 100n)) + '%'
        : display(v);
    }),
  );
}

// 打印与 Excel 只读取已通过该次操作授权并被用户选中的列。缺失依赖时禁止计算。
type GridCell = {
  text: string;
  span: number;
  bold: boolean;
  fixed?: boolean;
  style?: SheetCell['style'];
};

export function sheetPaint(cell: GridCell) {
  if (cell.style === 'TITLE')
    return { bold: true, color: '#233b69', background: '#e5ebf3' };
  if (cell.style === 'TOTAL')
    return { bold: true, color: '#125539', background: '#e4f5ec' };
  if (cell.style === 'VALUE') return { color: '#173e81' };
}

// 不重排授权结果，连续相同的分组值构成一区。分组列同样必须经当次列选择授权。
export function sheetGroups(
  groupBy: string | undefined,
  ids: string[],
  indices: number[],
  rows: unknown[][],
  limit: number,
) {
  if (!groupBy || !rows.length) return [0];
  const index = ids.indexOf(groupBy);
  if (index < 0 || !indices.includes(index))
    throw Error('分组列未选择或受限，请重新选择');
  const starts = [0];
  for (let i = 1; i < rows.length; i++) {
    if (!Object.is(rows[i]![index], rows[i - 1]![index])) {
      if (starts.length >= limit)
        throw Error(
          '连续分组超过 ' + limit + ' 组，请按分组字段排序或缩小筛选范围',
        );
      starts.push(i);
    }
  }
  return starts;
}

export function sheetGrid(
  sheet: Sheet,
  ids: string[],
  indices: number[],
  rows: unknown[][],
) {
  const allowed = indices.map((i) => ids[i] ?? '');
  if (sheetError(sheet, allowed))
    throw new Error('自由格式区域依赖未选择或受限的列');
  const width = sheet[0]!.reduce((sum, cell) => sum + cell.span, 0);
  if (rows.length * width * sheet.length > 600000)
    throw new Error('自由格式区域超过 60 万格，请缩小范围');
  const merges: { r: number; c: number; rows: number; cols: number }[] = [];
  const lines: GridCell[][] = [];
  let length = 0;
  for (const row of rows) {
    const values = sheetValues(
      sheet,
      allowed,
      indices.map((i) => row[i]),
    );
    sheet.forEach((cells, i) => {
      const line: GridCell[] = [];
      cells.forEach((cell, j) => {
        const text = values[i]![j]!;
        length += text.length;
        if (length > 12000000)
          throw new Error('自由格式区域文字过多，请缩小范围');
        if (cell.span > 1)
          merges.push({
            r: lines.length,
            c: line.length,
            rows: 1,
            cols: cell.span,
          });
        line.push({
          text,
          span: cell.span,
          fixed: cell.kind === 'TEXT',
          style: cell.style,
          bold: cell.style === 'TOTAL' || cell.style === 'TITLE',
        });
        for (let n = 1; n < cell.span; n++)
          line.push({ text: '', span: 0, bold: false });
      });
      lines.push(line);
    });
  }
  return { width, lines, merges };
}
