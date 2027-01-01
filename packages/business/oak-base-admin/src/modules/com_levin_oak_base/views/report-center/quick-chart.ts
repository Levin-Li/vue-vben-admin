import {
  isSensitiveField,
  protectedFieldMetadata,
  protectedReportValue,
} from '@levin/admin-framework/framework-commons/shared/agent-field-policy';
import { projectionError } from './report-projection';
import { validReportLiteral } from './report-literal';
import type {
  ReportSourceCatalog,
  ReportPageDesign,
  ReportDatasetFilter,
  ReportDatasetField,
  ReportHaving,
  ReportSource,
} from '../../api/report-definition-management-service';
import {
  addComponent,
  addDataset,
  validateReportDesign,
} from './report-design';
import { appendLayoutItem } from './report-layout';
import { syncModelSources } from './report-dataset-catalog';
import { syncScopeConditions } from './report-scope-conditions';
import { tenantReportSource } from '../../report-agent-boundary';

function check(value: unknown, message: string): asserts value {
  if (!value) throw Error(message);
}
const allowed = (s: ReportSource) =>
  s.id !== 'tenants' && !tenantReportSource(s);
export function publicField(field: { id: string; title: string }) {
  return (
    !protectedFieldMetadata(field) && !isSensitiveField(field.id, field.title)
  );
}
function publicRelation(
  catalog: ReportSourceCatalog,
  relation: ReportSourceCatalog['relations'][number],
) {
  return [
    [relation.leftSource, relation.leftField],
    [relation.rightSource, relation.rightField],
  ].every(([source, id]) => {
    const field = catalog.sources
      .find((s) => s.id === source)
      ?.fields.find((f) => f.id === id);
    return field ? publicField(field) : !isSensitiveField(id);
  });
}
function find<T extends { id: string; title: string }>(
  items: T[],
  key: unknown,
) {
  check(typeof key === 'string' && key, '请填写来源或字段');
  const exact = items.find((s) => s.id === key);
  if (exact) return exact;
  const hits = items.filter((s) => s.title === key);
  check(
    hits.length === 1,
    '名称不存在或不唯一，请查目录使用精确标识：' + key.slice(0, 55),
  );
  return hits[0]!;
}
function aggregates(type: string) {
  const options = ['COUNT', 'UNIQUE'];
  if (!['ENUM', 'BOOLEAN'].includes(type)) options.push('MIN', 'MAX');
  if (['DECIMAL', 'INTEGER'].includes(type)) options.push('SUM', 'AVG');
  return options;
}
function portion(items: string[], page: number, size: number) {
  const start = (page - 1) * size;
  if (!items.length) return '未匹配可用项';
  if (start >= items.length) return '已无更多结果';
  const lines = items.slice(start, start + size);
  return (
    lines.join('，') +
    (start + size < items.length
      ? '（续读在原检索词末尾加 #' + (page + 1) + '）'
      : '')
  );
}
const grains = ['DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR'] as const;
const temporal = (type: string) => type === 'DATE' || type === 'DATETIME';

export function describeSources(catalog: ReportSourceCatalog, query: string) {
  const terms = query
    .trim()
    .split(/[,，、\s]+/)
    .filter(Boolean);
  const page = /^#[1-9]\d{0,4}$/.test(terms.at(-1) ?? '')
    ? Number(terms.pop()!.slice(1))
    : 1;
  if (!terms.length) terms.push('');
  const search = terms[0]!.toLowerCase();
  if (!search)
    return (
      '匹配来源（输入唯一标识查字段） ' +
      portion(
        catalog.sources.filter(allowed).map((s) => s.title + '=' + s.id),
        page,
        15,
      )
    );
  const hits = catalog.sources.filter(
    (s) => allowed(s) && (s.title + s.id).toLowerCase().includes(search),
  );
  if (!hits.length && search.length >= 3) {
    const parts = Array.from({ length: search.length - 1 }, (_, i) =>
      search.slice(i, i + 2),
    );
    const near = catalog.sources
      .filter(allowed)
      .map((s) => ({ s, n: parts.filter((q) => s.title.includes(q)).length }))
      .filter((r) => r.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
    if (near.length)
      return (
        '仅名称相似，请自行选择并按标识检索：' +
        near.map(({ s }) => s.title + '=' + s.id).join('，')
      );
  }
  const exact = hits.find((s) => s.id === terms[0]);
  const named = hits.filter((s) => s.title === terms[0]);
  const s =
    exact ??
    (named.length === 1 ? named[0] : hits.length === 1 ? hits[0] : undefined);
  if (!s)
    return hits.length
      ? '匹配来源（输入唯一标识查字段） ' +
          portion(
            hits.map((x) => x.title + '=' + x.id),
            page,
            15,
          )
      : '未找到可用来源，请换短词';
  const opts = terms.slice(1);
  const option = (key: string) =>
    opts.find((t) => t.startsWith(key + ':'))?.slice(key.length + 1);
  const type = option('type')?.toUpperCase(),
    use = option('use')?.toUpperCase(),
    enumeration = option('enum');
  const words = opts.filter((t) => !/^(type:|use:|enum:|relations$)/.test(t));
  const header = s.title + '=' + s.id + ' ';
  const fields = s.fields.filter(
    (f) =>
      publicField(f) &&
      (!type || f.type === type) &&
      (!use || use === 'GROUP' || aggregates(f.type).includes(use)) &&
      (!words.length ||
        words.some((q) =>
          (f.title + f.id).toLowerCase().includes(q.toLowerCase()),
        )),
  );
  if (enumeration) {
    const field = fields.find((f) => f.id === enumeration);
    return (
      header +
      portion(
        (field?.choices ?? []).map((c) => c.label + '=' + c.value),
        page,
        20,
      )
    );
  }
  const links = catalog.relations
    .filter(
      (r) =>
        r.leftSource === s.id &&
        publicRelation(catalog, r) &&
        catalog.sources.some((t) => t.id === r.rightSource && allowed(t)),
    )
    .map(
      (r) =>
        r.id +
        '→' +
        r.rightSource +
        '(' +
        r.leftField +
        '→' +
        r.rightField +
        (r.multipliesLeft ? '，多条，注意重复统计' : '') +
        ')',
    );
  if (opts.includes('relations'))
    return header + '关联 ' + portion(links, page, 12);
  const text = fields.map(
    (f) =>
      f.id +
      '=' +
      f.title +
      ':' +
      f.type +
      (temporal(f.type) ? ' grain:' + grains.join('/') : '') +
      (words.length || type || use
        ? ' 聚合:' + aggregates(f.type).join('/') + ' 可分组、排序'
        : '') +
      (f.choices?.length
        ? '[' +
          f.choices
            .slice(0, 6)
            .map((c) => c.label + '=' + c.value)
            .join(',') +
          (f.choices.length > 6 ? '…用 enum:' + f.id + ' 查全' : '') +
          ']'
        : ''),
  );
  return (
    header +
    (!opts.length && page === 1 && links.length
      ? '关联 join：' +
        links.slice(0, 6).join('，') +
        (links.length > 6 ? '（更多用 relations）' : '') +
        '\n'
      : '') +
    '字段 ' +
    portion(text, page, 20)
  );
}

export const format =
  '快捷制图 JSON，单张或数组，每项 title、source、group、metric 或 metrics。group 为字段或字段数组，可用 {field,grain:"DAY"}，单维也可顶层 grain。metric:[统计,字段] 或 metrics:[[统计,字段],…]。sort:[{field:"metric1",direction:"DESC"}] 按数组顺序，direction 为 ASC 或 DESC，可选 nulls:FIRST/LAST，分组用字段名或 group1，指标用 metric1 起，唯一指标可用 metric。limit 需排序。TABLE 多维表可用 pivotRows 指定前几个维度为行，其余为列；BAR 可设 plotMode:"STACK"。完整自然日用 dateRange:[时间字段,首日,末日]，两端均含；不要同时在 where 重复时间。{ "title":"标题","source":"来源标识","join":["关系标识"],"group":"分组字段","metric":["SUM","金额字段"],"dateRange":["时间字段","YYYY-MM-DD","YYYY-MM-DD"],"where":["AND",["字段","EQ","值"],["OR",["字段","GE","10"],["字段","LT","5"]]],"having":["COUNT","主键字段","GE","2"] }。join、dateRange、where、having 均可省略。关联字段写 来源标识.字段。where 可多层嵌套 AND/OR，比较 EQ NE GE GT LE LT。时间用 YYYY-MM-DD 或 ISO 本地时间。metric 可 COUNT UNIQUE SUM AVG MIN MAX。type 可 BAR LINE PIE TABLE，默认 BAR。';
type Spec = Record<string, unknown>;
function tuple(v: unknown, n: number): unknown[] {
  check(Array.isArray(v) && v.length === n, '条件或指标数组长度错误');
  return v;
}
function scalar(v: unknown) {
  check(
    typeof v === 'string' || (typeof v === 'number' && Number.isSafeInteger(v)),
    '数值小数请用字符串，字段值不可为空',
  );
  return String(v);
}
function compare(v: unknown) {
  check(
    typeof v === 'string' && ['EQ', 'NE', 'GE', 'GT', 'LE', 'LT'].includes(v),
    '比较方式无效',
  );
  return v as ReportHaving['operator'];
}
export function buildCharts(
  original: ReportPageDesign,
  catalog: ReportSourceCatalog,
  raw: string,
) {
  check(raw.length <= 12000, '输入过长，请分批添加');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Error('请填写有效 JSON。' + format);
  }
  const entries = Array.isArray(parsed) ? parsed : [parsed];
  check(entries.length && entries.length <= 12, '每批支持 1 至 12 张图');
  const design: ReportPageDesign = JSON.parse(JSON.stringify(original));
  const sources = catalog.sources.filter(allowed);
  for (const x of entries) {
    check(x && typeof x === 'object' && !Array.isArray(x), '需要图表对象');
    const spec = x as Spec;
    for (const k of Object.keys(spec))
      check(
        [
          'title',
          'source',
          'join',
          'group',
          'metric',
          'metrics',
          'grain',
          'sort',
          'limit',
          'pivotRows',
          'plotMode',
          'dateRange',
          'where',
          'having',
          'type',
        ].includes(k),
        '不支持的属性：' + k.slice(0, 36),
      );
    const {
      title,
      source,
      join = [],
      group,
      metric,
      dateRange,
      where,
      having,
      type = 'BAR',
    } = spec;
    check(
      typeof title === 'string' && title.trim() && title.length <= 100,
      '请输入图表标题',
    );
    check(
      !design.components.some((c) => c.title === title),
      '同名图表已存在。请用原编辑器修改或撤销后重试',
    );
    check(
      type === 'BAR' || type === 'LINE' || type === 'PIE' || type === 'TABLE',
      '图表类型无效',
    );
    const root = find(sources, source);
    const dataset = addDataset(design, root.id);
    dataset.title = title;
    const scope = [root];
    check(Array.isArray(join) && join.length <= 8, '关联必须是关系标识数组');
    for (const id of join) {
      const rel = catalog.relations.find(
        (r) => r.id === id && scope.some((s) => s.id === r.leftSource),
      );
      check(
        rel &&
          publicRelation(catalog, rel) &&
          !scope.some((s) => s.id === rel.rightSource),
        '关联无效或顺序错误。可从当前来源用 relations 检索可用关系',
      );
      scope.push(find(sources, rel.rightSource));
      dataset.relations.push(rel.id);
    }
    function field(raw: unknown) {
      check(typeof raw === 'string', '字段必须是文字');
      const dot = raw.lastIndexOf('.');
      const origin = dot < 0 ? root : find(scope, raw.slice(0, dot));
      const meta = find(origin.fields, raw.slice(dot + 1));
      check(publicField(meta), '请勿使用敏感字段');
      return { ref: { source: origin.id, name: meta.id }, meta };
    }
    function measure(op: unknown, key: unknown) {
      check(
        typeof op === 'string' &&
          ['SUM', 'AVG', 'MIN', 'MAX', 'COUNT', 'UNIQUE'].includes(op),
        '统计方式无效',
      );
      const { ref, meta } = field(key);
      const available = aggregates(meta.type);
      check(
        available.includes(op),
        '指标 ' +
          meta.title +
          ' 类型 ' +
          meta.type +
          ' 不支持 ' +
          op +
          '，可选 ' +
          available.join('、'),
      );
      const prior = dataset.fields.find(
        (f) =>
          f.aggregation === op &&
          f.source === ref.source &&
          f.name === ref.name,
      );
      if (prior) return prior.fieldId!;
      const fieldId = 'field' + (dataset.fields.length + 1);
      dataset.fields.push({
        ...ref,
        fieldId,
        aggregation: op as ReportDatasetField['aggregation'],
      });
      return fieldId;
    }
    const groups = Array.isArray(group) ? group : [group];
    check(groups.length > 0, 'group 需要至少一个分组字段');
    check(
      spec.grain === undefined || groups.length === 1,
      'group 多维时须在时间字段上指定 grain',
    );
    const dimensions = groups.map((value, index) => {
      try {
        const entry: Spec =
          typeof value === 'string' ? { field: value } : value;
        check(
          entry &&
            typeof entry === 'object' &&
            !Array.isArray(entry) &&
            Object.keys(entry).every((k) => k === 'field' || k === 'grain'),
          '需要字段或 {field,grain}',
        );
        const { ref, meta } = field(entry.field);
        check(
          entry.grain === undefined || spec.grain === undefined,
          'grain 不能重复设置',
        );
        const grain = entry.grain === undefined ? spec.grain : entry.grain;
        check(
          grain === undefined ||
            (temporal(meta.type) && grains.some((g) => g === grain)),
          'grain 仅支持日期时间字段：' + grains.join('/'),
        );
        check(
          !dataset.fields.some(
            (f) =>
              f.name === ref.name &&
              f.source === ref.source &&
              f.grain === grain,
          ),
          '重复分组',
        );
        const fieldId = 'field' + (index + 1);
        dataset.fields.push({
          ...ref,
          fieldId,
          aggregation: 'NONE',
          ...(grain ? { grain: grain as ReportDatasetField['grain'] } : {}),
        });
        return fieldId;
      } catch (error) {
        throw Error(
          'group[' +
            index +
            ']：' +
            (error instanceof Error ? error.message : '字段无效'),
        );
      }
    });
    check(
      (metric === undefined) !== (spec.metrics === undefined),
      'metric 与 metrics 必须且只能指定一个',
    );
    const list = metric === undefined ? spec.metrics : [metric];
    check(Array.isArray(list) && list.length, 'metrics 需要非空指标数组');
    const metrics = list.map((m, i) => {
      try {
        const [op, key] = tuple(m, 2);
        return measure(op, key);
      } catch (error) {
        throw Error(
          'metrics[' +
            i +
            ']：' +
            (error instanceof Error ? error.message : '无效指标'),
        );
      }
    });
    check(new Set(metrics).size === metrics.length, 'metrics 存在重复指标');
    check(
      type !== 'PIE' || (metrics.length === 1 && dimensions.length === 1),
      '饼图只支持一个维度和一个指标，可用 TABLE',
    );
    if (spec.sort !== undefined) {
      check(
        Array.isArray(spec.sort) && spec.sort.length,
        'sort 需要非空排序数组',
      );
      spec.sort.forEach((rule, i) => {
        const at = 'sort[' + i + ']';
        check(
          rule &&
            typeof rule === 'object' &&
            !Array.isArray(rule) &&
            Object.keys(rule).every((k) =>
              ['field', 'direction', 'nulls'].includes(k),
            ) &&
            typeof rule.field === 'string' &&
            ['ASC', 'DESC'].includes(rule.direction) &&
            (rule.nulls === undefined ||
              ['FIRST', 'LAST'].includes(rule.nulls)),
          at + ' 需要 field、direction: ASC/DESC，可选 nulls: FIRST/LAST',
        );
        const key = rule.field;
        const matches = dataset.fields.filter((f, j) => {
          const alias =
            j < dimensions.length
              ? 'group' + (j + 1)
              : 'metric' + (j - dimensions.length + 1);
          return (
            key === alias ||
            key === f.fieldId ||
            key === f.name ||
            key === f.source + '.' + f.name ||
            (key === 'metric' &&
              metrics.length === 1 &&
              f.fieldId === metrics[0])
          );
        });
        check(
          key !== 'metric' || metrics.length === 1,
          at + ' 多指标请指定 metric1、metric2 等',
        );
        const selected = matches[0];
        check(
          matches.length === 1 && selected && !selected.sort,
          at + ' 字段不存在、重复或有歧义，请按 group1、metric1 等定位',
        );
        selected.sort = rule.direction;
        selected.sortPriority = i + 1;
        if (rule.nulls) selected.nulls = rule.nulls;
      });
    }
    if (spec.limit !== undefined) {
      check(
        typeof spec.limit === 'number' &&
          Number.isSafeInteger(spec.limit) &&
          spec.limit >= 1 &&
          spec.limit <= 100,
        'limit 须为 1 至 100 的整数',
      );
      check(spec.sort !== undefined, 'limit 需要先设置排序 sort');
      dataset.limit = spec.limit;
    }
    let serial = 0;
    function addFilter(item: unknown, path: string[] = [], top = false) {
      check(
        Array.isArray(item) && path.length <= 6 && dataset.filters.length < 64,
        '请检查条件分组，最多六层、64 项',
      );
      if (item[0] === 'AND' || item[0] === 'OR') {
        check(item.length > 1, '条件组不能为空');
        if (top) dataset.filterMatch = item[0] === 'OR' ? 'ANY' : 'ALL';
        const child = top
          ? path
          : [...path, (item[0] === 'OR' ? 'O' : 'A') + ++serial];
        for (const part of item.slice(1)) addFilter(part, child);
        return;
      }
      const [name, operator, val] = tuple(item, 3);
      const { ref, meta } = field(name);
      let literal = scalar(val);
      let comparison = compare(operator);
      if (meta.type === 'DATETIME')
        literal = literal.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
      if (meta.type === 'DATETIME' && /^\d{4}-\d{2}-\d{2}$/.test(literal)) {
        check(validReportLiteral(literal, 'DATE'), '日期格式无效');
        if (comparison === 'LE' || comparison === 'GT') {
          const tomorrow = new Date(literal + 'T00:00:00Z');
          tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
          check(tomorrow.getUTCFullYear() <= 9999, '超出日期范围');
          literal = tomorrow.toISOString().slice(0, 10);
          comparison = comparison === 'LE' ? 'LT' : 'GE';
        }
        literal += 'T00:00:00';
      }
      if (meta.choices?.length)
        literal =
          meta.choices.find((c) => c.label === literal || c.value === literal)
            ?.value ?? literal;
      if (meta.type === 'DATETIME' || meta.type === 'DATE')
        check(
          validReportLiteral(literal, meta.type),
          '日期时间无效：请用 YYYY-MM-DD 或 YYYY-MM-DDTHH:mm:ss',
        );
      if (meta.choices?.length)
        check(
          meta.choices.some((c) => c.value === literal),
          '选项无效，请检索字段并选择枚举值：' + meta.title,
        );
      const filter: ReportDatasetFilter = {
        ...ref,
        operator: comparison,
        literal,
      };
      if (path.length) filter.groupPath = path.join('/');
      dataset.filters.push(filter);
    }
    if (dateRange !== undefined) {
      const [time, first, last] = tuple(dateRange, 3);
      check(
        ['DATE', 'DATETIME'].includes(field(time).meta.type) &&
          validReportLiteral(first, 'DATE') &&
          validReportLiteral(last, 'DATE') &&
          first <= last,
        '日期区间需要日期字段、首日和末日，格式为 YYYY-MM-DD',
      );
      addFilter(['AND', [time, 'GE', first], [time, 'LE', last]], [], true);
      if (where !== undefined) addFilter(where, [], false);
    } else if (where !== undefined) addFilter(where, [], true);
    if (having !== undefined) {
      const [fn, f, operator, v] = tuple(having, 4);
      dataset.having = [
        {
          fieldId: measure(fn, f),
          operator: compare(operator),
          literal: scalar(v),
        },
      ];
    }
    // 与手工选择主对象一致，写入本次所选动态模型的同步版本。
    syncModelSources(dataset, catalog);
    syncScopeConditions(dataset, catalog);
    const chart = addComponent(design, dataset.id);
    chart.title = title;
    chart.type = type;
    chart.selectedFields = [...dimensions, ...metrics];
    if (type !== 'TABLE' && dimensions.length > 1) {
      chart.chartSelection = {
        allowMetricSelection: false,
        multiDimension: true,
        dimensionCandidates: dimensions,
        metricCandidates: metrics,
        defaultDimensions: [...dimensions],
        defaultMetrics: [...metrics],
      };
    }
    if (spec.plotMode !== undefined) {
      check(
        type === 'BAR' && spec.plotMode === 'STACK' && metrics.length > 1,
        'plotMode: STACK 需要 BAR 及多个数值指标',
      );
      chart.plotMode = 'STACK';
    }
    if (spec.pivotRows !== undefined) {
      const n = spec.pivotRows;
      check(
        type === 'TABLE' &&
          typeof n === 'number' &&
          Number.isInteger(n) &&
          n > 0 &&
          n < dimensions.length &&
          !dataset.limit &&
          !spec.sort,
        'pivotRows 需要 TABLE，行列维度均非空，不与 sort 或 limit 组合',
      );
      chart.pivot = {
        rowIds: dimensions.slice(0, n),
        columnIds: dimensions.slice(n),
        metricIds: metrics,
        interactive: false,
        rowTotal: false,
        columnTotal: false,
        rowSubtotals: false,
        columnSubtotals: false,
        position: 'END',
        subtotalLabel: '小计',
        totalLabel: '总计',
        emptyText: '—',
        rowSort: 'ASC',
        columnSort: 'ASC',
      };
    }
    const issue = projectionError(chart, dataset, catalog);
    check(!issue, issue || '展示字段无效');
    if (design.layoutRows?.length)
      check(
        appendLayoutItem(design, { type: 'CHART', componentId: chart.id }),
        '当前布局无法容纳新图',
      );
  }
  const issues = validateReportDesign(design, catalog);
  check(!issues.length, issues[0] ?? '配置无效');
  return design;
}

export function previewSummary(
  data: {
    rows: unknown[][];
    hasMore?: boolean;
    stats?: { total?: number; pageIndex?: number };
  },
  labels: string[],
) {
  check(
    labels.length >= 2 &&
      data.rows.every((row) => row.length === labels.length),
    '列与结果不符',
  );
  const partial =
    data.hasMore ||
    (data.stats?.total ?? 0) > data.rows.length ||
    (data.stats?.pageIndex ?? 1) !== 1 ||
    data.rows.length > 12;
  const rows = data.rows.slice(0, 12).map((row) =>
    row.map((value) => {
      if (
        (typeof value === 'number' && Number.isFinite(value)) ||
        value == null
      )
        return value;
      check(
        typeof value === 'string' &&
          value.length <= 80 &&
          !protectedReportValue.test(value),
        '内容不适合分享，请在原页面查看',
      );
      return value;
    }),
  );
  return [
    partial
      ? '部分结果，不可全量核对'
      : rows.length
        ? '完整查询结果，口径待核对'
        : '空结果，未核实',
    labels.join(' / '),
    JSON.stringify(rows),
  ].join(' ');
}

export function timeBounds(design: ReportPageDesign) {
  const entries = new Set<string>();
  for (const dataset of design.datasets) {
    for (const f of dataset.filters) {
      if (!f.literal || !/^\d{4}-\d{2}-\d{2}(?:T[\d:.]+)?$/.test(f.literal))
        continue;
      const midnight =
        f.operator === 'LE' && /T00:00(?::00(?:\.0+)?)?$/.test(f.literal);
      entries.add(
        f.name +
          ' ' +
          f.operator +
          ' ' +
          f.literal +
          (midnight
            ? '（含此日零点，跨日时请核对是否应使用 LT 或 dateRange）'
            : ''),
      );
    }
  }
  return [...entries].slice(0, 8).join('，');
}
