import type { ReportDatasetField, ReportSource } from '../../../api/report-definition-management-service';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect, it } from 'vitest';
import Editor from '../report-expression-editor.vue';
import { operators } from '../report-operators';

it('多分支按顺序调整，切换到首个非空值不保留旧分支', async () => {
  const field = reactive<ReportDatasetField>({ name: 'a', source: 's', aggregation: 'NONE' });
  const source: ReportSource = { id: 's', title: '业务', fields: [
    { id: 'a', type: 'STRING', title: '昵称' }, { id: 'b', type: 'STRING', title: '姓名' }, { id: 'c', type: 'DATE', title: '生日' },
  ] };
  const wrapper = mount(Editor, { props: { field, source } });
  const click = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!.trigger('click');
  await click('添加条件判断');
  await wrapper.get('[aria-label="分支操作符"]').setValue('PREFIX');
  await wrapper.get('[aria-label="分支比较值"]').setValue('王');
  await wrapper.get('[aria-label="分支结果"]').setValue('VALUE');
  await wrapper.get('[aria-label="分支固定值"]').setValue('甲');
  await click('＋ 分支'); await click('下移');
  expect(field.branches?.[1]).toMatchObject({ conditions: [{ operator: 'PREFIX', literal: '王' }], result: { mode: 'VALUE', value: '甲' } });
  await click('恢复原字段值'); await click('取第一个非空值');
  expect(wrapper.get('[aria-label="添加候选字段"]').text()).not.toContain('生日');
  await wrapper.get('[aria-label="添加候选字段"]').setValue('b');
  await click('下移');
  expect(field.coalesce).toEqual(['b','a']);
  expect(field.branches).toBeUndefined();
});
it('分类型展示，外部来源不暴露不支持的匹配', () => {
  for (const type of ['DATE','DATETIME','INTEGER','DECIMAL']) {
    const values = operators(type).map(o => o.value);
    expect(values).toEqual(expect.arrayContaining(['EQ','NE','GT','GE','LT','LE','IS_NULL','NOT_NULL','ONE_OF','NOT_IN']));
    expect(values).not.toContain('CONTAINS');
  }
  expect(operators('STRING', true).map(o => o.value)).toEqual(['EQ','NE']);
});

it('分支条件定位错误，比较字段只提供可用同类型候选，分组包含字段名',async()=>{
  const field=reactive<ReportDatasetField>({source:'s',name:'age',aggregation:'NONE'});
  const source:ReportSource={id:'s',title:'示例',fields:[
    {id:'age',title:'年龄',type:'INTEGER'},{id:'city',title:'城市',type:'STRING'},
  ]};
  const w=mount(Editor,{props:{field,source}});
  const click=(text:string)=>w.findAll('button').find(b=>b.text()===text)!.trigger('click');
  await click('添加条件判断');
  await w.get('[aria-label="分支操作符"]').setValue('GT');
  expect(w.get('[aria-label="分支值来源"] option[value="FIELD"]').attributes('disabled')).toBeDefined();
  await w.get('[aria-label="分支比较值"]').setValue('abc');
  expect(w.get('[role="alert"]').text()).toContain('分支 1 · 条件 1');
  await w.get('[aria-label="分支比较值"]').setValue('0');
  expect(w.find('[role="alert"]').exists()).toBe(false);
  await click('＋ 条件');
  expect(w.find('[data-condition-tree]').exists()).toBe(true);
  expect(w.get('[data-condition-tree]').text()).toContain('年龄');
});

it('关联统计只选条件，默认关闭，重开和关闭都保留统计方式',async()=>{
  const field=reactive<ReportDatasetField>({source:'orders',name:'amount',aggregation:'SUM',via:'ordersOfCustomer',reduce:'SUM'});
  const source:ReportSource={id:'orders',title:'订单',fields:[
    {id:'amount',title:'金额',type:'DECIMAL'},{id:'paid',title:'已付款',type:'BOOLEAN'},
  ]};
  const render=()=>mount(Editor,{props:{field,source}});
  const toggle='[aria-label="仅统计满足条件的记录"]';
  const w=render();
  expect(w.get<HTMLInputElement>(toggle).element.checked).toBe(false);
  await w.get(toggle).setValue(true);
  await w.get('[aria-label="分支条件字段"]').setValue('paid');
  await w.get('[aria-label="分支操作符"]').setValue('EQ');
  await w.get('[aria-label="分支选项"]').setValue('true');
  expect(field.branches?.[0]).toMatchObject({conditions:[{source:'orders',name:'paid',operator:'EQ',literal:'true'}],result:{mode:'FIELD'}});
  expect(field.otherwise).toEqual({mode:'NULL'});
  const again=render();
  expect(again.get<HTMLInputElement>(toggle).element.checked).toBe(true);
  expect(again.find('[aria-label="分支结果"]').exists()).toBe(false);
  await again.get(toggle).setValue(false);
  expect(field.branches).toBeUndefined();
  expect(field.otherwise).toBeUndefined();
  expect(field.reduce).toBe('SUM');
  expect(field.aggregation).toBe('SUM');
});
