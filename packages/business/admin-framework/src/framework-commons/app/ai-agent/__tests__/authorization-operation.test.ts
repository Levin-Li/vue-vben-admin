import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { Modal } from 'ant-design-vue';
import { afterEach, expect, it, vi } from 'vitest';
import { configurationSession } from '../operation-tools';
import { createTaskAuthorization } from '../authorization';
import { registerOperationSurface } from '../../../shared/page-operations';
import { canOperateCurrent, directory, registerPage } from '../page';
import {
  skillAvailable,
  registerAdminAgentSkills,
  type AgentSkill,
} from '../skills';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
function fixture(
  resource = 'ReportDefinition',
  global = false,
  request?: string,
) {
  const nav = {
    path: '/alias',
    menus: [{ path: '/alias', name: '当前页面' }],
    resolve: () => ({ path: '/alias', title: '当前页面', resource }),
    open: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  const task = createTaskAuthorization({
    request,
    global: () => global,
    scope: () => 'u',
    signal: new AbortController().signal,
  });
  const run = vi.fn();
  const off = registerOperationSurface(() => ({
    path: '/alias',
    title: '配置',
    purpose: 'page-display-settings',
    revision: '1',
    actions: [
      { key: 'tab', label: '字段与统计', run },
      { key: 'save', label: '保存并上传页面展示配置', run },
    ],
  }));
  const session = configurationSession({
    authorization: task,
    navigate: () => nav,
    signal: () => undefined,
    checkpoint: async () => true,
    trace: vi.fn(),
    stop: vi.fn(),
    redact: (text) => text,
  });
  return { task, run, off, session, nav };
}
it('总授权连续执行真实操作面，撤销后恢复人工确认', async () => {
  const f = fixture('ReportDefinition', true);
  const confirm = vi
    .spyOn(Modal, 'confirm')
    .mockImplementation((config: any) => {
      queueMicrotask(() => {
        config.onCancel();
        config.afterClose();
      });
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
  try {
    await f.session.inspect();
    await f.session.act('@字段与统计');
    await f.session.act('@字段与统计');
    expect(f.run).toHaveBeenCalledTimes(2);
    expect(confirm).not.toHaveBeenCalled();
    f.task.revoke();
    await f.session.act('@字段与统计');
    expect(confirm).toHaveBeenCalledOnce();
    expect(f.run).toHaveBeenCalledTimes(2);
  } finally {
    f.off();
  }
});
it('第一次人工选择任务授权后，后续步骤不再确认', async () => {
  const f = fixture();
  let content: ReturnType<typeof mount> | undefined;
  const confirm = vi
    .spyOn(Modal, 'confirm')
    .mockImplementation((config: any) => {
      content = mount(defineComponent({ render: () => config.content }));
      queueMicrotask(async () => {
        await content!.get('input[type=checkbox]').setValue(true);
        config.onOk();
        config.afterClose();
      });
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
  try {
    await f.session.inspect();
    await f.session.act('@字段与统计');
    await f.session.act('@字段与统计');
    expect(f.run).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledOnce();
  } finally {
    content?.unmount();
    f.off();
  }
});
it.each([
  'User',
  'MemberUser',
  'SocialUser',
  'TenantSite',
  'Domain',
  'RootDomain',
  'PlatformDomain',
])('总授权不能免除%s页面的人工确认', async (resource) => {
  const f = fixture(resource, true);
  const confirm = vi
    .spyOn(Modal, 'confirm')
    .mockImplementation((config: any) => {
      queueMicrotask(() => {
        config.onCancel();
        config.afterClose();
      });
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
  try {
    await f.session.inspect();
    await f.session.act('@字段与统计');
    expect(confirm).toHaveBeenCalledOnce();
    expect(f.run).not.toHaveBeenCalled();
  } finally {
    f.off();
  }
});
it('Tenant别名的菜单、操作面及标准页面全部拒绝', async () => {
  const f = fixture('Tenant', true);
  try {
    expect(directory(f.nav).size).toBe(0);
    expect(canOperateCurrent(f.nav)).toBe(false);
    await expect(f.session.inspect()).rejects.toThrow();
    expect(f.run).not.toHaveBeenCalled();
  } finally {
    f.off();
  }
  const off = registerPage('/hidden-alias', '/Tenant', {
    active: () => true,
    context: vi.fn(),
    act: vi.fn(),
  });
  try {
    const nav = {
      path: '/hidden-alias',
      menus: [{ path: '/hidden-alias', name: '别名' }],
      open: vi.fn(),
    };
    expect(directory(nav).size).toBe(0);
    expect(canOperateCurrent(nav)).toBe(false);
  } finally {
    off();
  }
});
it('技能改名不能绕过真实控制器Tenant来源', () => {
  const skill: AgentSkill = {
    id: 'fixture.renamedRead',
    description: '读取',
    permission: 'currentPage',
    risk: 'read',
    maxRecords: 1,
    inputSchema: { required: [], properties: {} },
    sourceBindings: [
      {
        controllerClass: 'com.levin.oak.base.controller.BizTenantController',
        method: 'retrieve',
      },
    ],
    execute: vi.fn(),
  };
  registerAdminAgentSkills('fixture', [skill]);
  expect(skillAvailable(skill, true)).toBe(false);
  registerAdminAgentSkills('fixture', []);
});

it('总授权不能把只预览变成上传，明确调整任务后才可执行', async () => {
  const f = fixture('ReportDefinition', true, '只预览不要上传');
  const confirm = vi.spyOn(Modal, 'confirm');
  try {
    await f.session.inspect();
    await expect(f.session.act('@保存并上传页面展示配置')).rejects.toThrow(
      '未授权',
    );
    expect(f.run).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    f.task.amend('现在保存并上传配置');
    await f.session.inspect();
    await f.session.act('@保存并上传页面展示配置');
    expect(f.run).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
  } finally {
    f.off();
  }
});
