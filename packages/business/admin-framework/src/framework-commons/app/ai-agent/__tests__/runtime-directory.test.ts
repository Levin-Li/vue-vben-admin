import { expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { connection } from './native-fixture';
import type { Navigation } from '../page';

function fixture() {
  const nav: Navigation = {
    path: '/start',
    menus: [
      { name: '工作台', path: '/start' },
      { name: '隐去页面', path: '/hidden', show: false },
      { name: '禁用入口', path: '/disabled', disabled: true },
      { name: '不可访问', path: '/Tenant' },
      ...Array.from({ length: 70 }, (_, i) => ({
        path: '/m' + i,
        name: '样本' + i,
      })),
      ...['甲区', '乙区'].map((name) => ({
        path: '/',
        name,
        children: [{ name: '水位观测', path: '/sensor' + name }],
      })),
    ],
    scope: () => 'local',
    captureSessionGuard: () => async () => {},
    open: vi.fn(),
    selectSidebar: vi.fn(async (path, check) => {
      await check();
      nav.path = path;
    }),
  };
  const trace = vi.fn();
  const run = () =>
    runAgentTurn(
      [{ role: 'User', content: '登记一条水位观测' }],
      nav.path,
      false,
      'test',
      vi.fn(),
      undefined,
      trace,
      undefined,
      undefined,
      { navigation: () => nav },
    );
  return { nav, run, trace };
}

it('首轮跨页候选不受目录排序限制，保留同名分组，不暴露路由和未授权项', async () => {
  const { run, nav } = fixture();
  const requests = connection(
    [['discover', { query: '登记一条水位观测' }]],
    '请选择分区',
  );
  await run();
  const first = JSON.stringify(requests[0].messages);
  expect(first).toContain('甲区 → 水位观测');
  expect(first).toContain('乙区 → 水位观测');
  expect(first).not.toMatch(/隐去页面|禁用入口|不可访问|sensor|样本69/);
  expect(JSON.parse(requests[1].messages.at(-1).content).menus).toEqual([
    '甲区 → 水位观测',
    '乙区 → 水位观测',
  ]);
  expect(nav.selectSidebar).not.toHaveBeenCalled();
});

it('没有工具证据的追问可由模型自行纠正，既不重发用户指令也不代选目标', async () => {
  const { run, trace } = fixture();
  const requests = connection(
    '请告诉我从哪里进入？',
    [['discover', { query: '水位' }]],
    '需要哪个区域？',
  );
  const result = await run();
  expect(requests).toHaveLength(3);
  expect(
    requests[1].messages.filter((m: any) => m.role === 'user'),
  ).toHaveLength(1);
  expect(result.message.content).toBe('需要哪个区域？');
  expect(JSON.stringify(trace.mock.calls)).toContain('命中 2');
});

it('只读到无关页面仍可继续，候选只用作线索且只复核一次', async () => {
  const { run, nav } = fixture();
  nav.menus.pop();
  const requests = connection(
    [['observe', {}]],
    '该页没有入口，请提供路径？',
    '还需要补充哪天的数据？',
  );
  const result = await run();
  expect(requests).toHaveLength(3);
  expect(result.message.content).toBe('还需要补充哪天的数据？');
  expect(nav.selectSidebar).not.toHaveBeenCalled();
});

it('目录首段有界、可续读，撤权后不再提供上轮候选', async () => {
  const { run, nav } = fixture();
  const requests = connection(
    [['discover', { query: '' }]],
    () => {
      nav.menus = nav.menus.slice(0, 1);
      return [['observe', {}]];
    },
    '已核查',
  );
  await run();
  const result = JSON.parse(requests[1].messages.at(-1).content);
  expect(result.menus).toHaveLength(60);
  expect(result.menuCursor).toBeTruthy();
  expect(result.menus).not.toContain('不可访问');
  expect(JSON.stringify(requests[2].messages)).not.toContain('甲区 → 水位观测');
});
