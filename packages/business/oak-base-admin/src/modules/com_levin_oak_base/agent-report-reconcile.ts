import type { ReportPageDesign } from './api/report-definition-management-service';
import type {
  ReportRuntimePage,
  ReportRuntimeResult,
} from './views/report-view/report-runtime';
import { decimal } from './views/report-view/report-number-format';

// 只核对当前用户真实可见的列。采用整数与小数位分离的十进制运算，避免浮点误差。
function number(value: unknown) {
  const text = decimal(value);
  if (!text) return;
  const [whole, part = ''] = text.split('.');
  return { n: BigInt(whole + part), scale: 10n ** BigInt(part.length) };
}
function rounded(n: bigint, d: bigint) {
  const a = n < 0n ? -n : n,
    b = d < 0n ? -d : d;
  return ((a + b / 2n) / b) * (n < 0n !== d < 0n ? -1n : 1n);
}
export function reconcileMetrics(
  design: ReportPageDesign,
  component: ReportRuntimePage['components'][number],
  result: ReportRuntimeResult,
) {
  const chart = design.components.find((c) => c.id === component.id);
  const dataset = design.datasets.find((d) => d.id === chart?.dataset);
  const links =
    design.metricLinks?.filter((l) => l.dataset === dataset?.id) ?? [];
  if (!links.length || !dataset || !chart) return '';
  if (!result.rows.length) return '无数据，无法核对派生指标';
  if (
    result.pivot ||
    result.hasMore ||
    (result.stats && result.stats.total !== result.rows.length) ||
    chart.chartSelection ||
    chart.combine ||
    dataset.limit ||
    dataset.fields.some((f) => f.analysis?.kind === 'TOP_N')
  )
    return '当前结果不是完整普通表格，未进行全量核对';
  const ids = result.outputFieldIds;
  if (!ids || JSON.stringify(ids) !== JSON.stringify(component.outputFieldIds))
    return '输出列不足，无法核对';
  let checked = 0,
    missing = 0,
    errors = 0;
  for (const link of links) {
    const index = (id: string) => {
      const pos = dataset.fields.findIndex((f) => f.fieldId === id);
      return pos < 0 ? -1 : ids.indexOf('field-' + pos);
    };
    const l = index(link.left),
      r = index(link.right),
      t = index(link.target);
    if ([l, r, t].includes(-1)) {
      missing += result.rows.length;
      continue;
    }
    for (const row of result.rows) {
      const a = number(row[l]),
        b = number(row[r]),
        v = number(row[t]);
      const zero = b?.n === 0n && (link.op === 'DIV' || link.op === 'RATE');
      if (!a || !b || zero) {
        if (row[t] != null) errors++;
        else missing++;
        continue;
      }
      if (!v) {
        errors++;
        continue;
      }
      const x = a.n * b.scale,
        y = b.n * a.scale;
      const den = a.scale * b.scale;
      let valid = false;
      switch (link.op) {
        case 'ADD':
          valid = v.n * den === (x + y) * v.scale;
          break;
        case 'SUB':
          valid = v.n * den === (x - y) * v.scale;
          break;
        case 'MUL':
          valid = v.n * den === a.n * b.n * v.scale;
          break;
        case 'DIV':
          valid = rounded(x * v.scale, y) === v.n;
          break;
        case 'RATE':
          valid = rounded(x * 10000n, y) * v.scale === v.n * 100n;
          break;
      }
      if (valid) checked++;
      else errors++;
    }
  }
  if (errors)
    throw Error('派生指标与基础列不符，请检查汇总方式、精度和字段绑定');
  return (
    '派生公式已核对 ' +
    checked +
    ' 项，未核对 ' +
    missing +
    ' 项（空值、零分母或缺列）'
  );
}
