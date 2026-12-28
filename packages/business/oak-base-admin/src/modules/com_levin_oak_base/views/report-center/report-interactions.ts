import type {
  ReportComponent,
  ReportPageDesign,
  ReportSourceCatalog,
  ReportInteraction,
  ReportParameterType,
} from '../../api/report-definition-management-service';

const types: Record<string, ReportParameterType> = {
  STRING: 'TEXT',
  INTEGER: 'NUMBER',
  DECIMAL: 'NUMBER',
  BOOLEAN: 'BOOLEAN',
  DATE: 'DATE',
  DATETIME: 'DATETIME',
};
export function groupingFields(
  design: ReportPageDesign,
  component: ReportComponent,
  catalog: ReportSourceCatalog,
) {
  const dataset = design.datasets.find((d) => d.id === component.dataset);
  return (
    dataset?.fields.flatMap((field) => {
      const meta = catalog.sources
        .find((source) => source.id === field.source)
        ?.fields.find((item) => item.id === field.name);
      const type =
        meta &&
        types[field.grain ? 'STRING' : (field.formulaType ?? meta.type)];
      if (
        !meta ||
        !type ||
        !field.fieldId ||
        field.aggregation !== 'NONE' ||
        (component.selectedFields &&
          !component.selectedFields.includes(field.fieldId))
      )
        return [];
      return [
        { id: field.fieldId, label: field.title || meta.title, type, field },
      ];
    }) ?? []
  );
}

export function targets(
  design: ReportPageDesign,
  source: ReportComponent,
  mode: ReportInteraction['mode'],
) {
  return design.components.filter((item) => {
    if (item.queryOnly || item.id === source.id || item.type === 'DECORATION') return false;
    const ds = design.datasets.find((d) => d.id === item.dataset);
    return (
      ds &&
      ds.filterMatch !== 'ANY' &&
      (mode === 'LINK' ||
        (item.type === 'TABLE' &&
          !item.pivot &&
          !ds.limit &&
          ds.fields.every((f) => f.aggregation === 'NONE')))
    );
  });
}

export function localKeys(
  design: ReportPageDesign,
  id: string,
  type?: ReportParameterType,
) {
  const target = design.components.find((c) => c.id === id);
  const ds = design.datasets.find((d) => d.id === target?.dataset);
  if (!target || !ds || !type) return [];
  return design.parameters.filter((p) => {
    if (p.owner !== target.id || type !== p.type) return false;
    const filters = ds.filters.filter(
      (f) => f.parameter && target.bindings[f.parameter] === p.key,
    );
    return (
      filters.length === 1 &&
      filters[0]?.operator === 'EQ' &&
      !filters[0].groupPath
    );
  });
}

export function interactionError(
  design: ReportPageDesign,
  source: ReportComponent,
  catalog: ReportSourceCatalog,
) {
  const fields = groupingFields(design, source, catalog);
  const keys = new Set<string>();
  let detail = '';
  for (const action of source.interactions ?? []) {
    const selected = fields.find((f) => f.id === action.fieldId);
    if (
      !selected ||
      keys.has(action.key) ||
      !targets(design, source, action.mode).some(
        (t) => t.id === action.target,
      ) ||
      !localKeys(design, action.target, selected.type).some(
        (p) => p.key === action.key,
      )
    )
      return '请选择有效分组和匹配的图表私有等值条件，每个条件只能使用一次';
    if (action.mode === 'DRILL') {
      if (detail && detail !== action.target)
        return '一次点击只能打开一张明细表';
      detail = action.target;
    }
    keys.add(action.key);
  }
  return '';
}
