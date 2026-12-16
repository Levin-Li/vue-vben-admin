import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect, it } from 'vitest';
import { newReportDesign, addComponent, addDataset } from '../report-design';
import ReportInteractionEditor from '../report-interaction-editor.vue';
import { interactionError } from '../report-interactions';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

it('同源自动生成目标私有等值条件，不影响源表、旧条件或共享数据集', async () => {
  const design = reactive(newReportDesign('统计'));
  for (const n of ['source', 'detail']) {
    const ds = addDataset(design, 'users');
    ds.fields.push({
      source: 'users',
      name: 'name',
      fieldId: 'person',
      aggregation: 'NONE',
    });
    if (n === 'source')
      ds.fields.push({
        source: 'users',
        name: 'name',
        fieldId: 'total',
        aggregation: 'COUNT',
      });
    else
      ds.filters.push({
        source: 'users',
        name: 'name',
        operator: 'NE',
        literal: '历史',
      });
    addComponent(design, ds.id);
  }
  const source = design.components[0]!,
    detail = design.components[1]!;
  source.type = 'BAR';
  detail.type = 'TABLE';
  const catalog: ReportSourceCatalog = {
    relations: [],
    sources: [
      {
        id: 'users',
        title: '人员',
        fields: [{ id: 'name', title: '姓名', type: 'STRING' }],
      },
    ],
  };
  const wrapper = mount(ReportInteractionEditor, {
    props: { design, component: source, catalog },
  });
  const find = (name: string) =>
    wrapper.findAll('button').find((button) => button.text().includes(name));
  await find('添加明细钻取')!.trigger('click');
  await find('创建同字段')!.trigger('click');
  expect(interactionError(design, source, catalog)).toBe('');
  expect(design.datasets[0]?.filters).toEqual([]);
  expect(design.datasets[1]?.filters).toEqual([
    { source: 'users', name: 'name', operator: 'NE', literal: '历史' },
    { source: 'users', name: 'name', operator: 'EQ', parameter: 'click1' },
  ]);
  expect(design.parameters[0]).toMatchObject({
    owner: detail.id,
    required: true,
    type: 'TEXT',
    key: detail.bindings.click1,
  });
  await find('移除联动')!.trigger('click');
  design.datasets[1]!.sharedDatasetId = 'shared';
  await find('添加明细钻取')!.trigger('click');
  await wrapper.get('[aria-label=目标筛选条件]').setValue('');
  expect(find('创建同字段')).toBeUndefined();
  expect(interactionError(design, source, catalog)).toContain('等值');
});
