import { connection } from './native-fixture';
import { pageGuide, matchPages } from '../business-discovery';
import { describe, expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills, type AgentSkill } from '../skills';
import { localBusinessPages } from '../business-discovery';
import type { Navigation } from '../page';

const page = { path: '/gauge', name: '水位观测' };
const menus: Navigation['menus'] = [
  { name: '水务', path: '/group', children: [page] },
];
const nav: Navigation = {
  menus,
  path: '/',
  open: vi.fn(),
  resolve: (path) =>
    path === '/group' ? undefined : { path, title: '水位观测' },
};
const service: AgentSkill = {
  id: 'newModule.gauge.list',
  risk: 'read',
  permission: '水位观测查询权限',
  description: '授权水位观测列表',
  maxRecords: 1,
  inputSchema: {
    required: [],
    properties: { pageIndex: { type: 'integer' }, limit: { type: 'integer' } },
  },
  execute: vi.fn(async () => ({
    count: 1,
    data: { total: 79 },
    source: '水位观测列表',
  })),
};

describe('新增业务按模块声明发现，不依赖专用问句', () => {
  it('不共享页面也能在本机定位，未授权菜单、按钮、帮助不返回', async () => {
    const mapping = {
      ...page,
      title: '水位观测',
      resource: 'Gauge',
      operations: [
        { label: '核查水位', requireAuthorizations: ['read'] },
        { label: '密级调整', requireAuthorizations: ['admin'] },
      ],
    };
    const pages = localBusinessPages(
      nav,
      [
        {
          backendRouteMappings: [mapping],
          agentHelp: [{ title: '水位观测手册', pages: [page] }],
        },
      ] as any,
      (permissions) => permissions.includes('read'),
    );
    expect(pages[0]).toMatchObject({
      actions: ['核查水位'],
      help: ['水位观测手册'],
    });
    expect(pageGuide(pages[0]!)).toContain('水务 → 水位观测');
    expect(nav.open).not.toHaveBeenCalled();
    expect(
      localBusinessPages(
        {
          ...nav,
          menus: [
            { ...page, show: false },
            { ...page, disabled: true },
          ],
        },
        [],
        () => true,
      ),
    ).toEqual([]);
  });
  it('重名页面返回所有可选路径，不自动导航', () => {
    const second = {
      name: '气象',
      path: '/other',
      children: [{ ...page, path: '/weather' }],
    };
    const pages = localBusinessPages(
      {
        ...nav,
        menus: [...menus, second],
        resolve: (p) =>
          ['/gauge', '/weather'].includes(p)
            ? { path: p, title: page.name }
            : undefined,
      },
      [],
      () => false,
    );
    expect(matchPages('水位观测', pages).map((p) => p.breadcrumb)).toEqual([
      '水务 → 水位观测',
      '气象 → 水位观测',
    ]);
    expect(nav.open).not.toHaveBeenCalled();
  });
});
it('撤权后不再提供对应函数，统计时只传总数', async () => {
  let active = true;
  registerAdminAgentSkills('newModule', [
    { ...service, available: () => active },
  ]);
  try {
    const req = connection(
      [['find_tools', { query: 'newModule' }]],

      [['newModule_gauge_list', { limit: 1, pageIndex: 1 }]],
      '79',
    );
    const run = () =>
      runAgentTurn(
        [{ role: 'User', content: '水位观测总数' }],
        '/',
        false,
        'demo',
        vi.fn(),
      );
    expect((await run()).message.content).toContain('79');
    expect(req[2].messages.at(-1).content).toContain('79');
    active = false;
    const next = connection('没有权限');
    await run();
    expect(next[0].tools.map((x: any) => x.function.name)).not.toContain(
      'newModule_gauge_list',
    );
    expect(service.execute).toHaveBeenCalledOnce();
  } finally {
    registerAdminAgentSkills('newModule', []);
  }
});

it('操作说明来自已授权接口声明，去除私有实现、受限动作和内部地址',()=>{
 const operations=['刷新','隐藏动作','下载'].map((label,i)=>({
  label,description:['仅计算可见范围','机密范围','https://internal.example'][i],
  requireAuthorizations:[i===1?'admin':'read'],apiMethods:['privateHandler'],opName:'privateMethod'
 }));
 const result=localBusinessPages(nav,[{backendRouteMappings:[{...page,resource:'Gauge',operations}]}] as any,c=>c.includes('read'));
 expect(result[0]).toMatchObject({operations:[{label:'刷新',description:'仅计算可见范围'}]});
 expect(JSON.stringify(result)).not.toMatch(/机密范围|privateHandler|internal.example/);
});

it('自然语言分开提及多个对象时，复合入口不能被两个单项入口挤掉', () => {
  const pages=['设备管理','仓库管理','设备与仓库'].map(title=>({title,breadcrumb:'现场 → '+title,names:[title],actions:[],help:[]}));
  expect(matchPages('我想按仓库找设备',pages).map(p=>p.title)).toContain('设备与仓库');
  expect(matchPages('查看设备管理',pages).map(p=>p.title)).toEqual(['设备管理']);
});

it('简称唯一时保留覆盖更多词的入口，也能按多词前缀发现陌生页面', () => {
  const pages = ['码头管理','开放码头','气象仪表演示'].map(title => ({
    title, breadcrumb: '站点 → ' + title, names:[title], actions:[], help:[],
  }));
  expect(matchPages('我想看看开放的码头',pages).map(p=>p.title)).toEqual(['开放码头','码头管理']);
  expect(matchPages('介绍气象仪表',pages).map(p=>p.title)).toEqual(['气象仪表演示']);
  expect(matchPages('码头管理',pages).map(p=>p.title)).toEqual(['码头管理']);
});
