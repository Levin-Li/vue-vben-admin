export const sheetKinds = {
  TEXT: '文字',
  FIELD: '字段',
  COLUMN_SUM: '跨区域列合计',
  ROW_VALUE: '指定区域值',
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
  row?: number;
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
  const depths=new Map<string,number>();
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
          : ['FIELD', 'COLUMN_SUM', 'ROW_VALUE'].includes(cell.kind)
            ? !fields.includes(cell.field ?? '') ||
              (cell.kind === 'ROW_VALUE' &&
                (!Number.isInteger(cell.row) ||
                  cell.row! < 1 ||
                  cell.row! > 100000))
            : !ids.has(cell.left ?? '') || !ids.has(cell.right ?? '')
      )
        return cell.id + ' 请检查文字、展示字段或之前的单元格';
      const depth=cell.left&&cell.right?Math.max(depths.get(cell.left)??0,depths.get(cell.right)??0)+1:0;
      if(depth>32)return '套打计算引用超过 32 层，请拆分计算';
      depths.set(cell.id,depth);
      columns += cell.span;
      ids.add(cell.id);
    }
    width ||= columns;
    if (width !== columns || columns > 24)
      return '第 ' + (i + 1) + ' 行与表头宽度不一致或超出 24 列';
  }
}

export type DatabaseCells = Record<string,string>;
export const crossRegion = (sheet: Sheet) =>
  sheet.some((line) =>
    line.some((c) => c.kind === 'COLUMN_SUM' || c.kind === 'ROW_VALUE'),
  );

// 套打单元格按行优先位置引用数据库返回的精确字符串，不从当页明细推导合计。
export function sheetValues(
  sheet: Sheet,
  fields: string[],
  row: unknown[],
  cells?: DatabaseCells,
) {
  let index=0;
  return sheet.map(line=>line.map(cell=>{
    const key='s'+index++;
    if(cell.kind==='TEXT')return cell.text??'';
    if(cell.kind==='FIELD')return String(row[fields.indexOf(cell.field!)]??'');
    const value=cells?.[key];
    if(typeof value!=='string')throw new Error('缺少数据库计算的单元格，请重新预览或检查报表版本');
    return value;
  }));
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
  cells?:DatabaseCells[],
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
  if(cells && cells.length!==rows.length)throw new Error('数据库单元格与表格行数不一致');
  for (const [index,row] of rows.entries()) {
    const values = sheetValues(sheet,allowed,indices.map(i=>row[i]),cells?.[index]);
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
