import type { BuildExcelXlsxOptions } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import type { PrintOptions } from './print-types';
import {
  sheetGrid,
  sheetPaint,
  sheetGroups,
  type Sheet,
} from '../../report-center/report-sheet';

// 先检查整个结果再拆分，跨表总量沿用原有单元格和文本上限。
export function sheetWorkbook(
  sheet: Sheet,
  ids: string[],
  indices: number[],
  rows: unknown[][],
  title: string,
  options: PrintOptions | undefined,
  checked: (s: string) => string,
  cells?: Record<string,string>[],
): BuildExcelXlsxOptions<Record<string, string>> {
  const grid = sheetGrid(sheet, ids, indices, rows, cells);
  if (!grid.lines.length) throw Error('没有可导出的数据');
  const group = options?.splitSheets ? options.groupBy : undefined;
  if (
    options?.splitSheets &&
    (!group || options.columns.some((c) => c.id === group && c.blocked))
  )
    throw Error('请核对拆分工作表的分组字段');
  const starts = sheetGroups(group, ids, indices, rows, 100);
  const fields = Array.from({ length: grid.width }, (_, i) => ({
    key: String(i),
    label: '',
    type: 'text' as const,
  }));
  let merge = 0;
  const sheets = starts.map(
    (start, i): BuildExcelXlsxOptions<Record<string, string>> => {
      const from = start * sheet.length;
      const to = (starts[i + 1] ?? rows.length) * sheet.length;
      const lines = grid.lines.slice(from, to);
      const merges = [];
      while (merge < grid.merges.length && grid.merges[merge]!.r < to) {
        const entry = grid.merges[merge++]!;
        merges.push({ ...entry, r: entry.r - from });
      }
      const name = group
        ? String(rows[start]![ids.indexOf(group)] ?? '空值')
        : title;
      return {
        fields,
        worksheetName: group ? i + 1 + '-' + checked(name) : title,
        headerRows: lines.map((row) => row.map((c) => checked(c.text))),
        headerStyles: lines.map((row) => row.map(sheetPaint)),
        headerMerges: merges,
        records: [],
        getFieldHeader: (field) => field.label,
        getFieldWidth: (field) =>
          Math.ceil((options?.columns[Number(field.key)]?.width ?? 120) / 7),
        formatCellValue: () => '',
      };
    },
  );
  return { ...sheets[0]!, additionalSheets: sheets.slice(1) };
}
