import type {
  ReportComponent,
  ReportDatasetField,
  ReportDatasetFilter,
  ReportFormula,
  ReportPageDesign,
  ReportSource,
} from '../../api/report-definition-management-service';
import type { Sheet } from './report-sheet';

// 只登记字段职责，业务字段必须由当前授权目录选择，不根据同名列猜测。
export const roleLabels = {
  date: '业务日期',
  area: '区域',
  amount: '收入金额',
  refund: '退款金额',
  cost: '成本',
  seller: '销售员',
  customer: '客户标识',
  order: '订单号',
  budget: '预算金额',
  days: '天数',
  movement: '库存净变动',
};
export const recipes = [
  ['集团经营', 'date', 'amount'],
  ['销售排名', 'date', 'seller', 'amount'],
  ['客户价值', 'date', 'area', 'customer', 'amount', 'refund'],
  ['订单利润', 'date', 'order', 'amount', 'refund', 'cost'],
  ['财务利润', 'date', 'area', 'amount', 'cost'],
  ['年度预算', 'date', 'amount', 'budget'],
  ['账龄', 'date', 'days', 'amount'],
  ['库存', 'date', 'movement'],
  ['留存', 'date', 'customer'],
  ['流程效率', 'date', 'area', 'days'],
  ['驾驶舱', 'date', 'area', 'amount', 'refund'],
  ['外部数据库', 'date', 'area', 'amount'],
] as const;
export type Role = keyof typeof roleLabels;
export interface Recipe {
  scenario: string;
  year: number;
  startMonth: number;
  fields: Partial<Record<Role, string>>;
}
export function eligible(role: Role, type: string) {
  if (role === 'date') return type === 'DATE' || type === 'DATETIME';
  return (
    ['area', 'seller', 'customer', 'order'].includes(role) ||
    type === 'DECIMAL' ||
    type === 'INTEGER'
  );
}

// 用本地月序号生成半开区间，避免月末、闰年与浏览器时区改变边界。
export function recipeOperations(
  input: Recipe,
  source: ReportSource,
  dataset: string,
  external: boolean,
) {
  const { scenario, year, startMonth, fields: map } = input;
  const recipe = recipes.find((r) => r[0] === scenario);
  if (
    !recipe ||
    !map ||
    !Number.isInteger(year) ||
    year < 1001 ||
    year > 9998 ||
    !Number.isInteger(startMonth) ||
    startMonth < 1 ||
    startMonth > 12
  )
    throw Error('请核对分析类型、起始年和起始月份');
  const roles = recipe.slice(1) as Role[];
  if (Object.keys(map).some((k) => !roles.includes(k as Role)))
    throw Error('字段与分析类型不匹配');
  const name = (role: Role) => {
    const field = source.fields.find((f) => f.id === map[role]);
    if (!field || !eligible(role, field.type))
      throw Error('请重新选择' + roleLabels[role]);
    return field.id;
  };
  roles.forEach(name);
  const date = name('date');
  const timestamp =
    source.fields.find((f) => f.id === date)?.type === 'DATETIME';
  function start(offset: number) {
    const months = year * 12 + startMonth - 1 + offset;
    return (
      Math.floor(months / 12) +
      '-' +
      String((months % 12) + 1).padStart(2, '0') +
      '-01' +
      (timestamp ? 'T00:00:00' : '')
    );
  }
  const period = (from: number, to: number): ReportDatasetFilter[] => [
    { source: source.id, name: date, operator: 'GE', literal: start(from) },
    { source: source.id, name: date, operator: 'LT', literal: start(to) },
  ];
  const fields: ReportDatasetField[] = [];
  const filters = period(
    scenario === '集团经营' ? -12 : 0,
    scenario === '留存' ? 2 : 12,
  );
  function column(
    role: Role,
    aggregation: ReportDatasetField['aggregation'],
    title: string,
    extra: Partial<ReportDatasetField> = {},
  ) {
    const value = {
      source: source.id,
      name: name(role),
      fieldId: fields.length ? 'm' + fields.length : 'g',
      aggregation,
      title,
      ...extra,
    };
    fields.push(value);
    return value;
  }
  const group = (role: Role) =>
    column(
      role,
      'NONE',
      roleLabels[role],
      role === 'date' ? { grain: 'MONTH', sort: 'ASC' } : {},
    );
  const conditional = (
    from: number,
    to: number,
  ): Partial<ReportDatasetField> => ({
    branches: [
      { match: 'ALL', conditions: period(from, to), result: { mode: 'FIELD' } },
    ],
    otherwise: { mode: 'NULL' },
  });
  const field = (role: Role): ReportFormula => ({
    op: 'FIELD',
    name: name(role),
  });
  const op = (op: string, ...args: ReportFormula[]): ReportFormula => ({
    op,
    args,
  });
  const sum = (role: Role) => op('SUM', field(role));
  const ratio = (numerator: ReportFormula, denominator: ReportFormula) =>
    op(
      'ROUND',
      op('MUL', op('DIV', numerator, denominator), {
        op: 'NUMBER',
        value: '100',
      }),
      { op: 'NUMBER', value: '2' },
    );
  const calc = (title: string, formula: ReportFormula) =>
    column('amount', 'CALC', title, { formula, formulaType: 'DECIMAL' });
  const main: Partial<ReportComponent> = {
    dataset,
    title: scenario,
    type: 'TABLE',
  };
  const having = [];
  // 汇总比率从分子分母重算，金额为零时保留空值。库存从期初零余额起算。
  switch (scenario) {
    case '集团经营':
      column('amount', 'SUM', '上年收入', conditional(-12, 0));
      column('amount', 'SUM', '本年收入', conditional(0, 12));
      column('amount', 'CALC', '上年基数绝对值', {
        ...conditional(-12, 0),
        formulaType: 'DECIMAL',
        formula: op('ABS', op('SUM', { op: 'BASE' })),
      });
      main.sheet = growthSheet();
      break;
    case '销售排名':
      group('seller');
      column('amount', 'SUM', '销售额', { sort: 'DESC' });
      column('amount', 'SUM', '排名', {
        analysis: { kind: 'DENSE_RANK', direction: 'DESC' },
      });
      main.type = 'BAR';
      main.plotMode = 'HORIZONTAL';
      break;
    case '客户价值':
      group('area');
      column('customer', 'UNIQUE', '客户数');
      column('amount', 'SUM', '收入');
      column('refund', 'SUM', '退款');
      calc('净收入', op('SUB', sum('amount'), sum('refund')));
      break;
    case '订单利润':
      group('order');
      calc(
        '净利润',
        op('SUB', op('SUB', sum('amount'), sum('refund')), sum('cost')),
      );
      main.type = 'BAR';
      main.plotMode = 'WATERFALL';
      break;
    case '财务利润': {
      group('area');
      column('amount', 'SUM', '收入');
      column('cost', 'SUM', '成本');
      const profit = op('SUB', sum('amount'), sum('cost'));
      calc('毛利', profit);
      calc('毛利率（%）', ratio(profit, sum('amount')));
      break;
    }
    case '年度预算':
      group('date');
      column('budget', 'SUM', '预算');
      column('amount', 'SUM', '收入');
      calc('完成率（%）', ratio(sum('amount'), sum('budget')));
      main.type = 'BAR';
      main.plotMode = 'DUAL';
      main.selectedFields = ['g', 'm2', 'm3'];
      break;
    case '账龄':
      group('days').sort = 'ASC';
      column('amount', 'SUM', '逾期金额');
      filters.push({
        source: source.id,
        name: name('days'),
        operator: 'GT',
        literal: '30',
      });
      break;
    case '库存':
      group('date');
      column('movement', 'SUM', '净变动');
      column('movement', 'SUM', '期末余额', {
        analysis: { kind: 'RUNNING', orderId: 'g' },
      });
      main.type = 'LINE';
      break;
    case '留存':
      group('customer');
      column('customer', 'COUNT', '首月次数', conditional(0, 1));
      column('customer', 'COUNT', '次月次数', conditional(1, 2));
      having.push({ fieldId: 'm1', operator: 'GT', literal: '0' });
      break;
    case '流程效率':
      group('area');
      column('days', 'AVG', '平均耗时');
      column('days', 'CALC', '第 95 百分位', {
        formula: op(
          'PERCENTILE',
          { op: 'BASE' },
          { op: 'NUMBER', value: '0.95' },
        ),
        formulaType: 'DECIMAL',
      });
      break;
    case '驾驶舱':
      group('area');
      column('amount', 'SUM', '收入');
      column('refund', 'SUM', '退款');
      main.type = 'BAR';
      break;
    case '外部数据库':
      group('area');
      column('amount', 'SUM', '实付金额');
      column('amount', 'SUM', '占比', { analysis: { kind: 'SHARE' } });
      main.type = 'PIE';
      break;
  }
  // 以数据集标识派生稳定组件 ID，全部进入人工设计器原有校验和保存链路。
  const operations: object[] = [
    {
      dataset,
      set: {
        ...(!external ? { root: source.id } : {}),
        fields,
        filters,
        ...(having.length ? { having } : {}),
      },
    },
    { component: dataset + 'Chart', set: main },
    {
      component: dataset + 'Rows',
      set: { dataset, title: scenario + '核对', type: 'TABLE' },
    },
  ];
  if (scenario === '驾驶舱')
    operations.push({
      component: dataset + 'Share',
      set: {
        dataset,
        title: '区域收入占比',
        type: 'PIE',
        selectedFields: ['g', 'm1'],
      },
    });
  return operations;
}

// 同比按上年绝对值作分母。首期缺数据或分母为零的单元格保持空白。
function growthSheet(): Sheet {
  return [
    [
      {
        id: 'label',
        kind: 'TEXT',
        style: 'TITLE',
        span: 3,
        text: '本年、上年与同比',
      },
    ],
    [
      { id: 'a', kind: 'FIELD', style: 'VALUE', span: 1, field: 'm1' },
      { id: 'b', kind: 'FIELD', style: 'VALUE', span: 1, field: 'g' },
      { id: 'c', kind: 'SUB', style: 'VALUE', span: 1, left: 'a', right: 'b' },
    ],
    [
      {
        id: 'caption',
        kind: 'TEXT',
        style: 'TEXT',
        span: 1,
        text: '基数及同比',
      },
      { id: 'den', kind: 'FIELD', style: 'VALUE', span: 1, field: 'm2' },
      {
        id: 'rate',
        kind: 'RATE',
        style: 'TOTAL',
        span: 1,
        left: 'c',
        right: 'den',
      },
    ],
  ];
}

// 追加分析组件时继承同主对象、同连接上的公共条件。禁止依名称猜测关联表中的同名字段。
export function bindRequiredFilters(design: ReportPageDesign, id: string) {
  const target = design.datasets.find((ds) => ds.id === id);
  if (!target) return;
  const charts = design.components.filter((c) => c.dataset === id);
  for (const parameter of design.parameters.filter(
    (p) => p.requiredForAll && !p.owner,
  )) {
    const signatures = new Map<string, ReportDatasetFilter[]>();
    for (const c of design.components) {
      if (c.dataset === id || c.type === 'DECORATION') continue;
      const ds = design.datasets.find((d) => d.id === c.dataset);
      if (
        !ds ||
        ds.sharedDatasetId ||
        ds.root !== target.root ||
        (ds.dataSourceId || '__system__') !==
          (target.dataSourceId || '__system__')
      )
        continue;
      const filters = ds.filters.filter(
        (f) => f.parameter && c.bindings[f.parameter] === parameter.key,
      );
      if (!filters.length) continue;
      if (
        filters.some(
          (f) => f.source !== target.root || f.groupPath || f.context,
        ) ||
        ds.filterMatch === 'ANY'
      )
        throw Error(
          '请先核对公共条件的关联与分组：' + (parameter.title || parameter.key),
        );
      const normalized = filters
        .map((f) => ({
          source: f.source,
          name: f.name,
          operator: f.operator,
          ...(f.boundary ? { boundary: f.boundary } : {}),
        }))
        .sort((a, b) => String(a.boundary).localeCompare(String(b.boundary)));
      signatures.set(JSON.stringify(normalized), normalized);
    }
    if (signatures.size !== 1)
      throw Error(
        '无法唯一确定公共筛选字段，请先核对 ' +
          (parameter.title || parameter.key) +
          ' 的绑定',
      );
    const filters = [...signatures.values()][0]!;
    for (const filter of filters) {
      const key = 'shared' + target.filters.length;
      target.filters.push({ ...filter, parameter: key });
      for (const c of charts) c.bindings[key] = parameter.key;
    }
  }
}
