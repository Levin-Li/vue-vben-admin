import { afterEach, expect, it, vi } from 'vitest';
import { registerAdminAgentSkills } from '../skills';
import { runAgentTurn } from '../chat';
import { findViewControl } from '../view-controls';
import { captureView, registerPage } from '../page';
import type { Navigation } from '../page';

const { operate } = vi.hoisted(() => ({ operate: vi.fn() }));
vi.mock('../page-agent', () => ({ operateView: operate }));
const request = { kind: 'tab' as const, label: '数据库' };
const command = '切换到数据库页签';
const proposal = '{"type":"page_view"}';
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
function run(
  model: ReturnType<typeof vi.fn>,
  task = command,
  nav: () => Navigation | undefined = navigation,
) {
  return runAgentTurn(
    [{ role: 'User', content: task }],
    '/monitor',
    false,
    'provider',
    vi.fn(),
    undefined,
    vi.fn(),
    undefined,
    model,
    { navigation: nav },
  );
}
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  operate.mockReset();
  registerAdminAgentSkills('check', []);
});
it('纯业务查询、混合写入、模型附加的选择器、无共享都不能降级', async () => {
  for (const task of [
    '查询用户数量',
    '切换到数据库页签，然后保存',
    '授权操作',
    '删除用户',
  ]) {
    await run(vi.fn().mockResolvedValue(proposal), task);
  }
  await run(
    vi.fn().mockResolvedValue('{"type":"page_view","selector":"button"}'),
  );
  await run(vi.fn().mockResolvedValue(proposal), command, () => undefined);
  expect(operate).not.toHaveBeenCalled();
});
it('技能已选择或失败后不能尝试页面点击', async () => {
  const execute = vi
    .fn()
    .mockResolvedValue({ count: 1, data: ['ok'], source: '目录' });
  registerAdminAgentSkills('check', [
    {
      id: 'check.read',
      description: '读取',
      permission: 'query',
      maxRecords: 1,
      risk: 'read',
      inputSchema: { required: [], properties: {} },
      execute,
    },
  ]);
  const call = '{"type":"skill_call","skill":"check.read","arguments":{}}';
  await run(
    vi.fn().mockResolvedValueOnce(call).mockResolvedValueOnce(proposal),
  );
  expect(execute).toHaveBeenCalledTimes(1);
  execute.mockRejectedValueOnce(new Error('权限不足'));
  await run(
    vi.fn().mockResolvedValueOnce(call).mockResolvedValueOnce(proposal),
  ).catch(() => {});
  expect(execute).toHaveBeenCalledTimes(2);
  expect(operate).not.toHaveBeenCalled();
});
it('只向已授权页面提供候补视图动作，原始指令决定目标', async () => {
  operate.mockResolvedValueOnce('已切换');
  const result = await run(vi.fn().mockResolvedValue(proposal));
  expect(operate.mock.calls[0]?.[0]).toEqual(request);
  expect(result.message.content).toBe('已切换');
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
  await run(vi.fn().mockResolvedValue(proposal), command, () => expired);
  const current = navigation();
  let enabled = true;
  await run(
    vi.fn().mockImplementation(async () => {
      enabled = false;
      return proposal;
    }),
    command,
    () => (enabled ? current : undefined),
  );
  expect(operate).not.toHaveBeenCalled();
});
it('拒绝重名、禁用、表单内部和非页签控件，展开只认明确的摘要', () => {
  const root = document.createElement('main');
  root.id = '__vben_main_content';
  document.body.append(root);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    {},
  ] as DOMRectList);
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
    await run(vi.fn().mockResolvedValue(proposal), '点击查询按钮');
    expect(operate).not.toHaveBeenCalled();
  } finally {
    unregister();
  }
});

it('连续操作中途撤销共享时保留首步结果，停止后续动作', async () => {
  let nav: Navigation | undefined = navigation();
  operate.mockImplementationOnce(async () => {
    nav = undefined;
    return '已切换数据库';
  });
  const result = await run(
    vi.fn().mockResolvedValue(proposal),
    '切换到数据库页签，然后点击刷新按钮',
    () => nav,
  );
  expect(operate).toHaveBeenCalledTimes(1);
  expect(result.message.content).toContain('已切换数据库');
  expect(result.message.content).not.toContain('已刷新');
});
