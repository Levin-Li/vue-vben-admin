import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { reactive } from 'vue';
import { sheetError, sheetValues, type Sheet } from '../report-sheet';
import Editor from '../report-sheet-editor.vue';
import SheetView from '../../report-view/report-sheet-view.vue';
import { planReport } from '../../../agent-report-design';

// 一套配置由助手建立，人工可改标题，重开后按授权字段标识填充。
const sheet: Sheet = [
  [{ id: 'title', kind: 'TEXT', text: '利润率', style: 'TITLE', span: 2 }],
  [
    { id: 'a', kind: 'FIELD', field: 'revenue', style: 'VALUE', span: 1 },
    { id: 'b', kind: 'FIELD', field: 'cost', style: 'VALUE', span: 1 },
  ],
  [
    { id: 'c', kind: 'SUB', left: 'a', right: 'b', style: 'TOTAL', span: 1 },
    { id: 'd', kind: 'RATE', left: 'c', right: 'a', style: 'TOTAL', span: 1 },
  ],
];
it('按已授权字段展示服务端计算，零分母为空，禁止循环和缺列', () => {
  expect(sheetValues(sheet, ['cost', 'revenue'], ['860', '1000'], {s3:'140',s4:'14%'})[2]).toEqual([
    '140',
    '14%',
  ]);
  expect(sheetValues(sheet, ['cost', 'revenue'], ['0.2', '0.3'], {s3:'0.1',s4:'33.33%'})[2]).toEqual([
    '0.1',
    '33.33%',
  ]);
  expect(sheetValues(sheet, ['cost', 'revenue'], ['1', '0'], {s3:'-1',s4:''})[2]).toEqual([
    '-1',
    '',
  ]);
  expect(()=>sheetValues(sheet,['cost','revenue'],['860','1000'])).toThrow('数据库');
  expect(sheetError(sheet, ['cost'])).toBeTruthy();
  expect(sheetError([...sheet].reverse(), ['cost', 'revenue'])).toBeTruthy();
});
it('助手生成、人工编辑、重新渲染合并表头', async () => {
  const fields = ['revenue', 'cost'].map((id) => ({
    id,
    title: id,
    type: 'DECIMAL' as const,
  }));
  const { design } = planReport(
    {
      name: '利润表',
      operations: JSON.stringify([
        {
          dataset: 'sales',
          set: {
            root: 'sales',
            fields: fields.map(({ id }) => ({
              name: id,
              source: 'sales',
              fieldId: id,
              aggregation: 'SUM',
            })),
          },
        },
        {
          component: 'profit',
          set: { dataset: 'sales', type: 'TABLE', sheet },
        },
      ]),
    },
    { sources: [{ id: 'sales', title: '经营', fields }], relations: [] },
  );
  const component = reactive(design.components[0]!);
  const editor = mount(Editor, {
    props: {
      component,
      fields: fields.map((f) => ({ id: f.id, label: f.id })),
    },
  });
  await editor.get('[aria-label="单元格文字"]').setValue('经营利润');
  const view = mount(SheetView, {
    props: {
      sheet: JSON.parse(JSON.stringify(component.sheet)),
      fields: ['revenue', 'cost'],
      rows: [[1000, 860]],
      cells: [{s3:"140",s4:"14%"}],
    },
  });
  expect(view.get('td[colspan="2"]').text()).toBe('经营利润');
  expect(view.text()).toContain('14%');
  await editor.findAll('[aria-label="内容类型"]').at(-1)!.setValue('DIV');
  expect(component.sheet?.[2]?.[1]).toMatchObject({
    kind: 'DIV',
    left: 'c',
    right: 'a',
  });
});

// 禁印或取消勾选的字段不能被单元格公式间接使用。
it('多条记录独立输出合并范围，缺失授权列即拒绝', async () => {
  const { sheetGrid } = await import('../report-sheet');
  const ids = ['cost', 'revenue'];
  expect(() => sheetGrid(sheet, ids, [0], [[860, 1000]])).toThrow();
  const grid = sheetGrid(
    sheet,
    ids,
    [1, 0],
    [
      [860, 1000],
      [10, 20],
    ],
    [{s3:'140',s4:'14%'},{s3:'10',s4:'50%'}],
  );
  expect(grid.merges.map((m) => m.r)).toEqual([0, 3]);
  expect(grid.lines[5]?.[1]?.text).toBe('50%');
});
