import { buildExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';

import { sheetWorkbook } from './printing/sheet-workbook';
import type { Sheet } from '../report-center/report-sheet';
import type { PrintOptions } from './printing/print-types';
import type { Paint } from '../report-center/report-formats';
const cellStyles: Paint[][] = [];
const sheetRows: unknown[][] = [];
const sheetCells:Record<string,string>[]=[];
const records: Record<string, string>[] = [];
let cells = 0,
  characters = 0;
function checked(value: string) {
  if (value.length > 32767 || /[\uD800-\uDFFF]/u.test(value))
    throw new Error('无法写入 Excel 的单元格');
  for (const char of value)
    if (((char.codePointAt(0) ?? 0) & 65535) >= 65534)
      throw new Error('字符无效');
  characters += value.length;
  if (++cells > 600000 || characters > 12000000) throw new Error('文件过大');
  return value;
}
self.onmessage = (
  event: MessageEvent<{
    sheetRows?: unknown[][];
    sheetCells?: Record<string,string>[];
    ids?: string[];
    sheet?: Sheet;
    printOptions?: PrintOptions;
    rows?: string[][];
    paints?: Paint[][];
    title: string;
    columns: string[];
  }>,
) => {
  try {
    const { rows, title, columns } = event.data;
    if (event.data.sheetRows) {
      if(event.data.sheetCells){
        if(event.data.sheetCells.length!==event.data.sheetRows.length)throw Error('数据库单元格与表格行数不一致');
        for(const item of event.data.sheetCells){
          for(const value of Object.values(item))checked(value);
          sheetCells.push(item);
        }
      }
      for (const row of event.data.sheetRows) {
        for (const value of row) checked(String(value ?? ''));
        sheetRows.push(row);
      }
      self.postMessage({ accepted: sheetRows.length });
      return;
    }
    if (event.data.sheet) {
      const ids = event.data.ids;
      if (
        !ids?.length ||
        ids.some((id) => !id) ||
        sheetRows.some((row) => row.length !== ids.length)
      )
        throw Error('缺失导出列');
      cells = 0;
      characters = 0;
      const bytes = buildExcelXlsx(
        sheetWorkbook(
          event.data.sheet,
          ids,
          ids.map((_, i) => i),
          sheetRows,
          title,
          event.data.printOptions,
          checked,
          sheetCells.length?sheetCells:undefined,
        ),
      );
      sheetRows.length = 0;
      sheetCells.length = 0;
      self.postMessage({ bytes }, { transfer: [bytes.buffer] });
      return;
    }
    if (rows) {
      if (event.data.paints) cellStyles.push(...event.data.paints);
      for (const row of rows)
        records.push(
          Object.fromEntries(row.map((value, i) => ['c' + i, checked(value)])),
        );
      self.postMessage({ accepted: records.length });
      return;
    }
    const bytes = buildExcelXlsx({
      fields: columns.map((label, i) => ({
        key: 'c' + i,
        label,
        type: 'text' as const,
      })),
      records,
      cellStyles: cellStyles.length ? cellStyles : undefined,
      worksheetName: title,
      getFieldHeader: (f) => checked(String(f.label ?? '')),
      formatCellValue: (f, row) => row[f.key] ?? '',
    });
    self.postMessage({ bytes }, { transfer: [bytes.buffer] });
    records.length = 0;
    cellStyles.length = 0;
  } catch {
    self.postMessage({ failed: true });
  }
};
