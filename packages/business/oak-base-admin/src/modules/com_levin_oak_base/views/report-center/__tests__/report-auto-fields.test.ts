import { expect, it } from 'vitest';
import { addComponent, addDataset, newReportDesign } from '../report-design';
import { adaptChartFields, projectionError, setDisplayFields } from '../report-projection';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

const catalog: ReportSourceCatalog = {relations:[],sources:[{id:'sales',title:'销售',fields:[
  {id:'day',title:'日期',type:'DATE'}, {id:'area',title:'地区',type:'STRING'},
  {id:'code',title:'编号',type:'INTEGER'}, {id:'amount',title:'金额',type:'DECIMAL'},
]}]};
function setup() {
  const design = newReportDesign('趋势');
  const dataset = addDataset(design, 'sales');
  for (const name of ['amount','day','area','code'])
    dataset.fields.push({name,source:'sales',fieldId:name,aggregation:'NONE'});
  const chart = addComponent(design,dataset.id);
  chart.type='LINE';
  return {chart,dataset};
}
it('明细按类型分配，调整数值编号时不改原查询', () => {
  const {chart,dataset}=setup();
  const before=JSON.stringify(dataset);
  adaptChartFields(chart,dataset,catalog);
  expect(chart.chartSelection).toMatchObject({defaultDimensions:['day','area'],defaultMetrics:['amount','code']});
  expect(projectionError(chart,dataset,catalog)).toBe('');
  setDisplayFields(chart,['area','code'],['amount']);
  adaptChartFields(chart,dataset,catalog);
  expect(chart.selectedFields).toEqual(['area','code','amount']);
  expect(JSON.stringify(dataset)).toBe(before);
});
it('统计按定义匹配，数字分组不混入指标，增加计数后自动补齐', () => {
  const {chart,dataset}=setup();
  dataset.fields[0]!.aggregation='SUM';
  adaptChartFields(chart,dataset,catalog);
  expect(chart.selectedFields).toEqual(['day','area','code','amount']);
  dataset.fields.push({name:'area',source:'sales',fieldId:'count',aggregation:'COUNT'});
  adaptChartFields(chart,dataset,catalog);
  expect(chart.chartSelection?.defaultMetrics).toEqual(['amount','count']);
  expect(projectionError(chart,dataset,catalog)).toBe('');
  chart.type='PIE';
  adaptChartFields(chart,dataset,catalog);
  expect(projectionError(chart,dataset,catalog)).toContain('饼图');
  expect(chart.selectedFields).toHaveLength(5);
});
