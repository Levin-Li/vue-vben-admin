import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect,it } from 'vitest';
import Editor from '../report-analysis-editor.vue';
import { analysisErrors } from '../report-analysis';
import { newReportDesign,addDataset } from '../report-design';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

it('固定月份维度用于同比，复制分析指标使用不同标识，维度删除提示重新选择',async()=>{
  const design=reactive(newReportDesign('月度分析'));
  addDataset(design,'orders');
  const dataset=design.datasets[0]!;
  dataset.fields.push({name:'day',source:'orders',aggregation:'NONE',grain:'MONTH'},
    {name:'id',source:'orders',aggregation:'COUNT'});
  const catalog:ReportSourceCatalog={relations:[],sources:[{id:'orders',title:'订单',fields:[
    {id:'day',title:'日期',type:'DATE'},{id:'id',title:'编号',type:'STRING'},
  ]}]};
  const wrapper=mount(Editor,{props:{field:dataset.fields[1]!,dataset,design,catalog}});
  await wrapper.get('[aria-label="统计分析"]').setValue('YOY');
  expect(dataset.fields[1]?.analysis).toMatchObject({kind:'YOY',mode:'GROWTH',orderId:dataset.fields[0]?.fieldId});
  await wrapper.get('[aria-label="周期比较结果"]').setValue('DIFF');
  await wrapper.get('button').trigger('click');
  expect(dataset.fields[2]!.fieldId).not.toBe(dataset.fields[1]!.fieldId);
  expect(dataset.fields[2]?.analysis?.mode).toBe('DIFF');
  expect(analysisErrors(dataset)).toEqual([]);
  dataset.fields.splice(0,1);
  expect(analysisErrors(dataset).join()).toContain('重新选择');
});

it('条件分类可以对所有组排名，隐藏需要指定其他分组的选项',async()=>{
  const design=reactive(newReportDesign('分类'));
  const dataset=addDataset(design,'orders');
  dataset.fields.push({name:'name',source:'orders',fieldId:'category',aggregation:'NONE',coalesce:['name','nick']},
    {name:'id',source:'orders',fieldId:'num',aggregation:'COUNT'});
  const w=mount(Editor,{props:{field:dataset.fields[1]!,dataset,design,catalog:{sources:[],relations:[]}}});
  await w.get('[aria-label="统计分析"]').setValue('RANK');
  expect(analysisErrors(dataset)).toEqual([]);
  expect(w.find('[aria-label="分析分区"]').exists()).toBe(false);
  expect(w.find('option[value="YOY"]').exists()).toBe(false);
  dataset.fields[1]!.analysis!.partitionIds=['category'];
  expect(analysisErrors(dataset).join()).toContain('全部分组');
});

// 从可视化选择器切换计算，窗口参数只属于移动合计。
it('人工选择移动合计、累计占比并检查窗口边界',async()=>{
  const design=reactive(newReportDesign('月报'));
  addDataset(design,'orders');
  const dataset=design.datasets[0]!;
  dataset.fields.push({name:'day',source:'orders',aggregation:'NONE',grain:'MONTH'},
    {name:'id',source:'orders',aggregation:'COUNT'});
  const field=dataset.fields[1]!;
  const wrapper=mount(Editor,{props:{field,dataset,design,catalog:{sources:[],relations:[]}}});
  const select=wrapper.get('[aria-label="统计分析"]');
  await select.setValue('MOVING_SUM');
  expect(field.analysis).toEqual({kind:'MOVING_SUM',orderId:dataset.fields[0]?.fieldId,span:3});
  await wrapper.get('input[type="number"]').setValue(366);
  expect(analysisErrors(dataset).join()).toContain('365');
  await select.setValue('RUNNING_SHARE');
  expect(field.analysis).toEqual({kind:'RUNNING_SHARE',orderId:dataset.fields[0]?.fieldId});
  expect(analysisErrors(dataset)).toEqual([]);
});

it('限榜和期末余额只接受适用的业务参数',async()=>{
  const design=reactive(newReportDesign('分组分析'));
  addDataset(design,'orders');
  const dataset=design.datasets[0]!;
  dataset.fields.push({name:'day',source:'orders',aggregation:'NONE',grain:'MONTH'},
    {name:'amount',source:'orders',aggregation:'SUM'});
  const field=dataset.fields[1]!;
  const editor=mount(Editor,{props:{field,dataset,design,catalog:{sources:[],relations:[]}}});
  const select=editor.get('[aria-label="统计分析"]');
  await select.setValue('TOP_N');
  expect(field.analysis).toEqual({kind:'TOP_N',direction:'DESC',partitionIds:[],span:10});
  await editor.get('[aria-label="每组前几条"]').setValue(101);
  expect(analysisErrors(dataset).join()).toContain('分组限榜');
  await select.setValue('PERCENTILE');
  expect(field.analysis).toEqual({kind:'PERCENTILE',span:50,partitionIds:[]});
  await select.setValue('CLOSING_BALANCE');
  expect(field.analysis).toEqual({kind:'CLOSING_BALANCE',orderId:dataset.fields[0]?.fieldId});
  expect(analysisErrors(dataset)).toEqual([]);
  delete dataset.fields[0]!.grain;
  expect(analysisErrors(dataset).join()).toContain('重新选择');
});
