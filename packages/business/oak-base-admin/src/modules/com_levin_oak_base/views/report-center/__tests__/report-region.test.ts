import { expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { sheetGrid, type Sheet } from '../report-sheet';
import SheetView from '../../report-view/report-sheet-view.vue';
import Tree from '../../report-view/report-tree.vue';
import { prepare } from '../../report-view/printing/print-data';
import { defaults } from '../../report-view/printing/print-types';

const sheet: Sheet = [
  [
    {
      id: 'a',
      style: 'VALUE',
      span: 1,
      kind: 'ROW_VALUE',
      field: 'amount',
      row: 2,
    },
    { id: 'b', style: 'VALUE', span: 1, kind: 'COLUMN_SUM', field: 'amount' },
    { id: 'c', style: 'TOTAL', span: 1, kind: 'RATE', left: 'a', right: 'b' },
  ],
];
const rows = [
  ['A', '0.1'],
  ['B', '0.3'],
];
const cells = rows.map(()=>({s0:'0.3',s1:'0.4',s2:'75%'}));
it('跨页引用仅使用服务端结果，缺少值或无权字段拒绝显示', () => {
  const fields = ['area', 'amount'];
  expect(
    sheetGrid(sheet, fields, [1], rows, cells).lines[0]?.map((c) => c.text),
  ).toEqual(['0.3', '0.4', '75%']);
  expect(() => sheetGrid(sheet, fields, [0], rows)).toThrow('受限');
  expect(
    mount(SheetView, { props: { fields, sheet, rows, partial: true } }).text(),
  ).toContain('数据库');
  expect(mount(SheetView, { props: { fields, sheet, rows:rows.slice(0,1),partial:true,cells:cells.slice(0,1) } }).text()).toContain(
    '75%',
  );
  const component = {
    title: '收入',
    type: 'TABLE',
    position: { x: 0, y: 0, width: 12 },
    outputFieldIds: fields,
    sheet,
  };
  const options = {
    columns: fields.map((id) => ({ id, blocked: false, hidden: false })),
  };
  expect(() =>
    prepare({
      template: defaults(),
      parts: [{ component, options, file: { rows }, current: true, total: 3 }],
    } as any),
  ).toThrow('数据库');
});
it('多级树折叠保留原行点击参数，受限层级不展示', async () => {
  const w = mount(Tree, {
    props: {
      levels: ['area', 'amount'],
      ids: ['area', 'amount'],
      columns: ['区域', '收入'],
      rows,
      interactive: true,
    },
  });
  await w.get('td button').trigger('click');
  expect(w.emitted('pick')![0]).toEqual([rows[0]]);
  await w.get('th button').trigger('click');
  expect(w.findAll('td').length).toBe(2);
  await w.setProps({ ids: ['area'] });
  expect(w.text()).toContain('不可用');
});
