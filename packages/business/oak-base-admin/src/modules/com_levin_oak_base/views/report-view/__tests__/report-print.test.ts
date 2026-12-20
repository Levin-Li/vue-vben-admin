import { expect, it } from 'vitest';
import { defaults, pageNumbers, type Part } from '../printing/print-types';
import { paginate } from '../printing/print-layout';
import { prepare } from '../printing/print-data';
const info = {
  title: '销售',
  org: '公司',
  user: '测试',
  filters: '本月',
  time: '2026-12-16',
};
it('页码范围有序去重，拒绝越界、倒序及空段', () => {
  expect(pageNumbers('3,1-2,3', 4)).toEqual([0, 1, 2]);
  for (const bad of ['0', '3-1', '1,,2', '5'])
    expect(() => pageNumbers(bad, 4)).toThrow();
});
it('跨页重复关键列和多级表头，不遗漏末行及末列', () => {
  const indices = Array.from({ length: 14 }, (_, i) => i);
  const part: Part = {
    title: '人员',
    left: 0,
    share: 1,
    band: 0,
    breakBefore: false,
    columns: indices.map((i) => ({
      id: String(i),
      width: 120,
      blocked: false,
      repeat: i === 0,
    })),
    headers: [
      indices.map((i) => ({ text: i ? '月份' : '姓名' })),
      indices.map((i) => ({ text: '列' + i })),
    ],
    rows: Array.from({ length: 100 }, (_, n) =>
      indices.map((i) => ({ text: n + '-' + i })),
    ),
  };
  const pages = paginate(
    [part],
    {
      ...defaults(),
      direction: 'PORTRAIT',
      scale: 100,
      forced: true,
      watermark: '内部',
    },
    info,
  );
  expect(pages.length).toBeGreaterThan(3);
  const all = pages.map((p) => p.draw.flatMap((x) => x.lines ?? []));
  expect(
    all.every(
      (p) => p.includes('姓名') && p.includes('列0') && p.includes('内部'),
    ),
  ).toBe(true);
  expect(all.flat().filter((s) => s === '99-13')).toHaveLength(1);
});
it('禁印列不会出现在绘制指令或打印颜色中', () => {
  const component = {
    type: 'TABLE',
    id: 'one',
    columns: ['名称', '成本'],
    title: '测试',
    position: { x: 0, y: 0, width: 12, height: 5 },
    outputFieldIds: ['a', 'b'],
    printOptions: {
      mode: 'DATA',
      breakBefore: false,
      columns: [{ id: 'b', width: 80, repeat: false, blocked: true }],
    },
  } as const;
  const parts = prepare({
    template: defaults(),
    values: info,
    parts: [
      {
        component,
        params: {},
        current: false,
        options: {
          mode: 'DATA',
          breakBefore: false,
          columns: ['a', 'b'].map((id) => ({
            id,
            width: 50,
            blocked: false,
            repeat: false,
          })),
        },
        file: {
          rows: [['甲', '秘密']],
          columns: ['名称', '成本'],
          formats: [],
          title: '测试',
          hasMore: false,
        },
      },
    ],
  } as any);
  expect(JSON.stringify(parts)).not.toContain('秘密');
  expect(JSON.stringify(parts)).not.toContain('成本');
});

import { printRead } from '../printing/print-read';
import { vi } from 'vitest';
import type { SliceInput } from '../report-runtime';
import type { PrintSource, PrintOptions } from '../printing/print-types';
const source: PrintSource = {
  params: { zone: '华东' },
  component: {
    id: 'people',
    title: '人员',
    type: 'TABLE',
    columns: ['姓名'],
    outputFieldIds: ['a'],
    position: { x: 0, y: 0, width: 12, height: 4 },
  },
  result: {
    stats: {
      pageIndex: 2,
      pageSize: 50,
      total: 1203,
      reused: false,
      elapsedMs: 10,
      diagnostics: [],
    },
    rows: [],
    hasMore: true,
  },
};
const options: PrintOptions = {
  mode: 'DATA',
  breakBefore: false,
  columns: [{ id: 'a', width: 90, repeat: false, blocked: false }],
};
function fixture() {
  let key = 'one';
  const read = vi.fn(async (input: SliceInput) => {
    const { pageIndex, pageSize } = input;
    const offset = (pageIndex - 1) * pageSize;
    return {
      scopeKey: key,
      total: 1203,
      pageIndex,
      pageSize,
      reused: false,
      elapsedMs: 10,
      diagnostics: [],
      file: {
        title: '人员',
        columns: ['姓名'],
        snapshotId: '2',
        outputFieldIds: ['a'],
        formats: [{ kind: 'PLAIN' as const }],
        hasMore: false,
        rows: Array.from(
          { length: Math.min(pageSize, 1203 - offset) },
          (_, i) => ['姓名' + (offset + i)],
        ),
      },
    };
  });
  return {
    read,
    cancel: vi.fn(async () => {}),
    revoke: () => {
      key = 'other';
    },
  };
}
it('按授权分批读取 1203 条，下载前拒绝权限变化', async () => {
  const api = fixture();
  const reader = printRead(api, '2', new AbortController().signal, () => {});
  const data = await reader.collect(source, options, false);
  expect(data.file.rows).toHaveLength(1203);
  expect(
    api.read.mock.calls.map(([input]) => [
      input.parameters.zone,
      input.pageIndex,
      input.exporting,
    ]),
  ).toEqual([
    ['华东', 1, true],
    ['华东', 2, true],
    ['华东', 3, true],
  ]);
  api.revoke();
  await expect(reader.confirm(data)).rejects.toThrow(/变化/);
});
it('当前页只读取对应页，取消后不再请求', async () => {
  const api = fixture(),
    controller = new AbortController();
  const reader = printRead(api, '2', controller.signal, () => {});
  const data = await reader.collect(source, options, true);
  expect(data.file.rows).toHaveLength(50);
  expect(data.file.rows[0]).toEqual(['姓名50']);
  controller.abort();
  await expect(reader.confirm(data)).rejects.toThrow(/取消/);
  expect(api.read).toHaveBeenCalledTimes(1);
});
it('分页期间总数或授权变化不能拼接结果', async () => {
  const api = fixture();
  const reader = printRead(api, '2', new AbortController().signal, (s) => {
    if (s.includes('500 /')) api.revoke();
  });
  await expect(reader.collect(source, options, false)).rejects.toThrow(/变化/);
});
it('页数保护拒绝超限，长行不会截断尾部', () => {
  const part: Part = {
    title: '测试',
    columns: [options.columns[0]!],
    headers: [[{ text: '明细' }]],
    rows: [[{ text: '甲'.repeat(8000) + '完' }]],
    breakBefore: false,
    left: 0,
    share: 1,
    band: 0,
  };
  const sheets = paginate([part], defaults(), info);
  expect(sheets.length).toBeGreaterThan(1);
  expect(
    sheets
      .flatMap((s) =>
        s.draw.filter((d) => d.grid && !d.bold).flatMap((d) => d.lines),
      )
      .join(''),
  ).toBe(part.rows[0]![0]!.text);
  expect(() =>
    paginate(
      Array.from({ length: 602 }, () => ({
        ...part,
        rows: [[{ text: '甲' }]],
      })),
      { ...defaults(), layout: 'EACH' },
      info,
    ),
  ).toThrow(/600/);
});

// 自由格式表头正确跨列，禁印字段引用不能通过计算绕过。
it('自由格式打印保留合并宽度并复核打印列',()=>{
  const sheet=[[{id:'title',kind:'TEXT',span:2,text:'经营',style:'TITLE'}],
    [{id:'a',kind:'FIELD',field:'income',style:'VALUE',span:1},{id:'b',kind:'FIELD',field:'cost',style:'VALUE',span:1}]];
  const columns=['income','cost'].map(id=>({id,width:100,repeat:false,blocked:false}));
  const component={sheet,type:'TABLE',title:'经营',id:'c',columns:['收入','成本'],outputFieldIds:['income','cost'],position:{x:0,y:0,width:12,height:4}};
  const job={template:defaults(),values:info,parts:[{component,params:{},current:false,options:{mode:'DATA',breakBefore:false,columns},
    file:{rows:[[100,20]],columns:component.columns,formats:[],hasMore:false,title:'经营'}}]} as any;
  const part=prepare(job)[0]!;
  expect(part.rows[0]?.map(cell=>cell.span)).toEqual([2,0]);
  expect(part.rows[1]?.[1]?.text).toBe('20');
  columns[1]!.blocked=true;
  expect(()=>prepare(job)).toThrow('受限');
});
