import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect, it } from 'vitest';
import { addDataset, newReportDesign } from '../report-design';
import { resultErrors } from '../report-result-rules';
import Editor from '../report-having-editor.vue';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

const catalog: ReportSourceCatalog = { sources: [{ id: 'orders', title: '订单', fields: [
  { id: 'name', title: '名称', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' },
] }], relations: [] };

it('独立调整多列顺序，保留原列位置，按指标结果处理统计条件和空值', async () => {
  const design = reactive(newReportDesign('排行'));
  addDataset(design,'orders');
  const data = design.datasets[0]!;
  data.fields.push({ source: 'orders', name: 'name', aggregation: 'NONE', sort: 'ASC' },
    { source: 'orders', name: 'amount', aggregation: 'SUM', sort: 'DESC' });
  const w = mount(Editor,{ props: { design,dataset: data,catalog } });
  await w.get('[aria-label="上移排序 2"]').trigger('click');
  expect(data.fields.map(f=>f.name)).toEqual(['name','amount']);
  expect(data.fields.map(f=>f.sortPriority)).toEqual([2,1]);
  await w.get('[aria-label="空值位置 1"]').setValue('FIRST');
  expect(data.fields[1]?.nulls).toBe('FIRST');
  await w.get('[data-add-having]').trigger('click');
  await w.get('[aria-label="统计指标 1"]').setValue('1');
  await w.get('[aria-label="统计比较值 1"]').setValue('10.55');
  expect(data.having?.[0]?.fieldId).toBe(data.fields[1]?.fieldId);
  expect(resultErrors(data,catalog)).toEqual([]);
  await w.get('[aria-label="统计操作符 1"]').setValue('IS_NULL');
  expect(data.having?.[0]?.literal).toBeUndefined();
  data.fields.push({ source: 'orders', name: 'name', aggregation: 'COUNT' });
  await w.vm.$nextTick();
  await w.get('[aria-label="统计指标 1"]').setValue('2');
  expect(data.fields[2]?.fieldId).toBeTruthy();
  expect(data.having?.[0]?.fieldId).toBe(data.fields[2]?.fieldId);
  data.fields.pop();
  expect(resultErrors(data,catalog).join()).toContain('重新选择指标');
});
