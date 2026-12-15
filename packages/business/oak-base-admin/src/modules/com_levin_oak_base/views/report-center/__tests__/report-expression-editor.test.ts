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
  await click('添加条件分支（CASE）');
  await wrapper.get('[aria-label="分支操作符"]').setValue('PREFIX');
  await wrapper.get('[aria-label="分支比较值"]').setValue('王');
  await wrapper.get('[aria-label="分支结果"]').setValue('VALUE');
  await wrapper.get('[aria-label="分支固定值"]').setValue('甲');
  await click('＋ 分支'); await click('下移');
  expect(field.branches?.[1]).toMatchObject({ conditions: [{ operator: 'PREFIX', literal: '王' }], result: { mode: 'VALUE', value: '甲' } });
  await click('恢复原字段值'); await click('第一个非空值（COALESCE）');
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
