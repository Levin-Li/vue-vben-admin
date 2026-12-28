import { expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { mount } from '@vue/test-utils';
import Editor from '../report-combination-editor.vue';
import {
  layoutRowsForDesign,
  appendLayoutItem,
  removeLayoutItem,
} from '../report-layout';
import {
  addComponent,
  addDataset,
  newReportDesign,
  validateReportDesign,
} from '../report-design';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
vi.mock('@levin/admin-framework', () => ({
  matchesPinyinFuzzySearch: () => false,
}));

it('选择无图表数据创建中间查询，网格布局不增加表格，释放最后一个引用时删除查询节点', async () => {
  const design = reactive(newReportDesign('经营分析'));
  const source = addDataset(design, 'orders');
  const other = addDataset(design, 'orders');
  const catalog: ReportSourceCatalog = {
    relations: [],
    sources: [
      {
        id: 'orders',
        title: '订单',
        fields: [
          { id: 'person', title: '客户', type: 'STRING' },
          { id: 'amount', title: '金额', type: 'DECIMAL' },
        ],
      },
    ],
  };
  for (const d of [source, other])
    d.fields.push(
      { name: 'person', aggregation: 'NONE', source: 'orders' },
      { name: 'amount', aggregation: 'SUM', source: 'orders' },
    );
  addComponent(design, source.id);
  const c = design.components[0]!;
  const w = mount(Editor, { props: { design, component: c } });
  const select = w.get('[aria-label="组合数据来源"]');
  const original = layoutRowsForDesign(design);
  await select.setValue('dataset:' + other.id);
  expect(design.components[1]).toMatchObject({
    dataset: other.id,
    queryOnly: true,
    type: 'TABLE',
  });
  expect(c.combine?.source).toBe(design.components[1]!.id);
  expect(layoutRowsForDesign(design)).toEqual(original);
  expect(validateReportDesign(design, catalog)).toEqual([]);
  expect(
    appendLayoutItem(design, { type: 'HORIZONTAL', id: 'extra', children: [] }),
  ).toBe(true);
  expect(validateReportDesign(design, catalog)).toEqual([]);
  await select.setValue('');
  expect(design.components).toHaveLength(1);
  await select.setValue('dataset:' + other.id);
  removeLayoutItem(design, { type: 'CHART', componentId: c.id });
  expect(design.components).toHaveLength(0);
});
