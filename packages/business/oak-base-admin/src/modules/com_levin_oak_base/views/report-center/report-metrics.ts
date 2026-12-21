import type {
  ReportPageDesign,
  ReportDatasetField,
  ReportFormula,
} from '../../api/report-definition-management-service';

export const metricOps = {
  ADD: '相加',
  SUB: '相减',
  MUL: '相乘',
  DIV: '相除',
  RATE: '比率（%）',
};
export interface MetricLink {
  dataset: string;
  target: string;
  left: string;
  right: string;
  op: keyof typeof metricOps;
}
export function metricCandidate(f: ReportDatasetField, root: string) {
  return (
    f.source === root &&
    !f.via &&
    !f.analysis &&
    !f.reduce &&
    !f.branches &&
    !f.coalesce &&
    !f.otherwise
  );
}

// 在受控公式中展开依赖，不解析脚本、不发起额外数据请求。先检查整批，再写入副本。
export function metricFormulas(design: ReportPageDesign) {
  const pending = new Map<ReportDatasetField, ReportFormula>();
  const links = design.metricLinks ?? [];
  if (!Array.isArray(links) || links.length > 128)
    throw Error('最多配置 128 个派生指标');
  const targets = new Set(links.map((l) => l.dataset + ':' + l.target));
  if (targets.size !== links.length) throw Error('派生指标标识重复');
  for (const link of links) {
    const ds = design.datasets.find((d) => d.id === link.dataset);
    if (
      !ds ||
      ds.sharedDatasetId ||
      ds.aggregationMode ||
      !Object.hasOwn(metricOps, link.op)
    )
      throw Error('请检查派生指标的数据集和计算方式');
    const resolve = (id: string) => {
      const field = ds.fields.find((f) => f.fieldId === id);
      if (!field || !id || !metricCandidate(field, ds.root))
        throw Error('派生指标需要同一主对象的普通汇总字段，请重新选择 ' + id);
      return field;
    };
    const target = resolve(link.target);
    const op = (op: string, ...args: ReportFormula[]): ReportFormula => ({
      op,
      args,
    });
    function operand(id: string) {
      const f = resolve(id);
      const formula = pending.get(f);
      if (formula) return formula;
      if (targets.has(link.dataset + ':' + id))
        throw Error('派生指标存在循环或顺序错误，请先创建被引用的指标');
      if (
        f.formula ||
        !['SUM', 'COUNT', 'UNIQUE', 'AVG', 'MIN', 'MAX'].includes(f.aggregation)
      )
        throw Error('请选择普通汇总或已关联的派生指标');
      return op(f.aggregation, { op: 'FIELD', name: f.name });
    }
    const ratio = link.op === 'RATE';
    let formula = op(
      ratio ? 'DIV' : link.op,
      operand(link.left),
      operand(link.right),
    );
    if (ratio)
      formula = op(
        'ROUND',
        op('MUL', formula, { op: 'NUMBER', value: '100' }),
        { op: 'NUMBER', value: '2' },
      );
    let nodes = 0;
    const check = (n: ReportFormula, d = 0) => {
      if (++nodes > 64 || d > 8)
        throw Error('展开后的指标超过 64 项或 8 层，请简化计算');
      n.args?.forEach((a) => check(a, d + 1));
    };
    check(formula);
    pending.set(target, formula);
  }
  return pending;
}
export function refreshMetrics(design: ReportPageDesign) {
  for (const [field, formula] of metricFormulas(design)) {
    field.formula = JSON.parse(JSON.stringify(formula));
    field.aggregation = 'CALC';
    field.formulaType = 'DECIMAL';
  }
}

// 后端可能调整 JSON 属性顺序。比较结构而非对象序列化次序。
export function metricError(design: ReportPageDesign) {
  const normalize = (node?: ReportFormula): unknown => [
    node?.op,
    node?.name,
    node?.value,
    node?.args?.map(normalize),
  ];
  try {
    for (const [field, formula] of metricFormulas(design)) {
      if (
        field.aggregation !== 'CALC' ||
        field.formulaType !== 'DECIMAL' ||
        JSON.stringify(normalize(field.formula)) !==
          JSON.stringify(normalize(formula))
      )
        return '指标已变更，请在派生指标中刷新计算或解除依赖';
    }
  } catch (e) {
    return e instanceof Error ? e.message : '派生指标无效';
  }
  return '';
}
