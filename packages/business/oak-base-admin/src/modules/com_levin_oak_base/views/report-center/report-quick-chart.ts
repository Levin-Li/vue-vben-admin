import type { ReportComponent, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';

import { addDataset } from './report-design';
import { validReportLiteral } from './report-literal';
import { ensureFieldIds } from './report-projection';
import { syncScopeConditions } from './report-scope-conditions';

export interface QuickChart {
  source: string;
  columns: string[];
  group: string;
  grain?: ReportDatasetField['grain'];
  operation: ReportDatasetField['aggregation'];
  metric: string;
  filter: string;
  literal: string;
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
  const field = (id: string) => source.fields.find(item => item.id === id);
  const dataset = addDataset({ ...design, datasets: [...design.datasets] }, source.id);
  const add = (id: string, aggregation: QuickChart['operation']) => {
    if (!field(id)) throw new Error('字段不可用，请重新选择');
    dataset.fields.push({ source: source.id, name: id, aggregation });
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
      add(group.id, 'NONE');
      if (choice.grain && ['DATE', 'DATETIME'].includes(group.type)) dataset.fields[0]!.grain = choice.grain;
    }
    if (choice.metric || !advanced) {
      const metric = field(choice.metric);
      if (!metric) throw new Error('请选择统计字段');
      if (operation !== 'COUNT' && !['INTEGER', 'DECIMAL'].includes(metric.type)) throw new Error('该统计方式需要数值字段');
      add(metric.id, operation);
    }
  }
  if (choice.filter) {
    const target = field(choice.filter);
    if (!target || !(target.type === 'ENUM' ? target.choices?.some(c => c.value === choice.literal)
      : validReportLiteral(choice.literal, target.type))) throw new Error('请填写有效的筛选值，或清除筛选字段');
    dataset.filters.push({ source: source.id, name: target.id, operator: 'EQ', literal: choice.literal });
  }
  syncScopeConditions(dataset, catalog);
  ensureFieldIds(design, dataset);
  return dataset;
}
