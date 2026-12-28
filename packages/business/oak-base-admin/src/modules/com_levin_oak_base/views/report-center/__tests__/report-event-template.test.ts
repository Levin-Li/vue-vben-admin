import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect, it, vi } from 'vitest';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
import {
  addComponent,
  addDataset,
  newReportDesign,
  validateReportDesign,
} from '../report-design';
import { describeReport } from '../report-join-rules';
import Template from '../report-event-template.vue';
import Reuse from '../report-reuse.vue';
vi.mock('@levin/admin-framework', () => ({
  matchesPinyinFuzzySearch: () => false,
}));
it('流失模板生成可保存的条件统计，复制指标后两份定义相互独立', async () => {
  const design = reactive(newReportDesign('客户分析'));
  const catalog: ReportSourceCatalog = {
    relations: [],
    sources: [
      {
        id: 'orders',
        title: '订单',
        fields: [
          { id: 'person', title: '客户', type: 'STRING' },
          { id: 'time', title: '日期', type: 'DATE' },
          { id: 'event', title: '订单', type: 'STRING' },
        ],
      },
    ],
  };
  addDataset(design, 'orders');
  const dataset = design.datasets[0]!;
  addComponent(design, dataset.id);
  const w = mount(Template, { props: { design, dataset, catalog } });
  await w.get('[aria-label="客户标识"]').setValue('person');
  await w.get('[aria-label="发生时间"]').setValue('time');
  await w.get('[aria-label="记录标识"]').setValue('event');
  await w.get('button').trigger('click');
  expect(describeReport(dataset, catalog)).toContain(
    '最近90天发生次数大于5 且 最近30天发生次数等于0',
  );
  expect(validateReportDesign(design, catalog)).toEqual([]);
  const second = addDataset(design, 'orders');
  const copy = mount(Reuse, { props: { design, dataset: second, catalog } });
  await copy.get('select').setValue(dataset.id);
  await copy.get('button').trigger('click');
  expect(second.fields[0]?.branches).toEqual(dataset.fields[1]?.branches);
  expect(second.fields[0]?.branches).not.toBe(dataset.fields[1]?.branches);
});
