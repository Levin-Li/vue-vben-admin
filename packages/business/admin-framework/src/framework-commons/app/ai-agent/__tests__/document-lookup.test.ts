import { expect, it, vi } from 'vitest';
import { createDocumentLookup } from '../document-lookup';
import { configureAdminApplication } from '../../options';
import { connection } from './native-fixture';
import { runAgentTurn } from '../chat';

function fixture() {
  const section = {
    title: '开闸操作',
    start: 0,
    end: 1210,
    keywords: ['测流'],
  };
  const page = {
    title: '水位',
    path: '/gauge',
    actions: ['刷新'],
    names: ['水位'],
    breadcrumb: '站点 → 水位',
    help: [],
  };
  const pages = [page];
  const doc = {
    id: 'water',
    title: '闸门使用指南',
    audience: '用户',
    module: '水文',
    sha256: 'v1',
    pages: [page],
  };
  const read = vi.fn(
    async () => '水'.repeat(1200) + '位'.repeat(10) + '未请求章节',
  );
  const source = {
    version: '1',
    documents: [
      doc,
      { ...doc, id: 'hidden', pages: [{ path: '/other' }] },
      { ...doc, id: 'tenant', resource: 'Tenant' },
    ],
    sections: { water: [section], hidden: [section], tenant: [section] },
    read,
  };
  const modules = [
    { name: 'station', title: '水文', agentDocuments: async () => source },
  ];
  const nav = {
    path: '/gauge',
    directory: () => pages,
    menus: [{ name: '水位', path: '/gauge' }],
    selectSidebar: vi.fn(),
    open: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  return {
    nav,
    modules,
    doc,
    read,
    pages,
    lookup: createDocumentLookup(
      () => modules,
      () => nav,
    ),
  };
}
const empty = { query: '', ref: '', offset: 0 };

it('按词或页面检索，不预加载正文；仅本轮可见章节可续读', async () => {
  const { lookup, read, pages, doc } = fixture();
  expect((await lookup({ ...empty, query: '水位 测流' })).items).toHaveLength(
    1,
  );
  const list = await lookup(empty);
  expect(list.items).toHaveLength(1);
  expect(read).not.toHaveBeenCalled();
  const ref = list.items![0]!.ref;
  expect(await lookup({ ...empty, ref })).toMatchObject({
    content: '水'.repeat(1200),
    next: 1200,
  });
  expect(await lookup({ ...empty, ref, offset: 1200 })).toMatchObject({
    content: '位'.repeat(10),
    next: null,
  });
  expect((await lookup({ ...empty, ref, offset: 1210 })).error).toBeTruthy();
  expect((await fixture().lookup({ ...empty, ref })).error).toBeTruthy();
  doc.sha256 = 'v2';
  expect((await lookup({ ...empty, ref })).error).toBeTruthy();
  doc.sha256 = 'v1';
  pages.pop();
  expect((await lookup({ ...empty, ref })).error).toBeTruthy();
  expect(read).toHaveBeenCalledTimes(2);
});

it('读取期间撤权，正文不返回', async () => {
  const { lookup, read, pages } = fixture();
  const ref = (await lookup(empty)).items![0]!.ref;
  read.mockImplementationOnce(async () => {
    pages.pop();
    return '机密';
  });
  expect(await lookup({ ...empty, ref })).toMatchObject({
    error: expect.any(String),
  });
});

it('网页通道只发送匹配摘要和选中片段，保留观察工具', async () => {
  const { nav, modules, read } = fixture();
  configureAdminApplication({ modules });
  try {
    const calls: any[] = connection(
      [['discover', { query: '开闸' }]],
      () => {
        const output = JSON.parse(calls.at(-1).messages.at(-1).content);
        return [['discover', { ref: output.items[0].ref }]];
      },
      '已阅读',
    );
    await runAgentTurn(
      [{ role: 'User', content: '查一下闸门操作说明' }],
      nav.path,
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(calls[0].tools.map((t: any) => t.function.name)).toEqual(
      expect.arrayContaining(['discover', 'observe', 'execute']),
    );
    expect(JSON.stringify(calls[1].messages)).not.toContain('水水水');
    expect(read).toHaveBeenCalledWith('water');
    expect(JSON.stringify(calls[2].messages)).toContain('水水水');
    expect(JSON.stringify(calls[2].messages)).not.toContain('未请求章节');
  } finally {
    configureAdminApplication({});
  }
});

it('只折叠重复正文，保留最新片段、其他章节、出错信息和配对编号', async () => {
  const { compactObservations } = await import('../observation-history');
  const entries = ['甲段', '乙段', '甲段', '错误'].map((content, index) => ({
    type: 'function_call_result' as const,
    name: 'lookup',
    status: 'completed' as const,
    callId: String(index),
    output: JSON.stringify(
      index === 3 ? { error: content } : { source: '文档', content },
    ),
  }));
  const result = compactObservations(entries);
  expect(result.map((i) => ('callId' in i ? i.callId : ''))).toEqual([
    '0',
    '1',
    '2',
    '3',
  ]);
  expect(result[0]).not.toEqual(entries[0]);
  expect(result.slice(1)).toEqual(entries.slice(1));
});

it('同轮多个独立说明查询按序完成，不把互斥冲突误报为参数错误', async () => {
  const { modules, nav } = fixture();
  configureAdminApplication({ modules });
  try {
    const requests: any[] = connection(
      [
        ['context', { keyword: '' }],
        ['lookup', { query: '测流', ref: '', offset: 0 }],
        ['lookup', { query: '没有相关章节', ref: '', offset: 0 }],
      ],
      '已完成查询',
    );
    await runAgentTurn(
      [{ role: 'User', content: '查阅当前页面操作说明' }],
      '/gauge',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    const outputs = requests
      .at(-1)
      .messages.filter((message: any) => message.role === 'tool')
      .map((message: any) => message.content);
    expect(
      outputs.filter((value: string) => value.includes('"items"')),
    ).toHaveLength(2);
    expect(outputs.join('')).not.toContain('检索参数需要');
  } finally {
    configureAdminApplication({});
  }
});

it('按授权操作说明检索，续读直接定位来源，其他模块故障不阻断', async () => {
  const { lookup, modules, pages } = fixture();
  Object.assign(pages[0]!, {
    operations: [{ label: '刷新', description: '仅计算选中时段' }],
  });
  const other = vi.fn(async () => {
    throw Error('其它模块载入失败');
  });
  modules.push({ name: 'other', title: '另一模块', agentDocuments: other });
  const hit = await lookup({ ...empty, query: '选中时段' });
  expect(hit.items).toHaveLength(1);
  const ref = hit.items![0]!.ref;
  expect(await lookup({ ...empty, ref })).toMatchObject({ next: 1200 });
  expect(other).toHaveBeenCalledTimes(1);
  pages.length = 0;
  expect((await lookup({ ...empty, ref })).error).toBeTruthy();
});
it('正文读取中发生版本变化时丢弃旧章节', async () => {
  const { lookup, doc, read } = fixture();
  const ref = (await lookup(empty)).items![0]!.ref;
  read.mockImplementationOnce(async () => {
    doc.sha256 = 'changed';
    return '受限'.repeat(1000);
  });
  expect((await lookup({ ...empty, ref })).error).toBeTruthy();
});

it('批量发现同时返回授权能力和说明摘要，不预读正文', async () => {
  const { nav, modules, read } = fixture();
  configureAdminApplication({ modules });
  try {
    const calls = connection(
      [['discover', { items: [{ query: '水位' }, { query: '开闸' }] }]],
      '读取完成',
    );
    await runAgentTurn(
      [{ role: 'User', content: '了解水位和开闸' }],
      nav.path,
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    const { items } = JSON.parse(calls[1].messages.at(-1).content);
    expect(items[0].menus).toEqual(['水位']);
    expect(items[0].capabilities[0].page).toBe('站点 → 水位');
    expect(items[1].items[0].id).toBe('water');
    expect(read).not.toHaveBeenCalled();
  } finally {
    configureAdminApplication({});
    vi.restoreAllMocks();
    sessionStorage.clear();
  }
});

it('多词部分召回仅提供授权候选且不直接加载正文', async () => {
  const { lookup, read, pages } = fixture();
  const result = await lookup({ ...empty, query: '开闸 不存在的别名' });
  expect(result.items).toHaveLength(1);
  expect(result.items?.[0]?.matchedTerms).toEqual(['开闸']);
  pages.length = 0;
  expect(
    (await lookup({ ...empty, query: '开闸 不存在的别名' })).items,
  ).toEqual([]);
  expect(read).not.toHaveBeenCalled();
});
