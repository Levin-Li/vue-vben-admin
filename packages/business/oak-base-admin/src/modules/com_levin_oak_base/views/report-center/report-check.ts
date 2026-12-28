import type {
  ReportManagementInfo,
  ReportVersion,
} from '../../api/report-definition-management-service';
import type { ReportPreviewService } from '../../api/report-preview-service';
import { addComponent, addDataset, newReportDesign } from './report-design';

function invalid(): never {
  throw Error('基准汇总、统计列或指标不一致，不能确认核对通过');
}
// 两份数据均由数据库按授权范围完成统计。这里只对照返回值，不获取日志明细。
export function checkAccessRows(baseline: unknown[][], actual: unknown[][]) {
  if (!baseline.length || !actual.length) throw Error('核对时间段内没有数据');
  const key = (row: unknown[]) => {
    if (
      row.length !== 5 ||
      typeof row[0] !== 'string' ||
      !/^\d{4}-\d\d-\d\d$/.test(row[0]) ||
      (row[1] != null && typeof row[1] !== 'string')
    )
      invalid();
    return JSON.stringify(row.slice(0, 2));
  };
  const number = (value: unknown) => {
    if (
      (typeof value !== 'number' &&
        (typeof value !== 'string' || !value.trim())) ||
      !Number.isFinite(Number(value))
    )
      invalid();
    return Number(value);
  };
  const expected = new Map<string, unknown[]>();
  for (const row of baseline) {
    const id = key(row);
    if (expected.has(id)) invalid();
    expected.set(id, row);
  }
  for (const row of actual) {
    const id = key(row);
    const match = expected.get(id);
    if (
      !match ||
      number(row[2]) !== number(match[2]) ||
      (row[3] === null || match[3] === null
        ? row[3] !== match[3]
        : Math.abs(number(row[3]) - number(match[3])) > 1e-8) ||
      Math.abs(number(row[4]) - number(match[4])) > 1e-8
    )
      invalid();
    expected.delete(id);
  }
  if (expected.size) invalid();
  return actual.length + ' 组访问次数、平均耗时和错误率均与数据库基准汇总一致';
}

// 两次读取使用相同的时间边界、报表版本和授权范围。
export async function checkSavedReport(
  info: ReportManagementInfo,
  version: ReportVersion,
  preview: ReportPreviewService,
  guard: () => void,
) {
  const d = info.draft,
    source = d?.datasets[0],
    component = d?.components[0];
  if (
    !d ||
    !source ||
    !component ||
    component.queryOnly ||
    component.combine ||
    component.chartSelection ||
    component.pivot ||
    component.sheet ||
    source.limit ||
    source.having?.length ||
    info.reportId !== version.reportId ||
    info.optimisticLock !== version.expectedLock ||
    info.definitionVersion !== version.expectedDefinitionVersion ||
    d.datasets.length !== 1 ||
    d.components.length !== 1 ||
    component.dataset !== source.id ||
    source.root !== 'accessLogs' ||
    source.relations.length ||
    source.dataSourceId ||
    source.sharedDatasetId ||
    source.fields.map((f) => f.name).join(',') !==
      'createTime,remoteAddr,id,executeTime,responseStatus' ||
    source.fields[0]?.grain !== 'DAY' ||
    source.fields.map((f) => f.aggregation).join(',') !==
      'NONE,NONE,COUNT,AVG,AVG'
  )
    throw Error('目前支持按天与 IP 的访问统计表，请核对报表版本和指标');
  const range = d.parameters.find((param) => param.type === 'DATETIME_RANGE');
  if (
    !range ||
    !source.filters.some(
      (f) =>
        f.name === 'createTime' &&
        f.boundary === 'START' &&
        f.parameter &&
        component.bindings[f.parameter] === range.key,
    ) ||
    !source.filters.some(
      (f) =>
        f.name === 'createTime' &&
        f.boundary === 'END' &&
        f.parameter &&
        component.bindings[f.parameter] === range.key,
    )
  )
    invalid();
  const end = Date.now() - 5000;
  const local = (time: number) =>
    new Date(time - new Date(time).getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 19);
  const from = local(end - 60000),
    to = local(end);
  const params = { [range.key]: from + '/' + to };
  const design = newReportDesign('统计核对');
  const dataset = addDataset(design, source.root);
  dataset.scopeConditions = source.scopeConditions;
  dataset.filters = source.filters;
  dataset.filterMatch = source.filterMatch;
  dataset.parameterBindings = source.parameterBindings;
  const root = source.root;
  dataset.fields = [
    {
      source: root,
      name: 'createTime',
      aggregation: 'NONE',
      grain: 'DAY',
      sort: 'ASC',
    },
    { source: root, name: 'remoteAddr', aggregation: 'NONE' },
    { source: root, name: 'id', aggregation: 'COUNT' },
    { source: root, name: 'executeTime', aggregation: 'AVG' },
    {
      source: root,
      name: 'responseStatus',
      aggregation: 'AVG',
      branches: [
        {
          match: 'ANY',
          conditions: [
            {
              source: root,
              name: 'responseStatus',
              operator: 'GE',
              literal: '400',
            },
            {
              source: root,
              name: 'isException',
              operator: 'EQ',
              literal: 'true',
            },
          ],
          result: { mode: 'VALUE', value: '100' },
        },
      ],
      otherwise: { mode: 'VALUE', value: '0' },
    },
  ];
  design.parameters = d.parameters;
  const table = addComponent(design, dataset.id);
  table.id = component.id;
  table.bindings = component.bindings;
  guard();
  const baseline = await preview.workingQuery(
    { ...version, design },
    table.id,
    params,
  );
  guard();
  const actual = await preview.query(version, component.id, params);
  guard();
  if (baseline.hasMore || actual.hasMore)
    throw Error('核对窗口的数据超出单次预览范围，不能按部分数据判定一致');
  return (
    from + ' 至 ' + to + '，' + checkAccessRows(baseline.rows, actual.rows)
  );
}
