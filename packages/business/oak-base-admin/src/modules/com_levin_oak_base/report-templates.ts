import type {
  ReportSource,
  ReportSourceCatalog,
  ReportSourceField,
} from './api/report-definition-management-service';

export interface Template {
  accessSummary?: 'DAY_IP';
  title: string;
  source: string;
  chart: 'BAR' | 'LINE' | 'METRIC' | 'TABLE';
  fields: string;
  metric: string;
  dimension?: string;
}

const isDate = (field: ReportSourceField) =>
  ['DATE', 'DATETIME'].includes(field.type);
const isNumber = (field: ReportSourceField) =>
  ['INTEGER', 'DECIMAL'].includes(field.type) &&
  !/(?:id|code|编号|编码|序号|标识)$/i.test(field.id + ' ' + field.title) &&
  !/(?:^id|Id|_id|Code)$/.test(field.id);
const normalize = (value: string) =>
  value.normalize('NFKC').trim().toLowerCase();
const terms = (field: ReportSourceField) => [
  normalize(field.id),
  normalize(field.title),
];
const buckets = [
  ['日期', '时间', '年月', '创建时间', '日期时间'],
  ['金额', '总金额', '订单金额', '销售额'],
  ['地区', '区域', '所在地区'],
  ['状态', '单据状态'],
  ['数量', '件数'],
];

function matches(field: ReportSourceField, query: string) {
  const names = terms(field);
  return (
    names.includes(query) ||
    buckets.some(
      (bucket) =>
        bucket.includes(query) && names.some((name) => bucket.includes(name)),
    )
  );
}

// 样表只读取标题，先找精确且唯一的字段；不能因同义词猜测有歧义的口径。
function headers(source: ReportSource, columns: string[]): Template[] {
  if (columns.length < 2 || columns.length > 20) return [];
  const fields: ReportSourceField[] = [];
  for (const column of columns) {
    const exact = source.fields.filter((field) =>
      terms(field).includes(column),
    );
    const found = exact.length
      ? exact
      : source.fields.filter((field) => matches(field, column));
    if (found.length !== 1 || fields.includes(found[0]!)) return [];
    fields.push(found[0]!);
  }
  const spec = fields.map((field) => field.id + ':NONE').join(',');
  if (spec.length > 500) return [];
  return [
    {
      source: source.id,
      title: source.title + '明细',
      metric: '按样表列顺序展示原始字段',
      chart: 'TABLE',
      fields: spec,
    },
  ];
}

function* templates(source: ReportSource): Generator<Template> {
  const { fields, title, id } = source;
  // 与普通指标模板共用字段目录与授权。缺少任意依赖时不列出组合。
  if (id==='accessLogs' && ['createTime','remoteAddr','id','executeTime','isException','responseStatus'].every(name=>fields.some(f=>f.id===name))) {
    yield {title:title+'按天和 IP 汇总',source:id,chart:'TABLE',fields:'日期、IP、访问次数、平均耗时、错误率',
      metric:'最近 7 天。异常或 HTTP 状态码不低于 400 的请求只计一次。',accessSummary:'DAY_IP'};
  }
  const key = fields.find((f) => f.id === 'id');
  const metrics: Array<{ label: string; field: string }> = [];
  if (key) metrics.push({ label: title + '记录数', field: key.id + ':COUNT' });
  for (const field of fields) {
    if (isNumber(field)) {
      metrics.push({ label: field.title + '合计', field: field.id + ':SUM' });
      metrics.push({ label: field.title + '均值', field: field.id + ':AVG' });
    }
    if (field.type === 'ORGANIZATION' || field.type === 'ENUM') {
      metrics.push({
        label: field.title + '去重数',
        field: field.id + ':UNIQUE',
      });
    }
  }
  for (const metric of metrics) {
    const base = { source: id, metric: metric.label };
    yield {
      ...base,
      title: metric.label,
      chart: 'METRIC',
      fields: metric.field,
    };
    for (const dim of fields) {
      if (metric.field.startsWith(dim.id + ':')) continue;
      if (isDate(dim)) {
        for (const [grain, label] of [
          ['DAY', '日'],
          ['MONTH', '月'],
          ['YEAR', '年'],
        ]) {
          yield {
            ...base,
            dimension: dim.title,
            title: metric.label + '按' + dim.title + '逐' + label + '趋势',
            chart: 'LINE',
            fields: dim.id + ':NONE:' + grain + ':ASC,' + metric.field,
          };
        }
      } else if (['ENUM', 'ORGANIZATION', 'BOOLEAN'].includes(dim.type)) {
        yield {
          ...base,
          dimension: dim.title,
          title: metric.label + '按' + dim.title + '分布',
          chart: 'BAR',
          fields: dim.id + ':NONE,' + metric.field,
        };
      }
    }
  }
}

export function reportTemplateDirectory(
  catalog: ReportSourceCatalog,
  args: Record<string, unknown>,
): Template[] {
  const page = Number(args.page ?? 1);
  const size = Number(args.pageSize ?? 12);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 80
  )
    throw new Error('模板分页无效');
  const q = normalize(String(args.keyword ?? ''));
  if (q.length > 128 || /[\r\n]/.test(q))
    throw new Error('仅输入样表标题，不要粘贴数据行');
  const columns = q.split(/[,、\t]/).map(normalize);
  const result: Template[] = [];
  let skip = (page - 1) * size;
  const sources = catalog.sources.filter(
    (s) => !args.source || s.id === args.source,
  );
  if (args.source && !sources.length)
    throw new Error('请重新选择有权使用的数据源');
  for (const source of sources) {
    if (!source.fields.length) continue;
    const list =
      columns.length > 1 ? headers(source, columns) : templates(source);
    for (const row of list) {
      if (
        columns.length === 1 &&
        q &&
        !q
          .split(/\s+/)
          .every((term) =>
            normalize(
              [source.title, source.id, row.title, row.chart, row.fields,row.metric].join(
                ' ',
              ),
            ).includes(term),
          )
      )
        continue;
      if (skip) {
        skip--;
        continue;
      }
      result.push(row);
      if (result.length === size) return result;
    }
  }
  return result;
}
