import type { ReportComponent, ReportDatasetFilter, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';

import { businessField } from './report-business-fields';
import { specialOperand } from './report-formula';
import { manyValues, noValue, validFixed } from './report-operators';
import { addDataset, addParameter } from './report-design';
import { validReportLiteral } from './report-literal';
import { ensureFieldIds } from './report-projection';
import { syncScopeConditions } from './report-scope-conditions';

export interface QuickChart {
  source: string;
  columns: string[];
  required?: string[];
  sortKey?: string;
  direction?: 'ASC'|'DESC';
  group: string;
  grain?: ReportDatasetField['grain'];
  operation: ReportDatasetField['aggregation'];
  metric: string;
  metricRule?: ReportDatasetField;
  filter: string;
  literal: string;
  operator?: ReportDatasetFilter['operator'];
  literals?: string[];
  starts?: { key: string; value: string }[];
}

export function emptyQuickChart(source = ''): QuickChart {
  return { source, columns: [], group: '', operation: 'NONE', metric: '', filter: '', literal: '' };
}

export function quickOperation(type: ReportComponent['type'], choice: QuickChart) {
  return type === 'TABLE' || choice.operation !== 'NONE' ? choice.operation : 'COUNT';
}

// 在临时列表构建标准定义。确认前不写入报表，也不修改已有数据。
export function buildQuickDataset(design: ReportPageDesign, catalog: ReportSourceCatalog,
  type: ReportComponent['type'], choice: QuickChart, advanced = false): ReportDataset {
  if (design.datasets.length >= 32) throw new Error('最多可使用 32 个数据集，请使用已有数据');
  const source = catalog.sources.find(item => item.id === choice.source);
  if (!source) throw new Error('请选择图表的业务来源');
  const used = new Set([source.id]);
  const field = (key: string) => {
    const target = businessField(catalog, source.id, key);
    if (!target) return;
    for (const edge of target.edges) {
      if (dataset.relations.includes(edge.id)) continue;
      if (used.has(edge.rightSource)) throw new Error('同一个对象只能选择一条关联路径，请取消另一条路径的字段');
      if (dataset.relations.length >= 7) throw new Error('最多关联七个对象，请减少关联字段');
      used.add(edge.rightSource);
      dataset.relations.push(edge.id);
      if (!choice.required?.includes(edge.id)) (dataset.leftRelations ??= []).push(edge.id);
    }
    return target;
  };
  const dataset = addDataset({ ...design, datasets: [...design.datasets] }, source.id);
  const add = (id: string, aggregation: QuickChart['operation']) => {
    const selected = field(id);
    if (!selected) throw new Error('字段不可用，请重新选择');
    dataset.fields.push({ source: selected.source, name: selected.id, aggregation });
  };
  const operation = quickOperation(type, choice);
  if (operation === 'NONE') {
    if (!advanced && !choice.columns.length) throw new Error('请选择至少一个展示字段');
    if (choice.columns.length > 64 || new Set(choice.columns).size !== choice.columns.length)
      throw new Error('最多选择 64 个不同的展示字段');
    for (const id of choice.columns) add(id, 'NONE');
  } else {
    if (type !== 'METRIC' && (choice.group || (!advanced && type !== 'TABLE'))) {
      const group = field(choice.group);
      if (!group) throw new Error('请选择按什么分组');
      add(group.key, 'NONE');
      if (choice.grain && ['DATE', 'DATETIME'].includes(group.type)) dataset.fields[0]!.grain = choice.grain;
    }
    if (choice.metric || !advanced) {
      const metric = field(choice.metric);
      if (!metric) throw new Error('请选择统计字段');
      if (!['COUNT','UNIQUE'].includes(operation) && !['INTEGER', 'DECIMAL'].includes(metric.type)) throw new Error('该统计方式需要数值字段');
      add(metric.key, operation);
      const rule=choice.metricRule;
      if(rule?.branches){
        const branch=rule.branches[0];
        const fields=catalog.sources.find(s=>s.id===metric.source)?.fields??[];
        if(rule.source!==metric.source || rule.name!==metric.id || rule.branches.length!==1 ||
          branch?.result.mode!=='FIELD' || rule.otherwise?.mode!=='NULL' || !branch.conditions.length ||
          branch.conditions.some(test=>{
            const target=fields.find(f=>f.id===test.name && metric.source===test.source);
            return !target || !(specialOperand(test,fields) || validFixed(target,test,false,true));
          }))throw new Error('请检查统计条件的字段、比较方式和值');
        const output=dataset.fields.at(-1)!;
        output.branches=JSON.parse(JSON.stringify(rule.branches));
        output.otherwise={mode:'NULL'};
      }
    }
  }
  if (choice.sortKey) {
    const target = field(choice.sortKey);
    const column = dataset.fields.findLast(item=>item.source===target?.source && item.name===target?.id);
    if (!column) throw new Error('请先将排序字段加入展示、分组或统计，或清除排序');
    column.sort=choice.direction??'DESC';
    column.nulls='LAST';
  }
  if (choice.filter) {
    const target = field(choice.filter);
    if (!target) throw new Error('筛选字段不可用');
    const operator = choice.operator ?? 'EQ';
    const filter = { source: target.source, name: target.id, operator,
      ...(noValue(operator) ? {} : manyValues(operator) ? { literals: choice.literals } : { literal: choice.literal }) };
    if (!validFixed(target, filter)) throw new Error('请检查筛选值和操作符，文本匹配不支持通配符或反斜线');
    dataset.filters.push(filter);
  }
  if (design.parameters.length + (choice.starts?.length ?? 0) > 32) throw new Error('最多设置 32 个可调整条件');
  choice.starts?.forEach(({ key, value }, index) => {
    const item = field(key);
    if (!item || !['DATE','DATETIME'].includes(item.type) || (value && !validReportLiteral(value, item.type)))
      throw new Error('请检查起始时间');
    dataset.filters.push({ source: item.source, name: item.id, operator: 'GE', parameter: 'start' + (index + 1) });
  });
  const many = catalog.relations.filter(edge => dataset.relations.includes(edge.id) && edge.multipliesLeft);
  if (!advanced && many.length > 1) throw new Error('同时展开多组明细会重复记录，请只选一组明细');
  const edge = many[0];
  if (!advanced && edge && dataset.fields.some(f => f.aggregation !== 'NONE' &&
      (edge.leftSource !== dataset.root || !edge.leftPrimaryKey || f.source !== edge.rightSource)))
    throw new Error('展开明细会重复统计，请改为统计直接关联的明细，或在高级编辑中按事实去重');
  syncScopeConditions(dataset, catalog);
  ensureFieldIds(design, dataset);
  return dataset;
}

export function bindStarts(design: ReportPageDesign, dataset: ReportDataset, chart: ReportComponent,
  catalog: ReportSourceCatalog, choice: QuickChart) {
  choice.starts?.forEach(({ key, value }, index) => {
    const item = businessField(catalog, choice.source, key);
    const local = 'start' + (index + 1);
    if (!item || (item.type !== 'DATE' && item.type !== 'DATETIME') || chart.bindings[local] ||
      !dataset.filters.some(f => f.parameter === local && f.source === item.source && f.name === item.id && f.operator === 'GE' && !f.boundary)) return;
    const param = addParameter(design);
    param.type = item.type;
    param.owner = chart.id;
    param.title = (item.label + ' · 起始时间').slice(0, 128);
    if (value) param.defaultValue = item.type === 'DATETIME' && value.length === 16 ? value + ':00' : value;
    chart.bindings[local] = param.key;
    dataset.parameterBindings ??= {};
  });
}
