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
