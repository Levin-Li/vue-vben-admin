import { stepError, type BusinessStep } from './report-business';
import type {
  ReportComponent,
  ReportPageDesign,
} from '../../api/report-definition-management-service';
export interface ColumnPair {
  left: number;
  right: number;
  aggregate?: 'SUM' | 'MIN' | 'MAX' | 'COUNT';
}
export interface ReportCombination {
  tree?: { parent: number; root: string };
  steps?: BusinessStep[];
  mode:
    | 'LOCAL'
    | 'EXCLUDE'
    | 'INTERSECT'
    | 'DESCENDANTS'
    | 'LEFT'
    | 'INNER'
    | 'UNION'
    | 'UNION_ALL';
  source: string;
  keys: ColumnPair[];
  columns: ColumnPair[];
}
export const combinationModes = {
  EXCLUDE: '排除另一批中出现的记录',
  INTERSECT: '只保留两批都有的记录',
  LOCAL: '只处理当前结果',
  DESCENDANTS: '选择组织及其全部下级',
  LEFT: '保留主表全部行',
  INNER: '只保留匹配行',
  UNION_ALL: '纵向追加全部行',
  UNION: '纵向追加并去重',
};
export function outputColumns(design: ReportPageDesign, c: ReportComponent) {
  const fields = design.datasets.find((d) => d.id === c.dataset)?.fields ?? [];
  return (
    c.selectedFields
      ? c.selectedFields.map((id) => fields.find((f) => f.fieldId === id))
      : fields
  ).map((field, i) => field?.title || field?.name || '第' + (i + 1) + '列');
}
export function eligibleTable(c: ReportComponent) {
  return (
    ['TABLE', 'LINE', 'BAR', 'PIE', 'METRIC'].includes(c.type) &&
    !c.treeFields &&
    !c.pivot &&
    !c.chartSelection &&
    !c.sheet
  );
}
export function combinationErrors(design: ReportPageDesign) {
  const errors: string[] = [];
  const byId = new Map(design.components.map((c) => [c.id, c]));
  for (const c of design.components) {
    const spec = c.combine;
    if (!spec) continue;
    const source = byId.get(spec.source);
    const path = new Set<string>();
    let item: ReportComponent | undefined = c;
    while (item?.combine && item.combine.mode !== 'LOCAL') {
      if (path.has(item.id) || path.size >= 8) {
        errors.push(c.title + ' 的表格组合存在循环或超过八层');
        break;
      }
      path.add(item.id);
      item = byId.get(item.combine.source);
    }
    if (
      !source ||
      !eligibleTable(source) ||
      !eligibleTable(c) ||
      !Object.hasOwn(combinationModes, spec.mode) ||
      !Array.isArray(spec.keys) ||
      !Array.isArray(spec.columns)
    ) {
      errors.push(c.title + ' 请选择有效的普通表格作为组合来源');
      continue;
    }
    const left = outputColumns(design, c).length,
      right = outputColumns(design, source).length;
    const union = spec.mode.startsWith('UNION');
    const pairs = [...spec.keys, ...spec.columns];
    const membership = ['INTERSECT', 'EXCLUDE'].includes(spec.mode);
    const local = spec.mode === 'LOCAL';
    if (!sameReportSource(design, c.dataset, source.dataset))
      errors.push(c.title + ' 请使用同一数据源中的报表数据');
    if (spec.steps || local) {
      const issue = stepError(spec.steps ?? [], left);
      if (issue) errors.push(c.title + ' ' + issue);
      if (local && (source !== c || spec.keys.length || spec.columns.length))
        errors.push('当前结果不能引用其他表格');
      if (local) continue;
    }
    const recursive = spec.mode === 'DESCENDANTS';
    if (
      recursive &&
      (!spec.tree ||
        !/^[a-zA-Z0-9._:-]{1,128}$/.test(spec.tree.root) ||
        !Number.isInteger(spec.tree.parent) ||
        spec.tree.parent < 0 ||
        spec.tree.parent >= right ||
        spec.keys.length !== 1 ||
        spec.columns.length ||
        spec.keys[0]?.right === spec.tree.parent)
    )
      errors.push(c.title + ' 请检查组织标识、上级标识与根组织');
    if (
      (membership
        ? !!spec.columns.length
        : !recursive && !spec.columns.length) ||
      spec.keys.length > 8 ||
      union !== (spec.keys.length === 0) ||
      (union && spec.columns.length !== left) ||
      pairs.some(
        (p) =>
          !p ||
          !Number.isInteger(p.left) ||
          !Number.isInteger(p.right) ||
          p.left < 0 ||
          p.right < 0 ||
          p.left >= left ||
          p.right >= right ||
          (p.aggregate &&
            (union ||
              spec.keys.includes(p) ||
              !['SUM', 'MAX', 'MIN', 'COUNT'].includes(p.aggregate))),
      ) ||
      new Set(pairs.map((p) => p.left)).size !== pairs.length
    )
      errors.push(c.title + ' 请检查匹配条件和列对应，目标列不能重复');
  }
  return errors;
}

// 旧报表未保存系统来源标识，仍按同一内置来源处理。
export function sameReportSource(
  design: ReportPageDesign,
  left: string,
  right: string,
) {
  const a = design.datasets.find((d) => d.id === left);
  const b = design.datasets.find((d) => d.id === right);
  return (
    !!a &&
    !!b &&
    (a.dataSourceId ?? '__system__') === (b.dataSourceId ?? '__system__')
  );
}

// 只删除由设计器创建且不再被任何最终图表引用的查询节点。
export function pruneQueryInputs(design: ReportPageDesign) {
  const used = new Set<string>();
  const index = new Map(design.components.map((c) => [c.id, c]));
  for (const chart of design.components) {
    if (chart.queryOnly) continue;
    let item: ReportComponent | undefined = chart;
    while (item?.combine && !used.has(item.combine.source)) {
      used.add(item.combine.source);
      item = index.get(item.combine.source);
    }
  }
  design.components = design.components.filter(
    (c) => !c.queryOnly || used.has(c.id),
  );
}
