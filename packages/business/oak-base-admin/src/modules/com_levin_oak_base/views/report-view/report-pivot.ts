import { evaluateFormats,type FormatRule,type Paint } from '../report-center/report-formats';
import type {
  PivotAxes,
  PivotOptions,
} from '../../api/report-definition-management-service';
import type { ReportNumberFormat } from './report-number-format';
import { decimal, formatReportNumber } from './report-number-format';

export interface PivotData extends PivotOptions {
  metricSorted?: boolean;
  rowCount: number;
  columnCount: number;
  levels: { axes: number[]; values: unknown[][] }[];
}
export function defaultAxes(data: PivotData, titles: string[]): PivotAxes {
  const ids = titles.map((_, i) => String(i));
  const end = data.rowCount + data.columnCount;
  return {
    rowIds: ids.slice(0, data.rowCount),
    columnIds: ids.slice(data.rowCount, end),
    metricIds: ids.slice(end),
  };
}
const key = (path: unknown[]) => JSON.stringify(path);
const collator = new Intl.Collator('zh-CN', { numeric: true });
function entries(
  paths: unknown[][],
  depth: number,
  sub: boolean,
  total: boolean,
  desc: boolean,
  start: boolean,
  closed: Set<string>,
  side: string,
  ranks?: (prefix: unknown[]) => number | undefined,
) {
  const list: unknown[][] = [];
  function visit(prefix: unknown[], items: unknown[][]) {
    const n = prefix.length;
    const show = n === depth || (n === 0 ? total : sub);
    if (show && start) list.push(prefix);
    if (n < depth && !(n && sub && closed.has(side + key(prefix)))) {
      const groups = new Map<unknown, unknown[][]>();
      for (const path of items) {
        if (!groups.has(path[n])) groups.set(path[n], []);
        groups.get(path[n])!.push(path);
      }
      const sorted = [...groups.keys()].sort(
        (a, b) => {
          const left = ranks?.([...prefix, a]), right = ranks?.([...prefix, b]);
          return left !== undefined && right !== undefined ? left - right
            : (desc ? -1 : 1) * collator.compare(String(a ?? ''), String(b ?? ''));
        },
      );
      for (const value of sorted) visit([...prefix, value], groups.get(value)!);
    }
    if (show && !start) list.push(prefix);
  }
  visit([], paths);
  return list;
}
// 十进制字符串按显示精度四舍五入，不用浮点数重新汇总。
function rounded(value: unknown, digits?: number) {
  if (digits == null) return value;
  const text = decimal(value);
  if (!text) return value;
  const [whole, fraction = ''] = text.replace(/^[+-]/, '').split('.');
  const scaled =
    BigInt(whole! + fraction.padEnd(digits, '0').slice(0, digits)) +
    ((fraction[digits] ?? '0') >= '5' ? 1n : 0n);
  const raw = String(scaled).padStart(digits + 1, '0');
  return (
    (scaled && text.startsWith('-') ? '-' : '') +
    (digits ? raw.slice(0, -digits) + '.' + raw.slice(-digits) : raw)
  );
}
export function pivotGrid(
  data: PivotData,
  titles: string[],
  formats: ReportNumberFormat[] | undefined,
  axes = defaultAxes(data, titles),
  closed = new Set<string>(),
  rules?:FormatRule[],outputIds?:string[]|null,
) {
  const rows = axes.rowIds.map(Number),
    cols = axes.columnIds.map(Number),
    metrics = axes.metricIds.map(Number);
  const dims = [...rows, ...cols],
    count = data.rowCount + data.columnCount;
  const invalid = () => new Error('交叉表字段或汇总层级已变化，请刷新报表');
  if (
    !rows.length ||
    !metrics.length ||
    new Set([...dims, ...metrics]).size !== dims.length + metrics.length ||
    dims.some((i) => !Number.isInteger(i) || i < 0 || i >= count) ||
    metrics.some(
      (i) => !Number.isInteger(i) || i < count || i >= titles.length,
    ) ||
    (!data.interactive &&
      JSON.stringify(axes) !== JSON.stringify(defaultAxes(data, titles)))
  )
    throw invalid();
  const index = new Map<string, Map<string, unknown[]>>();
  for (const level of data.levels) {
    const values = new Map<string, unknown[]>();
    for (const record of level.values) {
      if (record.length !== level.axes.length + titles.length - count)
        throw invalid();
      values.set(
        key(record.slice(0, level.axes.length)),
        record.slice(level.axes.length),
      );
    }
    index.set(level.axes.join(), values);
  }
  const order = [...dims].sort((a, b) => a - b);
  const source = data.levels.find(
    (level) => level.axes.join() === order.join(),
  );
  if (!source) throw invalid();
  function paths(ids: number[]) {
    return source!.values.map((record) =>
      ids.map((id) => record[order.indexOf(id)]),
    );
  }
  // 服务端已对每个完整汇总层级排序；按其序号组织分组，不在浏览器重算指标。
  function serverRanks(ids: number[]) {
    if (!data.metricSorted) return undefined;
    const ranks = new Map<string, number>();
    for (let depth = 1; depth <= ids.length; depth++) {
      const prefixIds = ids.slice(0, depth), canonical = [...prefixIds].sort((a, b) => a - b);
      const level = data.levels.find((candidate) => candidate.axes.join() === canonical.join());
      level?.values.forEach((row, index) => ranks.set(key(prefixIds.map((id) => row[canonical.indexOf(id)])), index));
    }
    return (prefix: unknown[]) => ranks.get(key(prefix));
  }
  const first = data.position === 'START';
  const rowPaths = entries(
    paths(rows),
    rows.length,
    data.rowSubtotals,
    data.rowTotal,
    data.rowSort === 'DESC',
    first,
    closed,
    'r',
    serverRanks(rows),
  );
  const colPaths = entries(
    paths(cols),
    cols.length,
    data.columnSubtotals,
    data.columnTotal,
    data.columnSort === 'DESC',
    first,
    closed,
    'c',
    serverRanks(cols),
  );
  const width = colPaths.length * metrics.length;
  if (width > 160 || rowPaths.length > 2000 || width * rowPaths.length > 50000)
    throw new Error('交叉表过大，请缩小筛选范围或减少行列维度');
  const label = (path: unknown[], n: number) =>
    n < path.length
      ? String(path[n] ?? data.emptyText)
      : n === path.length
        ? n
          ? data.subtotalLabel
          : data.totalLabel
        : '';
  const headers = Array.from({ length: cols.length + 1 }, (_, n) => [
    ...rows.map((i) => (n ? '' : titles[i]!)),
    ...colPaths.flatMap((path) =>
      metrics.map((i) => (n === cols.length ? titles[i]! : label(path, n))),
    ),
  ]);
  const merges: { r: number; c: number; rows: number; cols: number }[] = [];
  if (cols.length)
    rows.forEach((_, c) =>
      merges.push({ r: 0, c, rows: headers.length, cols: 1 }),
    );
  cols.forEach((_, r) => {
    for (let i = 0; i < colPaths.length; ) {
      let end = i + 1;
      const prefix = key(colPaths[i]!.slice(0, r + 1));
      while (
        end < colPaths.length &&
        key(colPaths[end]!.slice(0, r + 1)) === prefix
      )
        end++;
      const span = (end - i) * metrics.length;
      if (span > 1)
        merges.push({
          r,
          c: rows.length + i * metrics.length,
          rows: 1,
          cols: span,
        });
      i = end;
    }
  });
  const paints:Paint[][]=rowPaths.map(()=>[]);
  const populated=new Set<number>();
  const body = rowPaths.map((row,r) => [
    ...rows.map((_, n) => label(row, n)),
    ...colPaths.flatMap((col,c) => {
      const ids = [...rows.slice(0, row.length), ...cols.slice(0, col.length)];
      const tuple = [...row, ...col];
      const sorted = [...ids].sort((a, b) => a - b);
      const level = index.get(sorted.join());
      if (!level) throw invalid();
      const vector = level.get(key(sorted.map((id) => tuple[ids.indexOf(id)])));
      if(rules?.length && vector) {
        const values=Array<unknown>(titles.length);
        ids.forEach((id,i)=>{values[id]=tuple[i]});
        metrics.forEach(i=>{values[i]=vector[i-count]});
        const scope=!row.length || (cols.length && !col.length)?'TOTAL':row.length<rows.length||col.length<cols.length?'SUBTOTAL':'DETAIL';
        const styles=evaluateFormats(rules,outputIds,values,scope);
        rows.forEach((id,i)=>{if(styles[id])paints[r]![i]??=styles[id]!;});
        metrics.forEach((id,k)=>{if(styles[id])paints[r]![rows.length+c*metrics.length+k]=styles[id]!;});
      }
      return metrics.map((i,k) => {
        const value = vector?.[i - count];
        if(value!=null)populated.add(r*width+c*metrics.length+k);
        return value == null
          ? data.emptyText
          : formatReportNumber(rounded(value, data.digits), formats?.[i]).text;
      });
    }),
  ]);
  function point(r:number,c:number,needed:number[]) {
    const offset=c-rows.length;
    if(!needed.length || offset<0 || !populated.has(r*width+offset))return;
    const row=rowPaths[r]!,col=colPaths[Math.floor(offset/metrics.length)]!;
    const values=Array<unknown>(titles.length);
    row.forEach((value,i)=>{values[rows[i]!]=value;});
    col.forEach((value,i)=>{values[cols[i]!]=value;});
    if(needed.every(i=>i>=0 && values[i]!=null && String(values[i]).trim()))return values;
  }
  return { headers, merges, body, rowPaths, colPaths,paints,point };
}
