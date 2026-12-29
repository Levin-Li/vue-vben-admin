import { connection } from './native-fixture';
import { afterEach, expect, it, vi } from 'vitest';
import { registerAdminAgentSkills } from '../skills';
import { runAgentTurn } from '../chat';
import { findViewControl } from '../view-controls';
import { captureView, registerPage } from '../page';
import type { Navigation } from '../page';

const { operate } = vi.hoisted(() => ({ operate: vi.fn() }));
vi.mock('../view-executor', () => ({ operateView: operate }));
const request = { kind: 'tab' as const, label: '数据库' };
const command = '切换到数据库页签';
function navigation() {
  const nav: Navigation = {
    path: '/monitor',
    menus: [{ path: '/monitor', name: '监控' }],
    open: vi.fn(),
    resolveView: (path) => ({ path, title: '监控' }),
    captureSessionGuard: () => async () => {},
  };
  return nav;
}
function run(task = command, nav: () => Navigation | undefined = navigation) {
  connection(
    [['find_tools', { query: 'view_control' }]],
    [['view_control', { index: 0 }]],
    '完成',
  );
  return runAgentTurn(
    [{ role: 'User', content: task }],
    '/monitor',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { navigation: nav },
  );
}
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  operate.mockReset();
  registerAdminAgentSkills('check', []);
});
it('用户没有指定控件或未共享时不执行', async () => {
  await expect(run('查询用户数量')).rejects.toThrow();
  await expect(run(command, () => undefined)).rejects.toThrow();
  expect(operate).not.toHaveBeenCalled();
});
it('模型从用户明确指定的控件中选择', async () => {
  operate.mockResolvedValueOnce('已切换');
  await run();
  expect(operate.mock.calls[0]?.[0]).toEqual(request);
});
it('失去菜单、切换路由、失去会话、撤销共享均立即停止', async () => {
  const nav = navigation();
  const check = captureView(() => nav)!;
  nav.menus[0]!.disabled = true;
  await expect(check()).rejects.toThrow();
  nav.menus[0]!.disabled = false;
  nav.path = '/another';
  await expect(check()).rejects.toThrow();
  const expired = navigation();
  expired.captureSessionGuard = () => async () => {
    throw new Error('身份变化');
  };
  await run(command, () => expired);
  expect(operate).not.toHaveBeenCalled();
});
it('拒绝重名、禁用、表单内部和非页签控件，展开只认明确的摘要', () => {
  const root = document.createElement('main');
  root.id = '__vben_main_content';
  document.body.append(root);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    {},
  ] as unknown as DOMRectList);
  const tab =
    '<div class="ant-tabs-nav"><div class="ant-tabs-tab"><div role="tab" class="ant-tabs-tab-btn" aria-selected="false" style="visibility:visible">数据库</div></div></div>';
  root.innerHTML = tab;
  expect(findViewControl(request)?.ready).toBe(false);
  for (const html of [
    tab + tab,
    '<form>' + tab + '</form>',
    tab.replace('role="tab"', 'aria-disabled="true" role="tab"'),
    '<button>数据库</button>',
  ]) {
    root.innerHTML = html;
    expect(findViewControl(request)).toBeUndefined();
  }
  root.innerHTML =
    '<details><summary style="visibility:visible">更多</summary></details>';
  expect(findViewControl({ label: '更多', kind: 'expand' })?.ready).toBe(false);
});

it('标准页面未就绪时也不能让模型改用通用查询按钮', async () => {
  const unregister = registerPage('/monitor', '', {
    active: () => true,
    ready: () => false,
    context: () => ({}),
    act: vi.fn(),
  });
  try {
    await run('点击查询按钮');
    expect(operate).not.toHaveBeenCalled();
  } finally {
    unregister();
  }
});
