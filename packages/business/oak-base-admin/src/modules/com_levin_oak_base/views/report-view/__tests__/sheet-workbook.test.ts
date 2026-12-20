import { readFileSync } from 'node:fs';
import * as pdf from 'jspdf';
import { expect, it, vi } from 'vitest';
import { buildExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import { sheetGroups, type Sheet } from '../../report-center/report-sheet';
import { sheetWorkbook } from '../printing/sheet-workbook';
import {
  column,
  defaults,
  type Job,
  type PrintOptions,
} from '../printing/print-types';
import { prepare } from '../printing/print-data';
import { paginate } from '../printing/print-layout';
import { compose } from '../printing/print-compose';

const ids = ['region', 'sales'];
const sheet: Sheet = [
  [{ id: 'header', style: 'TITLE', kind: 'TEXT', span: 2, text: '销售统计' }],
  [
    { id: 'name', style: 'TEXT', kind: 'FIELD', field: 'region', span: 1 },
    { id: 'money', style: 'TOTAL', kind: 'FIELD', field: 'sales', span: 1 },
  ],
];
const rows = [
  ['华东', 1],
  ['华东', 2],
  ['华北', 3],
  ['华东', 4],
];
const options: PrintOptions = {
  mode: 'DATA',
  breakBefore: false,
  groupBy: 'region',
  splitSheets: true,
  columns: ids.map(column),
};
const values = {
  title: '报表',
  org: '公司',
  user: '测试',
  filters: '',
  time: '2026-12-21',
};

it('按连续分组生成独立工作表，保留合并、样式与共同样式引用', () => {
  const workbook = sheetWorkbook(
    sheet,
    ids,
    [0, 1],
    rows,
    '报表',
    options,
    (x) => x,
  );
  const bytes = buildExcelXlsx(workbook);
  const xml = new TextDecoder().decode(bytes);
  expect(xml).toContain('sheet name="1-华东"');
  expect(xml).toContain('sheet name="2-华北"');
  expect(xml).toContain('sheet name="3-华东"');
  expect(xml).toContain(
    'Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"',
  );
  expect(xml).toContain('xl/worksheets/sheet3.xml');
  expect(xml).toContain('FFE4F5EC');
  expect(xml.match(/mergeCell ref="A1:B1"/g)).toHaveLength(3);
  expect(xml.match(/mergeCell ref="A3:B3"/g)).toHaveLength(1);
});
it('拒绝隐藏分组列、超量工作表及无权限计算', () => {
  expect(() => sheetGroups('region', ids, [1], rows, 100)).toThrow(/受限/);
  expect(() => sheetGroups('region', ids, [0], rows, 2)).toThrow(/超过/);
  expect(() =>
    sheetWorkbook(sheet, ids, [0], rows, '报表', options, (x) => x),
  ).toThrow(/受限/);
});
it('套打隐藏固定文字、表框，保留实际值和三页 PDF', async () => {
  const template = {
    ...defaults(),
    showTitle: false,
    filters: false,
    pageNumbers: false,
  };
  const job = {
    template,
    values,
    parts: [
      {
        component: {
          sheet,
          type: 'TABLE',
          title: '销售统计',
          id: 'card',
          columns: ids,
          outputFieldIds: ids,
          position: { x: 0, y: 0, width: 12, height: 4 },
        },
        params: {},
        current: false,
        options: { ...options, overlay: true },
        file: {
          rows,
          columns: ids,
          formats: [],
          hasMore: false,
          title: '销售统计',
        },
      },
    ],
  } as unknown as Job;
  const pages = paginate(prepare(job), template, values);
  expect(pages).toHaveLength(3);
  const drawn = pages.flatMap((p) => p.draw);
  expect(drawn.some((d) => d.grid)).toBe(false);
  expect(drawn.flatMap((d) => d.lines)).not.toContain('销售统计');
  expect(drawn.flatMap((d) => d.lines)).toContain('华北');
  const root =
    'packages/business/oak-base-admin/node_modules/@yudaocode/univer-pdf-fonts/fonts/NotoSansSC-';
  vi.stubGlobal(
    'fetch',
    async (url: string) => new Response(readFileSync(root + url + '.ttf')),
  );
  try {
    const file = await compose(
      pdf,
      pages,
      template,
      () => {},
      () => true,
      { regular: 'Regular', bold: 'Bold' },
    );
    const content = new TextDecoder().decode(await file.arrayBuffer());
    expect(content.startsWith('%PDF-')).toBe(true);
    expect(content.match(/\/Type \/Page\b/g)).toHaveLength(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('后台导出保留批次边界两侧的相同分组', async () => {
  const postMessage = vi.fn();
  const worker = {
    onmessage: undefined as undefined | ((value: { data: unknown }) => void),
    postMessage,
  };
  vi.stubGlobal('self', worker);
  try {
    await import('../report-workbook.worker');
    worker.onmessage!({ data: { sheetRows: rows.slice(0, 1) } });
    worker.onmessage!({ data: { sheetRows: rows.slice(1) } });
    worker.onmessage!({
      data: { title: '销售', sheet, printOptions: options, ids, columns: ids },
    });
    const xml = new TextDecoder().decode(postMessage.mock.calls[2]![0].bytes);
    expect(xml.match(/<sheet name=/g)).toHaveLength(3);
    expect(xml.match(/mergeCell ref="A3:B3"/g)).toHaveLength(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
