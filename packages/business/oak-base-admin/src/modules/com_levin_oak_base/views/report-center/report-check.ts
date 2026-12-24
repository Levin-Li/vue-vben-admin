import type {
  ReportManagementInfo,
  ReportVersion,
} from '../../api/report-definition-management-service';
import type { ReportPreviewService } from '../../api/report-preview-service';
import { addComponent, addDataset, newReportDesign } from './report-design';

function invalid(): never {
  throw Error('明细、统计列或指标不一致，不能确认核对通过');
}
// 只返回计数和数值核验结果，不把原始日志、IP 或请求参数传给模型。
export function checkAccessRows(detail: unknown[][], actual: unknown[][]) {
  if (!detail.length || !actual.length) throw Error('核对时间段内没有数据');
  const groups = new Map<
    string,
    { count: number; sum: number; timed: number; errors: number }
  >();
  const number = (value: unknown) => {
    if (
      typeof value !== 'number' &&
      (typeof value !== 'string' || !value.trim())
    )
      invalid();
    if (!Number.isFinite(Number(value))) invalid();
    return Number(value);
  };
  let errors = 0,
    total = 0,
    timed = 0;
  for (const row of detail) {
    const [date, ip, elapsed, exception, status] = row;
    if (
      row.length !== 5 ||
      typeof date !== 'string' ||
      !/^\d{4}-\d\d-\d\d/.test(date) ||
      (exception != null && typeof exception !== 'boolean')
    )
      invalid();
    const key = JSON.stringify([date.slice(0, 10), ip]);
    const group = groups.get(key) ?? { count: 0, sum: 0, timed: 0, errors: 0 };
    group.count++;
    if (elapsed != null) {
      const ms = number(elapsed);
      group.sum += ms;
      total += ms;
      group.timed++;
      timed++;
    }
    if (exception === true || (status != null && number(status) >= 400)) {
      group.errors++;
      errors++;
    }
    groups.set(key, group);
  }
  for (const row of actual) {
    const [day, ip, count, avg, rate] = row;
    const key = JSON.stringify([day, ip]);
    const group = groups.get(key);
    if (
      row.length !== 5 ||
      !group ||
      number(count) !== group.count ||
      (group.timed
        ? Math.abs(number(avg) - group.sum / group.timed) > 1e-8
        : avg !== null) ||
      Math.abs(number(rate) - (100 * group.errors) / group.count) > 1e-8
    )
      invalid();
    groups.delete(key);
  }
  if (groups.size) invalid();
  return (
    actual.length +
    ' 组全部一致，访问 ' +
    detail.length +
    ' 次，有效耗时 ' +
    timed +
    ' 条，共 ' +
    total +
    ' 毫秒，平均 ' +
    (timed ? (total / timed).toFixed(4) + ' 毫秒' : '无有效数据') +
    '，错误 ' +
    errors +
    ' 次，错误率 ' +
    ((100 * errors) / detail.length).toFixed(4) +
    '%'
  );
}

// 在同一授权版本上对照保存的汇总与未聚合明细，固定截止时间避开核对本身产生的请求。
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
  dataset.fields = [
    'createTime',
    'remoteAddr',
    'executeTime',
    'isException',
    'responseStatus',
  ].map((name) => ({ source: source.root, name, aggregation: 'NONE' }));
  design.parameters = d.parameters;
  const table = addComponent(design, dataset.id);
  table.bindings = component.bindings;
  guard();
  const raw = await preview.workingQuery(
    { ...version, design },
    table.id,
    params,
  );
  guard();
  const actual = await preview.query(version, component.id, params);
  guard();
  if (raw.hasMore || actual.hasMore)
    throw Error('核对窗口的数据超出单次预览范围，不能按部分数据判定一致');
  return from + ' 至 ' + to + '，' + checkAccessRows(raw.rows, actual.rows);
}
