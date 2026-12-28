import type { Ref } from 'vue';
import type { ReportComponent, ReportDataset, ReportDatasetField, ReportDatasetFilter, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { manyValues, noValue, operators } from './report-operators';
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
  function filterOperatorOptions(dataset: ReportDataset, filter: ReportDatasetFilter) {
    if (filter.context === 'AUTHORIZED_ORG_IDS' || filter.context === 'AUTHORIZED_USER_IDS') return [{ label: '属于', value: 'IN' }];
    return operators(filterFieldType(dataset, filter), isExternalReportDataSource(dataset.dataSourceId))
      .filter(o=>filter.compareField==null || ['EQ','NE','LT','LE','GT','GE'].includes(o.value));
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
    const variables = !isExternalReportDataSource(dataset.dataSourceId) && dataset.root!=='dailyAccess'
      ? catalogFor(dataset).filterVariables : undefined;
    if (field?.type === 'ENUM') return [
      { label: '页面共享条件', value: 'PARAMETER' },
      ...(field.choices || []).map((choice) => ({ label: choice.label, value: `LITERAL:${choice.value}` })),
    ];
    return [
      { label: '页面共享条件', value: 'PARAMETER' },
      ...(dataset.root!=='dailyAccess' && field && ['DATE','DATETIME'].includes(field.type) ? [{label:'动态日期',value:'PERIOD'}]:[]),
      ...(dataset.root!=='dailyAccess' && field && !['ENUM','ORGANIZATION'].includes(field.type) &&
        catalogFor(dataset).sources.find(s=>s.id===filter.source)?.fields.some(f=>f.type===field.type && f.id!==field.id)
        ? [{label:'另一个字段',value:'FIELD'}]:[]),
      ...(['STRING', 'INTEGER', 'DECIMAL', 'DATE', 'DATETIME', 'BOOLEAN'].includes(field?.type || '')
        ? [{ label: '固定值', value: 'FIXED' }] : []),
      ...(variables?.length ? variables.filter(v=>v.type===field?.type).map(v=>({label:v.title,value:v.id})) : []),
      ...(!variables?.length && field?.type === 'STRING'
        ? [
            ...reportTextContextOptions,
            ...(isExternalReportDataSource(dataset.dataSourceId) ? [
              { label: '我的组织', value: 'CURRENT_ORG_ID' },
              { label: '我有权限的组织', value: 'AUTHORIZED_ORG_IDS' },
            ] : []),
          ]
        : []),
      ...(!variables?.length && field?.type === 'ORGANIZATION'
        ? [
            { label: '我的组织', value: 'CURRENT_ORG_ID' },
            { label: '我有权限的组织', value: 'AUTHORIZED_ORG_IDS' },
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
    delete filter.period; delete filter.days; delete filter.compareField;
    if (value==='PERIOD' || value==='FIELD') {
      delete filter.context; delete filter.parameter; delete filter.boundary; delete filter.literal; delete filter.literals;
      if (!['EQ','NE','LT','LE','GT','GE'].includes(filter.operator) || value==='PERIOD') filter.operator='EQ';
      if (value==='PERIOD') filter.period='TODAY';
      else filter.compareField=catalogFor(dataset).sources.find(s=>s.id===filter.source)?.fields
        .find(f=>f.id!==filter.name && f.type===filterFieldType(dataset,filter))?.id ?? '';
    } else if (value === 'PARAMETER') {
      delete filter.context;
      delete filter.literal;
      if (filter.operator === 'IN') filter.operator = 'EQ';
      const used = new Set(dataset.filters.map((item) => item.parameter));
      let index = 1;
      while (used.has(`condition${index}`)) index += 1;
      filter.parameter = `condition${index}`;
    } else if (
      isReportTextContext(value) || ['CURRENT_ORG_ID', 'AUTHORIZED_ORG_IDS'].includes(value) || catalogFor(dataset).filterVariables?.some(v=>v.id===value)
    ) {
      delete filter.parameter;
      delete filter.literal;
      delete filter.boundary;
      const variable=catalogFor(dataset).filterVariables?.find(v=>v.id===value);
      if (!variable?.groupable || isExternalReportDataSource(dataset.dataSourceId)) delete filter.groupPath;
      filter.context = value as NonNullable<ReportDatasetFilter['context']>;
      filter.operator = variable?.operator ?? (value === 'AUTHORIZED_ORG_IDS' ? 'IN' : 'EQ');
    } else if (value === 'FIXED') {
      delete filter.parameter;
      delete filter.context;
      delete filter.boundary;
      filter.literal = '';
      if (filter.operator === 'IN') filter.operator = 'EQ';
    } else if (value.startsWith('LITERAL:')) {
      delete filter.parameter;
      delete filter.context;
      delete filter.boundary;
      filter.literal = value.slice('LITERAL:'.length);
      if (filter.operator !== 'NE') filter.operator = 'EQ';
    }
    cleanBindings(dataset);
  }

  function changeFilterField(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
    if (props.disabled) return;
    changeField(filter, value);
    delete filter.boundary;
    const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
    const first = field?.type === 'ENUM' ? field.choices?.[0] : undefined;
    filter.operator = 'EQ'; delete filter.literals;
    setFilterValue(dataset, filter, first ? `LITERAL:${first.value}` : 'PARAMETER');
  }

  function filterFieldType(dataset: ReportDataset, filter: ReportDatasetFilter) {
    return datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name)?.type;
  }

  function setFilterLiteral(filter: ReportDatasetFilter, value: unknown) {
    if (!props.disabled && filter.literal !== undefined && typeof value === 'string') filter.literal = value;
  }

  function setFilterOperator(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
    if (props.disabled || filter.context || filter.boundary || !filterOperatorOptions(dataset, filter).some(o => o.value === value)) return;
    if (manyValues(value) || noValue(value) || manyValues(filter.operator) || noValue(filter.operator)) {
      delete filter.parameter; delete filter.literal; delete filter.literals;
      if (manyValues(value)) filter.literals = [];
      else if (!noValue(value)) {
        if (filterFieldType(dataset, filter) === 'ORGANIZATION') setFilterValue(dataset, filter, 'PARAMETER');
        else filter.literal = '';
      }
      cleanBindings(dataset);
    }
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
