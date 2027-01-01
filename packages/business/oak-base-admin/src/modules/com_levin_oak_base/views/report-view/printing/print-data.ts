import { isExtendedPlot } from '../../report-center/report-plot-modes';
import { extendedError } from '../report-chart-validation';
import {
  sheetGrid,
  sheetGroups,
  sheetPaint,
} from '../../report-center/report-sheet';
import { themeColors, themeBackground } from '../visuals/official-themes';
import { resolveChartTheme } from '../visuals/theme';
import { resolveVisualColors, roles, singleItems } from '../visuals/options';
import { printableGraph } from './print-types';
import type { Chart, Job, Part, SourceData, Cell } from './print-types';
import type { ReportLayoutNode } from '../../../api/report-definition-management-service';
import {
  evaluateFormats,
  resolveFormatRules,
  type Paint,
} from '../../report-center/report-formats';
import { formatReportNumber } from '../report-number-format';
import { chartData } from '../report-chart';
import {
  multidimensionalChartData,
  percentageSeries,
} from '../report-multidimensional-chart';
import { defaultAxes, pivotGrid } from '../report-pivot';

function positions(job: Job) {
  const slots = new Map<
    string,
    { left: number; share: number; band: number }
  >();
  function visit(
    node: ReportLayoutNode,
    left: number,
    share: number,
    band: number,
  ): number {
    if (node.type === 'CHART') {
      slots.set(node.componentId, { left, share, band });
      return band + 1;
    }
    if (node.type === 'VERTICAL') {
      for (const child of node.children) band = visit(child, left, share, band);
      return band;
    }
    let end = band;
    const weight = node.children.reduce((n, c) => n + (c.weight || 1), 0);
    for (const child of node.children) {
      const w = ((child.weight || 1) * share) / weight;
      end = Math.max(end, visit(child, left, w, band));
      left += w;
    }
    return end;
  }
  let band = 0;
  for (const node of job.layout ?? []) band = visit(node, 0, 1, band);
  const width = Math.max(
    12,
    ...job.parts.map(({ component: c }) => c.position.x + c.position.width),
  );
  return (item: SourceData, i: number) => {
    const c = item.component;
    if (job.template.layout !== 'ORIGINAL' || job.parts.length === 1)
      return { left: 0, share: 1, band: i };
    return (
      slots.get(c.id) ?? {
        left: c.position.x / width,
        share: c.position.width / width,
        band: c.position.y,
      }
    );
  };
}
function graph(
  item: SourceData,
  indices: number[],
  paints: Paint[][],
  themeColor?: string,
): Chart {
  const { component: c, file, selection } = item;
  if (file.rows.length > 2000)
    throw Error(c.title + ' 超过 2000 个绘图分组，请改用数据表或缩小筛选范围');
  if (item.current && item.total !== file.rows.length)
    throw Error(c.title + ' 需要完整分类，请选择全部结果或只打印数据');
  const visual = themeColor ? { themeColor, ...c.visual } : c.visual;
  if (visual?.kind === 'SINGLE') {
    // 按记录时，两列分别承载名称和数值，任一列被禁印都不应输出图形。
    if (visual.byRow && file.columns.some((_, i) => !indices.includes(i)))
      throw Error(c.title + ' 缺少图形必需的打印列，请选择只打印数据');
    const indicators = singleItems(
      visual,
      file.columns,
      file.rows,
      file.formats,
    )
      .filter(({ index }) => visual.byRow || indices.includes(index))
      .map((entry) => ({
        ...entry,
        gauge: visual.displays?.[entry.index] === 'GAUGE',
      }));
    if (!indicators.length) throw Error(c.title + ' 没有可打印的指标');
    return { indicators };
  }
  if (visual?.kind) {
    // 打印列的拖动排序只影响数据表。图形始终按已授权查询的字段顺序绑定角色。
    const fields = roles(visual);
    if (
      fields.length !== file.columns.length ||
      fields.some((_, i) => !indices.includes(i))
    )
      throw Error(c.title + ' 缺少图形必需的打印列，请选择只打印数据');
    return {
      visual,
      rows: file.rows.map((row) => fields.map((_, i) => row[i])),
      formats: file.formats,
    };
  }
  const kind = c.type as 'BAR' | 'LINE' | 'PIE';
  const count = selection?.dimensions.length ?? 1;
  const dims = Array.from({ length: count }, (_, i) => i);
  const metrics =
    kind === 'PIE' ? [item.pie ?? 1] : indices.filter((i) => i >= count);
  if (
    !metrics.length ||
    [...dims, ...metrics].some((i) => !indices.includes(i))
  )
    throw Error(c.title + ' 缺少图形必需的打印列，请选择只打印数据');
  const stacked = c.plotMode === 'PERCENT';
  if (stacked && metrics.length !== file.columns.length - count)
    throw Error('百分比堆叠需要所有指标，请改为只打印数据');
  const chosen = [...dims, ...metrics],
    titles = chosen.map((i) => file.columns[i]!);
  const rows = file.rows.map((row) => chosen.map((i) => row[i]));
  const multi =
    count > 1 ? multidimensionalChartData(titles, rows, count) : undefined;
  if (multi && 'error' in multi) throw Error(multi.error);
  const data = multi
    ? {
        categories: multi.categories,
        series: multi.series.map((s) => s.values),
      }
    : chartData(kind, titles, rows);
  if ('error' in data) throw Error(c.title + ' 无法完整绘制，请选择数据表');
  if (
    stacked &&
    data.series.some((values) => values.some((v) => v != null && v < 0))
  )
    throw Error('百分比堆叠需要非负指标');
  if (c.plotMode === 'HEATMAP' && metrics.length !== 1)
    throw Error('热力图需要一个指标');
  const shares = stacked
    ? percentageSeries(file.rows, file.cells, count, metrics, multi)
    : undefined;
  if (stacked && !shares) throw Error('缺少数据库占比');
  if ((c.plotMode === 'COMBO' || c.plotMode === 'DUAL') && metrics.length < 2)
    throw Error('柱线组合至少需要两个指标');
  const value = { categories: data.categories, series: shares ?? data.series };
  if (isExtendedPlot(c.plotMode)) {
    const error = extendedError(c.plotMode, value, count);
    if (error) throw Error(error);
  }
  return {
    props: {
      type: kind,
      visual,
      columns: titles,
      formats: file.formats?.length
        ? chosen.map((i) => file.formats[i]!)
        : undefined,
      rows,
      dimensionCount: count,
      plotMode: c.plotMode,
      referenceLine: c.referenceLine,
      pieStyle: c.pieStyle,
      paints: paints.map((row) => chosen.map((i) => row[i]!)),
      cells:
        kind === 'PIE'
          ? file.cells?.map((cell) => ({
              percent1: cell['percent' + metrics[0]] ?? '',
            }))
          : undefined,
    },
    value,
    multi,
  };
}
export function prepare(job: Job): Part[] {
  const slot = positions(job);
  const systemColor = job.systemColor ?? resolveChartTheme();
  const parts: Part[] = [];
  for (const [n, source] of job.parts.entries()) {
    // 在计算条件渐变、组合图色板之前使用同一份系统色，原始查询结果和样式保持不变。
    const original = source.component;
    const theme = original.visual?.chartTheme ?? job.chartTheme;
    const surface = original.background ?? job.chartBackground;
    const c = {
      ...original,
      visual: theme ? {
        ...resolveVisualColors(original.visual ?? {}, systemColor),
        chartTheme: theme, themeColor: themeColors(theme)[0],
        surfaceColor: job.template.background ? (surface ? surface.color : themeBackground(theme)) : '#ffffff',
      } : original.visual ? resolveVisualColors(original.visual,systemColor) : undefined,
      formatRules: resolveFormatRules(original.formatRules, systemColor),
    };
    const item = { ...source, component: c };
    const { file, options } = item;
    const base = {
      title: c.title,
      ...slot(item, n),
      breakBefore: options.breakBefore,
    };
    if (c.type === 'DECORATION') {
      for (const value of c.decoration?.items ?? []) {
        const color = value.color === 'SYSTEM' ? systemColor : value.color;
        parts.push({
          ...base,
          title: value.type === 'TEXT' ? value.value : '',
          titleColor: color,
          chart:
            value.type === 'ICON'
              ? { symbol: value.value, color: color || '#233b69' }
              : undefined,
          image: value.type === 'IMAGE' ? value.value : undefined,
          columns: [],
          headers: [],
          rows: [],
        });
      }
      continue;
    }
    const ids = c.outputFieldIds ?? [];
    const blocked = new Set(
      c.printOptions?.columns.filter((col) => col.blocked).map((col) => col.id),
    );
    if (c.visual?.kind === 'SINGLE') {
      const { displays, byRow } = c.visual;
      if (byRow && ids.length !== 2)
        throw Error(
          c.title + ' 按记录展示必须选择两列，第一列为标题，第二列为数值',
        );
      if (byRow && item.current && item.total !== file.rows.length)
        throw Error(c.title + ' 按记录展示需要完整数据，请选择全部结果');
      if (
        c.outputRestricted ||
        (!byRow && displays && displays.length !== ids.length) ||
        file.columns.length !== ids.length ||
        file.formats.length !== ids.length ||
        file.rows.some((row) => row.length !== ids.length) ||
        (file.outputFieldIds &&
          file.outputFieldIds.some((id, i) => id !== ids[i])) ||
        (file.outputFieldIds && file.outputFieldIds.length !== ids.length)
      )
        throw Error(c.title + ' 指标与授权字段不一致，请重新打开报表');
      if (!byRow)
        ids.forEach((id, i) => {
          if (displays?.[i] === 'HIDDEN') blocked.add(id);
        });
    }
    const columns = options.columns.filter(
      (col) =>
        !col.hidden &&
        !col.blocked &&
        !blocked.has(col.id) &&
        ids.includes(col.id),
    );
    const indices = columns.map((col) => ids.indexOf(col.id));
    if (!indices.length) throw Error(c.title + ' 没有可打印的列');
    const rules = c.formatRules?.filter(
      (rule) =>
        !blocked.has(rule.fieldId) &&
        !rule.tests.some((t) => t.other && blocked.has(t.other)),
    );
    // 将授权列展开为独立区域，正文跨列与分页由打印布局统一处理。
    if (c.sheet) {
      const grid = sheetGrid(c.sheet, ids, indices, file.rows, file.cells);
      const breaks = sheetGroups(options.groupBy, ids, indices, file.rows, 600)
        .slice(1)
        .map((i) => i * c.sheet!.length);
      parts.push({
        ...base,
        breaks,
        overlay: options.overlay,
        title: options.overlay ? '' : base.title,
        headers: [],
        columns: Array.from({ length: grid.width }, (_, i) => ({
          id: 'sheet' + i,
          width: columns[i]?.width ?? 120,
          repeat: false,
          blocked: false,
        })),
        rows: grid.lines.map((line) =>
          line.map((cell) => ({
            ...cell,
            text: options.overlay && cell.fixed ? '' : cell.text,
            paint: options.overlay ? undefined : sheetPaint(cell),
          })),
        ),
      });
      continue;
    }
    if (file.pivot) {
      const axes = item.axes ?? defaultAxes(file.pivot, file.columns);
      if (
        [...axes.columnIds, ...axes.rowIds].some(
          (i) => !indices.includes(Number(i)),
        )
      )
        throw Error(c.title + ' 的分组列不可打印，请检查打印列或取消该组件');
      const grid = pivotGrid(
        file.pivot,
        file.columns,
        file.formats,
        axes,
        new Set(item.current ? item.pivotPage?.closed : []),
        rules,
        ids,
      );
      const dim = axes.rowIds.map(Number);
      const metrics = indices.filter((i) => axes.metricIds.includes(String(i)));
      if (!metrics.length) throw Error(c.title + ' 请选择可打印的指标');
      const source = [...dim, ...grid.colPaths.flatMap(() => metrics)];
      const order = [
        ...dim.map((_, i) => i),
        ...grid.colPaths.flatMap((_, k) =>
          metrics.map(
            (i) =>
              dim.length +
              k * axes.metricIds.length +
              axes.metricIds.indexOf(String(i)),
          ),
        ),
      ];
      const headers: Cell[][] = grid.headers.map((row) =>
        order.map((i) => ({ text: row[i]! })),
      );
      for (const m of grid.merges) {
        const cells = order.flatMap((idx, i) =>
          idx >= m.c && idx < m.c + m.cols ? [i] : [],
        );
        if (!cells.length) continue;
        const first = cells[0]!;
        headers[m.r]![first]!.span = cells.length;
        headers[m.r]![first]!.depth = m.rows;
        for (let j = m.r; j < m.r + m.rows; j++)
          for (const col of cells)
            if (j !== m.r || col !== first) headers[j]![col]!.span = 0;
      }
      const from = item.current ? (item.pivotPage?.start ?? 0) : 0;
      const end = item.current
        ? from + (item.pivotPage?.size ?? 20)
        : grid.body.length;
      parts.push({
        ...base,
        columns: source.map((i, k) => ({
          ...columns[indices.indexOf(i)]!,
          repeat: k < dim.length,
        })),
        headers,
        rows: grid.body.slice(from, end).map((row, r) =>
          order.map((i) => ({
            text: row[i]!,
            paint: grid.paints[r + from]?.[i],
          })),
        ),
        totals: grid.rowPaths
          .slice(from, end)
          .map((p) => p.length < dim.length),
      });
      continue;
    }
    const paints = file.rows.map((row) => evaluateFormats(rules, ids, row));
    // 旧版单指标以文字排版，保留数据条件命中的颜色，其余使用手选色或主题色。
    if (c.type === 'METRIC' && paints[0]) {
      const first = indices[0]!;
      const paint = paints[0][first];
      paints[0][first] = {
        ...paint,
        color: paint?.color || c.visual?.color || c.visual?.themeColor || job.themeColor,
      };
    }
    const chart =
      printableGraph(c) && options.mode !== 'DATA' && file.rows.length
        ? graph(item, indices, paints, job.themeColor)
        : undefined;
    const table = !chart || options.mode !== 'CHART';
    const hiddenRows =
      c.visual?.kind === 'SINGLE' && c.visual.byRow
        ? c.visual.displays
        : undefined;
    const rows = table
      ? file.rows.map((row, r) =>
          indices.map((i) => ({
            text: formatReportNumber(row[i], file.formats?.[i]).text,
            paint: paints[r]?.[i],
          })),
        )
      : [];
    parts.push({
      ...base,
      columns: table ? columns : [],
      headers: table ? [indices.map((i) => ({ text: file.columns[i]! }))] : [],
      rows: hiddenRows
        ? rows.filter((_, i) => hiddenRows[i] !== 'HIDDEN')
        : rows,
      chart,
      metric: c.type === 'METRIC',
    });
  }
  return parts.sort((a, b) => a.band - b.band || a.left - b.left);
}
