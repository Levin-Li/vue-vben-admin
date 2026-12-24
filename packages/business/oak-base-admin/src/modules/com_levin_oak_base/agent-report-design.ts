import { refreshMetrics } from './views/report-center/report-metrics';
import {
  bindRequiredFilters,
  recipeOperations,
} from './views/report-center/report-recipes';
import { reportStatus } from './views/report-center/report-crud-adapter';
import type { ReportDataset } from './api/report-definition-management-service';
import type { ReportExternalMetadata } from './api/report-data-source-service';
import { reportDatasetCatalog } from './views/report-center/report-dataset-catalog';
import { syncScopeConditions } from './views/report-center/report-scope-conditions';
import { applyReportOperations } from './agent-report-operations';
import type {
  ReportComponent,
  ReportDatasetField,
  ReportManagementInfo,
  ReportSourceCatalog,
} from './api/report-definition-management-service';

import {
  addComponent,
  addDataset,
  newReportDesign,
  validateReportDesign,
} from './views/report-center/report-design';

export const chartTypes = ['TABLE', 'BAR', 'LINE', 'PIE', 'METRIC'] as const;

// 修改仅覆盖明确指定的属性，禁止用模型返回的整个对象替换已有设计。
export function planReport(
  args: Record<string, unknown>,
  catalog: ReportSourceCatalog,
  current?: ReportManagementInfo,
  resources: {
    metadata: Record<string, ReportExternalMetadata>;
    imports: ReportDataset[];
  } = { metadata: {}, imports: [] },
) {
  if (args.accessSummary !== undefined) {
    if (
      args.accessSummary !== 'DAY_IP' ||
      current ||
      Object.keys(args).some(
        (k) => !['name', 'accessSummary', 'recentDays'].includes(k),
      )
    )
      throw new Error(
        '按日和 IP 新建访问统计只传 name、accessSummary 和可选 recentDays',
      );
    args = {
      name: args.name,
      source: 'accessLogs',
      chart: 'TABLE',
      dateField: 'createTime',
      fields:
        'createTime:NONE:DAY:ASC,remoteAddr,id:COUNT,executeTime:AVG,responseStatus:AVG',
      recentDays: args.recentDays ?? 7,
      accessSummary: args.accessSummary,
    };
  }
  const name = String(args.name ?? current?.name ?? '').trim();
  if (!name || name.length > 128 || /[\r\n]/.test(name))
    throw new Error('请提供有效报表名称');
  if (
    current &&
    (!current.draft ||
      current.editable === false ||
      (current.draftReviewStatus &&
        reportStatus(current.draftReviewStatus) !== 'Draft'))
  )
    throw new Error('请指定可编辑的报表草稿');
  const design = current?.draft
    ? structuredClone(current.draft)
    : newReportDesign(name);
  if (args.name) design.title = name;
  // 外部数据集按照各自授权目录校验，引用只能来自已核实的发布快照。
  design.datasets.push(...structuredClone(resources.imports));
  const catalogFor = (ds: ReportDataset) =>
    reportDatasetCatalog(ds, catalog, resources.metadata);
  let component = design.components.find((c) => c.id === args.componentId);
  if (args.componentId && !component) throw new Error('没有对应的报表组件');
  // 旧的便捷参数与复杂设计操作互斥，避免静默丢失其中一种输入。
  let changes: string[] = [];
  if (args.accept !== undefined && !args.operations)
    throw new Error('局部接受需同时提供操作列表');
  function appendChart(args: Record<string, unknown>) {
    const source = catalog.sources.find((s) => s.id === args.source);
    if (!source || !args.fields)
      throw new Error('请先从报表目录选择数据源和字段');
    const ds = addDataset(design, source.id);
    ds.fields = String(args.fields)
      .split(',')
      .map((token): ReportDatasetField => {
        const [field, aggregation = 'NONE', grain, sort, ...extra] = token
          .trim()
          .split(':');
        if (
          !field ||
          !source.fields.some((f) => f.id === field) ||
          !['UNIQUE', 'AVG', 'COUNT', 'MAX', 'MIN', 'NONE', 'SUM'].includes(
            aggregation,
          ) ||
          (grain &&
            !['DAY', 'MONTH', 'YEAR', 'WEEK', 'QUARTER'].includes(grain)) ||
          (sort && sort !== 'ASC' && sort !== 'DESC') ||
          extra.length > 0
        )
          throw new Error('字段、统计方式或排序不在目录中');
        return {
          source: source.id,
          name: field,
          aggregation: aggregation as ReportDatasetField['aggregation'],
          ...(grain ? { grain: grain as ReportDatasetField['grain'] } : {}),
          ...(sort === 'ASC' || sort === 'DESC' ? { sort } : {}),
        };
      });
    if (args.accessSummary === 'DAY_IP') {
      if (
        !source.fields.some(
          (f) => f.id === 'isException' && f.type === 'BOOLEAN',
        )
      )
        throw new Error(
          '访问日志目录缺少异常标志或无权查看，请检查报表数据权限',
        );
      const titles = [
        '日期',
        'IP',
        '访问次数',
        '平均耗时（毫秒）',
        '错误率（%）',
      ];
      ds.fields.forEach((field, index) => {
        field.title = titles[index];
      });
      // 每个请求只进入一个分支，异常且状态码 >= 400 也只算一次。
      ds.fields[4]!.branches = [
        {
          match: 'ANY',
          conditions: [
            {
              source: source.id,
              name: 'isException',
              operator: 'EQ',
              literal: 'true',
            },
            {
              source: source.id,
              name: 'responseStatus',
              operator: 'GE',
              literal: '400',
            },
          ],
          result: { mode: 'VALUE', value: '100' },
        },
      ];
      ds.fields[4]!.otherwise = { mode: 'VALUE', value: '0' };
    }
    const aggregated = ds.fields.some((field) => field.aggregation !== 'NONE');
    if (args.chart === 'METRIC' && !aggregated)
      throw new Error('指标卡必须指定统计度量，不能使用未聚合的明细字段');
    if (
      args.chart === 'LINE' &&
      args.recentDays &&
      (!aggregated || !ds.fields.some((field) => field.grain))
    )
      throw new Error('按期趋势图需要带时间粒度的日期字段和聚合度量');
    const component = addComponent(design, ds.id);
    // 默认字号与未设置等价，老版本报表校验器不接受新增的字号字段。
    if (component.titleFontScale === 1) delete component.titleFontScale;
    component.title = name;
    if (args.dateField) {
      const f = source.fields.find((f) => f.id === args.dateField);
      if (!f || (f.type !== 'DATE' && f.type !== 'DATETIME'))
        throw new Error('请选择日期或时间字段');
      if (args.recentDays !== undefined) {
        const days = args.recentDays;
        if (
          typeof days !== 'number' ||
          !Number.isInteger(days) ||
          days < 1 ||
          days > 90
        )
          throw new Error('最近天数应为 1 到 90 的整数');
        ds.filters.push({
          source: source.id,
          name: f.id,
          operator: 'EQ',
          period: 'RECENT',
          days,
        });
      }
      const key = `${ds.id}Range`;
      design.parameters.push({
        key,
        type: f.type === 'DATE' ? 'DATE_RANGE' : 'DATETIME_RANGE',
        required: false,
        requiredForAll: false,
        title: args.recentDays
          ? f.title + '（最近' + args.recentDays + '天内）'
          : f.title,
      });
      for (const boundary of ['START', 'END'] as const) {
        const parameter = key + boundary;
        ds.filters.push({
          boundary,
          source: source.id,
          name: f.id,
          operator: boundary === 'START' ? 'GE' : 'LE',
          parameter,
        });
        component.bindings[parameter] = key;
      }
    }
    return component;
  }
  if (args.charts !== undefined) {
    if (
      current ||
      typeof args.charts !== 'string' ||
      Object.keys(args).some((key) => key !== 'name' && key !== 'charts')
    )
      throw new Error('多图新建只传 name 和 charts');
    let charts: unknown;
    try {
      charts = JSON.parse(args.charts);
    } catch {
      throw new Error('charts 需要 JSON 数组字符串');
    }
    if (!Array.isArray(charts) || !charts.length || charts.length > 12)
      throw new Error('一次可添加 1 到 12 个图表');
    let x = 0,
      y = 0,
      rowHeight = 0;
    for (const item of charts) {
      if (
        !item ||
        typeof item !== 'object' ||
        Array.isArray(item) ||
        Object.keys(item).some(
          (k) =>
            ![
              'source',
              'fields',
              'title',
              'chart',
              'width',
              'dateField',
              'recentDays',
            ].includes(k),
        ) ||
        typeof item.title !== 'string' ||
        !item.title.trim() ||
        item.title.length > 128 ||
        typeof item.fields !== 'string' ||
        item.fields.length > 1200 ||
        !chartTypes.includes(item.chart) ||
        (item.recentDays !== undefined && !item.dateField)
      )
        throw new Error(
          'charts 每项只允许 source、title、fields、chart、width、dateField、recentDays。必填非空 title，fields 为字符串，chart 为 METRIC、LINE、BAR、PIE 或 TABLE，recentDays 必须同时给出 dateField',
        );
      const width = item.width ?? (item.chart === 'METRIC' ? 4 : 12);
      if (!Number.isInteger(width) || width < 1 || width > 12)
        throw new Error('图表宽度为 1 到 12');
      if (x + width > 12) {
        x = 0;
        y += rowHeight;
        rowHeight = 0;
      }
      const card = appendChart(item);
      card.title = item.title.trim();
      card.type = item.chart;
      const height = item.chart === 'METRIC' ? 2 : 5;
      card.position = { x, y, width, height };
      x += width;
      rowHeight = Math.max(rowHeight, height);
      const chartNames = {
        METRIC: '指标卡',
        LINE: '折线图',
        BAR: '柱状图',
        PIE: '饼图',
        TABLE: '表格',
      };
      const name = chartNames[card.type as keyof typeof chartNames];
      const layout =
        width === 12
          ? '整行'
          : 12 % width === 0
            ? '每行 ' + 12 / width + ' 项'
            : '占 ' + width + ' 格';
      changes.push(
        card.title +
          ' · ' +
          name +
          ' · ' +
          layout +
          (item.recentDays && !card.title.includes(item.recentDays + '天')
            ? ' · 最近' + item.recentDays + '天'
            : ''),
      );
    }
  } else if (args.recipe !== undefined) {
    if (
      typeof args.recipe !== 'string' ||
      args.recipe.length > 4000 ||
      Object.keys(args).some(
        (key) =>
          ![
            'recipe',
            'source',
            'connection',
            'name',
            'reportId',
            'version',
          ].includes(key),
      )
    )
      throw Error('业务分析请单独指定场景、来源和字段');
    if (
      design.layout !== 'GRID' ||
      design.layoutRows?.length ||
      design.dashboard
    )
      throw Error('请在普通网格中添加业务分析');
    let n = 1;
    while (
      design.datasets.some((ds) => ds.id === 'analysis' + n) ||
      design.components.some((c) =>
        ['Chart', 'Rows', 'Share'].some((s) => c.id === 'analysis' + n + s),
      )
    )
      n++;
    const id = 'analysis' + n;
    const root = String(args.source ?? '');
    if (args.connection)
      design.datasets.push({
        id,
        root,
        dataSourceId: String(args.connection),
        fields: [],
        filters: [],
        relations: [],
      });
    const source = (
      args.connection ? catalogFor(design.datasets.at(-1)!) : catalog
    ).sources.find((s) => s.id === root);
    if (!source) throw Error('请选择有权使用的业务对象或表');
    const recipe = JSON.parse(args.recipe);
    const steps = recipeOperations(recipe, source, id, !!args.connection);
    // 财务模板保留指标图，调整基础汇总后可在人工入口刷新。
    if (recipe.scenario === '财务利润')
      steps.push({
        page: 'page',
        set: {
          metricLinks: [
            ...(design.metricLinks ?? []),
            { dataset: id, target: 'm3', left: 'm1', right: 'm2', op: 'SUB' },
            { dataset: id, target: 'm4', left: 'm3', right: 'm1', op: 'RATE' },
          ],
        },
      });

    changes = applyReportOperations(design, catalog, JSON.stringify(steps));
    bindRequiredFilters(design, id);
    changes.unshift('业务分析 ' + recipe.scenario + ' ' + source.title);
  } else if (args.operations !== undefined) {
    if (
      Object.keys(args).some(
        (key) =>
          ![
            'name',
            'reportId',
            'version',
            'verifyComponent',
            'operations',
            'accept',
            'asDataset',
            'sharedId',
            'sharedVersion',
            'copyShared',
            'connection',
            'table',
          ].includes(key),
      )
    )
      throw new Error('复杂操作不能混用快捷参数');
    changes = applyReportOperations(
      design,
      catalog,
      args.operations,
      args.accept,
    );
  } else if (args.source) {
    if (component || design.layoutRows?.length || design.layout !== 'GRID')
      throw new Error('添加图表需要普通网格布局且不能覆盖已有组件');
    component = appendChart(args);
  } else if (!current || args.fields || args.dateField)
    throw new Error('新建图表需指定数据源和字段');
  if (args.chart || args.title || args.width) {
    if (!component || component.type === 'DECORATION')
      throw new Error('请指定要修改的图表 ID');
    if (args.chart) component.type = args.chart as ReportComponent['type'];
    if (args.title) component.title = String(args.title).trim();
    if (args.width) component.position.width = Number(args.width);
  }
  for (const ds of design.datasets)
    if (!ds.sharedDatasetId) syncScopeConditions(ds, catalog);
  refreshMetrics(design);
  const issue = validateReportDesign(design, catalog, catalogFor)[0];
  if (issue) throw new Error(issue);
  if (
    current &&
    name === current.name &&
    JSON.stringify(design) === JSON.stringify(current.draft)
  )
    throw new Error('没有需要保存的变化');
  return { name, design, component, changes };
}
