import type { Ref } from 'vue';
import type { ReportComponent, ReportDataset, ReportDatasetField, ReportDatasetFilter, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { datasetConditionFields } from './report-design';
import { isExternalReportDataSource } from './report-source-kind';
import { isReportTextContext, reportTextContextOptions } from './report-context-options';

/** 管理筛选常量、可信上下文、共享参数和边界变更。 */
export function useReportDatasetFilters(
  design: Ref<ReportPageDesign>, props: { disabled?: boolean },
  catalogFor: (dataset?: ReportDataset) => ReportSourceCatalog,
  changeField: (target: ReportDatasetField | ReportDatasetFilter, value: string) => void,
  removeBinding: (component: ReportComponent, key: string) => void,
  cleanBindings: (dataset: ReportDataset) => void,
) {
  const operators = [
    { label: '等于', value: 'EQ' },
    { label: '大于或等于', value: 'GE' },
    { label: '小于或等于', value: 'LE' },
  ];
  function filterOperatorOptions(dataset: ReportDataset, filter: ReportDatasetFilter) {
    if (filter.context === 'AUTHORIZED_ORG_IDS') return [...operators, { label: '属于', value: 'IN' }];
    const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
    return field?.type === 'BOOLEAN' || field?.type === 'ENUM' ? operators.filter((item) => item.value === 'EQ') : operators;
  }


  // 条件字段不因输出权限裁剪，但仍只能来自服务端受信目录。
  function conditionFieldOptions(dataset: ReportDataset) {
    return datasetConditionFields(dataset, catalogFor(dataset)).map((field) => ({
      label: `${field.sourceTitle} / ${field.title}${field.description ? `（${field.description}）` : ''}`,
      value: `${field.source}:${field.id}`,
    }));
  }


  function appendFilter(dataset: ReportDataset) {
    const first = datasetConditionFields(dataset, catalogFor(dataset))[0];
    if (!first) return;
    const used = new Set(dataset.filters.map((item) => item.parameter));
    let index = 1;
    while (used.has(`condition${index}`)) index += 1;
    dataset.filters.push({
      source: first.source,
      name: first.id,
      operator: 'EQ',
      ...(first.type === 'ENUM' && first.choices?.[0]
        ? { literal: first.choices[0].value }
        : { parameter: `condition${index}` }),
    });
  }

  function filterValueOptions(
    dataset: ReportDataset,
    filter: ReportDatasetFilter,
  ) {
    const field = datasetConditionFields(dataset, catalogFor(dataset)).find(
      (item) => item.source === filter.source && item.id === filter.name,
    );
    if (field?.type === 'ENUM') return [
      { label: '页面共享条件', value: 'PARAMETER' },
      ...(field.choices || []).map((choice) => ({ label: choice.label, value: `LITERAL:${choice.value}` })),
    ];
    return [
      { label: '页面共享条件', value: 'PARAMETER' },
      ...(['STRING', 'INTEGER', 'DECIMAL', 'DATE', 'DATETIME', 'BOOLEAN'].includes(field?.type || '')
        ? [{ label: '固定值', value: 'FIXED' }] : []),
      ...(field?.type === 'STRING'
        ? [
            ...reportTextContextOptions,
            ...(isExternalReportDataSource(dataset.dataSourceId) ? [
              { label: '当前用户组织', value: 'CURRENT_ORG_ID' },
              { label: '当前授权组织列表', value: 'AUTHORIZED_ORG_IDS' },
            ] : []),
          ]
        : []),
      ...(field?.type === 'ORGANIZATION'
        ? [
            { label: '当前用户组织', value: 'CURRENT_ORG_ID' },
            { label: '当前授权组织列表', value: 'AUTHORIZED_ORG_IDS' },
          ]
        : []),
    ];
  }

  function setFilterValue(
    dataset: ReportDataset,
    filter: ReportDatasetFilter,
    value: string,
  ) {
    if (props.disabled) return;
    if (value === 'PARAMETER') {
      delete filter.context;
      delete filter.literal;
      if (filter.operator === 'IN') filter.operator = 'EQ';
      const used = new Set(dataset.filters.map((item) => item.parameter));
      let index = 1;
      while (used.has(`condition${index}`)) index += 1;
      filter.parameter = `condition${index}`;
    } else if (
      isReportTextContext(value) || ['CURRENT_ORG_ID', 'AUTHORIZED_ORG_IDS'].includes(value)
    ) {
      delete filter.parameter;
      delete filter.literal;
      delete filter.boundary;
      filter.context = value as NonNullable<ReportDatasetFilter['context']>;
      filter.operator = value === 'AUTHORIZED_ORG_IDS' ? 'IN' : 'EQ';
    } else if (value === 'FIXED') {
      delete filter.parameter;
      delete filter.context;
      delete filter.boundary;
      filter.literal = '';
      if (['STRING', 'BOOLEAN'].includes(filterFieldType(dataset, filter) || '') || filter.operator === 'IN') filter.operator = 'EQ';
    } else if (value.startsWith('LITERAL:')) {
      delete filter.parameter;
      delete filter.context;
      delete filter.boundary;
      filter.literal = value.slice('LITERAL:'.length);
      filter.operator = 'EQ';
    }
    cleanBindings(dataset);
  }

  function changeFilterField(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
    if (props.disabled) return;
    changeField(filter, value);
    delete filter.boundary;
    const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
    const first = field?.type === 'ENUM' ? field.choices?.[0] : undefined;
    if (field?.type === 'BOOLEAN' || field?.type === 'ENUM') filter.operator = 'EQ';
    setFilterValue(dataset, filter, first ? `LITERAL:${first.value}` : 'PARAMETER');
  }

  function filterFieldType(dataset: ReportDataset, filter: ReportDatasetFilter) {
    return datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name)?.type;
  }

  function setFilterLiteral(filter: ReportDatasetFilter, value: unknown) {
    if (!props.disabled && filter.literal !== undefined && typeof value === 'string') filter.literal = value;
  }

  function setFilterOperator(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
    if (props.disabled || filter.context || filter.boundary ||
        (filter.literal !== undefined && ['STRING', 'ENUM', 'BOOLEAN'].includes(filterFieldType(dataset, filter) || ''))) return;
    if (filterOperatorOptions(dataset, filter).some((option) => option.value === value))
      filter.operator = value as ReportDatasetFilter['operator'];
  }

  function literalPlaceholder(dataset: ReportDataset, filter: ReportDatasetFilter) {
    switch (filterFieldType(dataset, filter)) {
      case 'DATE': return 'YYYY-MM-DD';
      case 'DATETIME': return 'YYYY-MM-DDTHH:mm[:ss]';
      case 'INTEGER': return '输入整数';
      case 'DECIMAL': return '输入小数';
      default: return '输入固定值';
    }
  }

  function isTimeFilter(dataset: ReportDataset, filter: ReportDatasetFilter) {
    const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
    return field?.type === 'DATE' || field?.type === 'DATETIME';
  }

  function setBoundary(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
    if (props.disabled || !filter.parameter || !isTimeFilter(dataset, filter)
      || !['START', 'END', 'NONE'].includes(value) || value === (filter.boundary || 'NONE')) return;
    const typeChanged = Boolean(filter.boundary) !== (value !== 'NONE');
    if (value === 'START' || value === 'END') {
      filter.boundary = value;
      filter.operator = value === 'START' ? 'GE' : 'LE';
    } else delete filter.boundary;
    if (!typeChanged) return;
    if (dataset.parameterBindings) delete dataset.parameterBindings[filter.parameter];
    for (const component of design.value.components.filter((item) => item.dataset === dataset.id))
      if (filter.parameter) removeBinding(component, filter.parameter);
  }

  return {
    filterOperatorOptions,
    conditionFieldOptions,
    appendFilter,
    filterValueOptions,
    setFilterValue,
    changeFilterField,
    filterFieldType,
    setFilterLiteral,
    setFilterOperator,
    literalPlaceholder,
    isTimeFilter,
    setBoundary,
  };
}
