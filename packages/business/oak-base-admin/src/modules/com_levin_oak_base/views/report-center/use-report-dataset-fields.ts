import type { Ref } from 'vue';
import type { ReportDataset, ReportDatasetField, ReportDatasetFilter, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { ref } from 'vue';
import { message } from 'ant-design-vue';
import { assignRole,modeOf,roles } from './report-join-rules';
import { datasetFields } from './report-design';
import { renewFieldId } from './report-projection';
import { isExternalReportDataSource } from './report-source-kind';

/** 管理字段选择、顺序、时间粒度与统计方式，字段语义变化后更新引用。 */
export function useReportDatasetFields(
  design: Ref<ReportPageDesign>,
  catalogFor: (dataset?: ReportDataset) => ReportSourceCatalog,
  cleanBindings: (dataset: ReportDataset) => void,
) {
  const bulkFields = ref<Record<string, string[]>>({});
  // 步骤只影响当前编辑视图，不进入报表配置。
  type DatasetStep = 'ALL' | 'RELATIONS' | 'FIELDS' | 'FILTERS' | 'RESULT';
  const datasetSteps = ref<Record<string, DatasetStep>>({});
  const datasetStepOptions: Array<{ label: string; value: DatasetStep }> = [
    { label: '全部配置', value: 'ALL' },
    { label: '1 关联来源', value: 'RELATIONS' },
    { label: '2 字段与统计', value: 'FIELDS' },
    { label: '3 筛选条件', value: 'FILTERS' },
    { label: '4 统计后筛选与排序', value: 'RESULT' },
  ];
  function showDatasetStep(id: string, step: DatasetStep) {
    return !datasetSteps.value[id] || datasetSteps.value[id] === 'ALL' || datasetSteps.value[id] === step;
  }

  const aggregations = [
    { label: '直接显示 / 分组', value: 'NONE' },
    { label: '求和', value: 'SUM' },
    { label: '计数', value: 'COUNT' },
    { label: '平均值', value: 'AVG' },
    { label: '最小值', value: 'MIN' },
    { label: '最大值', value: 'MAX' },
  ];

  // 字段选项始终来自后端登记的受信目录。
  function fieldOptions(dataset: ReportDataset) {
    return datasetFields(dataset, catalogFor(dataset)).map((field) => ({
      label: `${field.sourceTitle} / ${field.title}${field.description ? `（${field.description}）` : ''}`,
      value: `${field.source}:${field.id}`,
    }));
  }


  function unusedFieldOptions(dataset: ReportDataset) {
    const used = new Set(dataset.fields.map((field) => `${field.source}:${field.name}`));
    return fieldOptions(dataset).filter((option) => !used.has(option.value));
  }

  function reconcileBulkFields(dataset: ReportDataset) {
    const available = new Set(unusedFieldOptions(dataset).map((option) => option.value));
    bulkFields.value[dataset.id] = (bulkFields.value[dataset.id] || []).filter((value) => available.has(value));
  }

  function appendSelectedFields(dataset: ReportDataset) {
    const selected = bulkFields.value[dataset.id] || [];
    const available = new Set(unusedFieldOptions(dataset).map((option) => option.value));
    if (!selected.length || selected.some((value) => !available.has(value)) || new Set(selected).size !== selected.length) {
      message.warning('请选择当前可用且尚未添加的字段');
      return;
    }
    if (dataset.fields.length + selected.length > 64) {
      message.warning('一个数据集最多可添加 64 个展示字段');
      return;
    }
    for (const value of selected) {
      const [source, name] = value.split(':');
      if (source && name) {
        const field:ReportDatasetField={source,name,aggregation:'NONE'};
        attachRole(dataset,field); dataset.fields.push(field);
      }
    }
    bulkFields.value[dataset.id] = [];
  }


  function setDatasetTitle(dataset: ReportDataset, value: string) {
    if (value.length === 0) delete dataset.title;
    else dataset.title = value;
  }

  function changeField(
    target: ReportDatasetField | ReportDatasetFilter,
    value: string,
  ) {
    const [source, name] = value.split(':');
    if (source && name) {
      target.source = source;
      target.name = name;
      if ('aggregation' in target) delete target.grain;
    }
  }

  function attachRole(dataset:ReportDataset,field:ReportDatasetField) {
    const paths=roles(dataset,catalogFor(dataset),field.source);
    if(paths.length===1 && modeOf(dataset,paths[0]!.id)==='SUMMARY')assignRole(dataset,field,paths[0]!.id);
  }
  function changeProjectionField(dataset: ReportDataset, field: ReportDatasetField, value: string) {
    if (`${field.source}:${field.name}` !== value) { delete field.title; delete field.analysis; delete field.reduce; delete field.via; delete field.formula; delete field.formulaType; delete field.coalesce; delete field.branches; delete field.otherwise; renewFieldId(design.value, dataset, field); }
    changeField(field, value);
    if(!field.via)attachRole(dataset,field);
    delete field.grainParameter;
    if (!aggregationOptions(dataset, field).some((option) => option.value === field.aggregation)) field.aggregation = 'NONE';
    if (!isNumericField(dataset, field)) { delete field.display; delete field.unit; }
    reconcileBulkFields(dataset);
    cleanBindings(dataset);
  }

  function isDateField(dataset: ReportDataset, field: ReportDatasetField) {
    const metadata = datasetFields(dataset, catalogFor(dataset)).find((item) => item.source === field.source && item.id === field.name);
    return !field.reduce && !field.formula && field.aggregation === 'NONE' && (metadata?.type === 'DATE' || metadata?.type === 'DATETIME');
  }

  function setGrain(dataset: ReportDataset, field: ReportDatasetField, value: string) {
    // 粒度改变会改变维度含义，不能让图表继续引用原字段标识。
    const previous = field.grainParameter ? 'PARAMETER' : field.grain || 'NONE';
    if (previous === value) return;
    renewFieldId(design.value, dataset, field);
    if (value === 'PARAMETER') {
      delete field.grain;
      const used = new Set([...dataset.filters.map((item) => item.parameter), ...dataset.fields.map((item) => item.grainParameter)]);
      let index = 1;
      while (used.has(`grain${index}`)) index += 1;
      field.grainParameter = `grain${index}`;
    } else {
      delete field.grainParameter;
      if (value === 'DAY' || value === 'MONTH' || value === 'YEAR' || value === 'QUARTER' || value === 'WEEK') field.grain = value;
      else delete field.grain;
    }
    cleanBindings(dataset);
  }

  function appendField(dataset: ReportDataset) {
    // 优先选择尚未展示的字段；全部使用后仍允许重复以配置不同聚合。
    const available = datasetFields(dataset, catalogFor(dataset));
    const first = available.find((candidate) => !dataset.fields.some((field) =>
      field.source === candidate.source && field.name === candidate.id)) || available[0];
    if (first) {
      dataset.fields.push({
        source: first.source,
        name: first.id,
        aggregation: 'NONE',
      });
      attachRole(dataset,dataset.fields.at(-1)!);
      reconcileBulkFields(dataset);
    }
  }

  function moveField(dataset: ReportDataset, index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= dataset.fields.length) return;
    const [field] = dataset.fields.splice(index, 1);
    if (field) dataset.fields.splice(target, 0, field);
  }

  function setDatasetLimit(dataset: ReportDataset, value: number | string | null) {
    if (value === null || value === '') delete dataset.limit;
    else dataset.limit = Number(value);
  }

  function isNumericField(dataset: ReportDataset, field: ReportDatasetField) {
    const metadata = datasetFields(dataset, catalogFor(dataset)).find(
      (item) => item.source === field.source && item.id === field.name,
    );
    return (
      !!field.reduce || ['COUNT','UNIQUE','CALC'].includes(field.aggregation) ||
      ['INTEGER','DECIMAL'].includes(field.formulaType ?? metadata?.type ?? '')
    );
  }

  function aggregationOptions(dataset: ReportDataset, field: ReportDatasetField) {
    // 字段和每一跳关联使用同一次解析的目录。
    const currentCatalog = catalogFor(dataset);
    const type = field.reduce?'DECIMAL':field.formulaType ?? datasetFields(dataset, currentCatalog).find((item) => item.source === field.source && item.id === field.name)?.type;
    if (!type) return [];
    if (isExternalReportDataSource(dataset.dataSourceId) && (!field.reduce && field.source !== dataset.root
        || dataset.relations.some((id) => modeOf(dataset,id)==='JOIN' && currentCatalog.relations.find((item) => item.id === id)?.multipliesLeft !== false)))
      return aggregations.filter((option) => option.value === 'NONE');
    if (field.aggregation === 'CALC') return [{label:'汇总公式',value:'CALC'}];
    const choices = dataset.root === 'dailyAccess' || dataset.aggregationMode ? aggregations : [...aggregations, {label:'去重计数',value:'UNIQUE'}];
    if (type === 'ENUM' || type === 'BOOLEAN') return choices.filter((option) => ['NONE', 'COUNT','UNIQUE'].includes(option.value));
    if (type !== 'INTEGER' && type !== 'DECIMAL') return choices.filter((option) => !['SUM', 'AVG'].includes(option.value));
    return choices;
  }

  function changeDisplay(field: ReportDatasetField, value: string) {
    if (value === 'MONEY' || value === 'QUANTITY' || value === 'PLAIN') {
      field.display = value;
      if (value === 'PLAIN') delete field.unit;
    } else {
      delete field.display;
      delete field.unit;
    }
  }

  function changeSort(field: ReportDatasetField, value: string) {
    if (value === 'ASC' || value === 'DESC') field.sort = value;
    else { delete field.sort; delete field.sortPriority; delete field.nulls; }
  }

  function aggregationChanged(dataset: ReportDataset, field: ReportDatasetField) {
    renewFieldId(design.value, dataset, field);
    if (field.aggregation === 'NONE') delete field.analysis;
    if (field.aggregation !== 'NONE') { delete field.grain; delete field.grainParameter; cleanBindings(dataset); }
    if (['COUNT','UNIQUE'].includes(field.aggregation) && field.display === 'MONEY') {
      delete field.display;
      delete field.unit;
    }
    if (field.aggregation !== 'COUNT' && !field.display) delete field.unit;
  }

  return {
    bulkFields,
    datasetSteps,
    datasetStepOptions,
    showDatasetStep,
    fieldOptions,
    unusedFieldOptions,
    reconcileBulkFields,
    appendSelectedFields,
    setDatasetTitle,
    changeField,
    changeProjectionField,
    isDateField,
    setGrain,
    appendField,
    moveField,
    setDatasetLimit,
    isNumericField,
    aggregationOptions,
    changeDisplay,
    changeSort,
    aggregationChanged,
  };
}
