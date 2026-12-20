import { describe, expect, it, vi } from 'vitest';
import { registerAdminAgentSkills } from '@levin/admin-framework';

import { agentApiCatalogSkill } from '../agent-api-catalog-skill';
import { generatedEntry, validateGeneratedData } from '../agent-api-policy';
import {
  generatedBinding,
  generatedBusinessSkills,
} from '../agent-generated-business-skills';
import catalog from '../api/agent-api-candidates.json';

const access = vi.hoisted(() => ({ allowed: true }));
vi.mock('../agent-business-common', async (load) => ({
  ...(await load<typeof import('../agent-business-common')>()),
  agentPermission: () => access.allowed,
}));

describe('通用接口目录与执行边界', () => {
  it('逐项核查真实目录中的固定方法和风险，未接入操作必须明确拒绝', () => {
    access.allowed = true;
    const counters = { read: 0, confirm: 0, restricted: 0 };
    for (const entry of catalog.candidates) {
      let id;
      try {
        id = generatedBinding(entry);
      } catch (error) {
        expect(String(error)).toMatch(/专门|绑定|标识|声明|权限/);
        counters.restricted++;
        continue;
      }
      expect(entry.dynamic).toBe(false);
      expect(entry.executable).toBe(false);
      expect(entry.permissionMetadata).toBe(true);
      const rule = generatedEntry(entry.owner!, entry.method!);
      expect(rule.entry).toBe(entry);
      expect(
        generatedBusinessSkills.find((skill) => skill.id === id)?.risk,
      ).toBe(rule.risk);
      counters[rule.risk]++;
    }
    expect(counters.read).toBeGreaterThan(0);
    expect(counters.confirm).toBeGreaterThan(0);
    expect(counters.restricted).toBeGreaterThan(0);
    console.info('通用接口策略核对', counters);
  });
  it('普通用户目录跟随执行权限，超级管理员可核对专用入口限制', async () => {
    registerAdminAgentSkills('com.levin.oak.base', [
      agentApiCatalogSkill,
      ...generatedBusinessSkills,
    ]);
    const execute = agentApiCatalogSkill.execute!;
    access.allowed = true;
    const match = await execute({ query: 'CustomerService.list' }, false);
    expect(match.data).toMatchObject({
      items: [{ skillIds: ['com.levin.oak.base.generatedApi.read'] }],
    });
    access.allowed = false;
    expect(
      (await execute({ query: 'CustomerService.list' }, false)).count,
    ).toBe(0);
    access.allowed = true;
    const protectedWrite = await execute(
      { query: 'ServicePluginSettingService.update' },
      true,
    );
    expect(protectedWrite.data).toMatchObject({
      items: [{ skillIds: [], reason: expect.stringContaining('专门') }],
    });
  });
  it.each([
    'ServicePluginService',
    'ServicePluginSettingService',
    'TenantSiteService',
    'UserPersonalSettingService',
    'UserService',
    'WorkflowNotificationRouteService',
    'ScheduledTaskService',
    'RoleService',
    'DataModelService',
    'DomainService',
    'ReportDataSourceService',
  ])('阻断 %s 的通用写入', (owner) => {
    expect(() => generatedEntry(owner, 'update')).toThrow();
  });
  it('跨范围标志、任意嵌套字段、额外更新及无界分页都不可传入', () => {
    for (const data of [
      { superAdmin: true },
      { enable: true },
      { name: { secret: 'x' } },
      { forceUpdateFields: ['name'] },
      { id: '1', value: {} },
    ])
      expect(() =>
        validateGeneratedData('update', { id: '1', ...data }),
      ).toThrow();
    expect(() => validateGeneratedData('list', { pageSize: 21 })).toThrow();
  });
});
