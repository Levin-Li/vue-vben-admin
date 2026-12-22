import type { AgentSkill } from '@levin/admin-framework';

import { useUserStore } from '@vben/runtime/stores';
import {
  agentExactKeys,
  agentId,
  currentGlobalOrgId,
  currentGlobalTenantId,
} from '@levin/admin-framework';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';

import {
  agentBusinessScope,
  agentGenericRequest,
  agentPermission,
  agentServiceBindings,
} from './agent-business-common';
import { servicePluginService as plugins } from './api/service-plugin-service';
import { servicePluginSettingService as settings } from './api/service-plugin-setting-service';

import { loadPluginDirectory } from './plugin-directory';

const routes = {
  global: 'ServicePlugin',
  platform: 'ServicePluginSetting',
  tenant: 'TenantPluginSetting',
};
type Scope = keyof typeof routes;
const source = '服务插件目录';
const context = () =>
  JSON.stringify([
    useUserStore().userInfo?.id,
    currentGlobalTenantId.value,
    currentGlobalOrgId.value,
  ]);
const readable = () => agentPermission(plugins, 'list');
function allowed(scope: Scope) {
  if (!readable()) return false;
  if (scope === 'global') return agentPermission(plugins, 'update');
  return (
    (scope === 'tenant' || isPlatformUser(useUserStore().userInfo)) &&
    agentPermission(settings, 'list') &&
    (agentPermission(settings, 'create') || agentPermission(settings, 'update'))
  );
}

interface Provider {
  code?: string;
  name?: string;
  disabled?: boolean;
}
interface Plugin {
  id: string;
  name: string;
  categoryName?: string;
  groupName?: string;
  enable?: boolean;
  providerList?: Provider[];
}

// 仅返回目录标识和状态，配置模型、说明正文和凭据留在页面。
function project(plugin: Plugin, provider?: Provider) {
  const text = (value: unknown) =>
    typeof value === 'string' ? value : undefined;
  return {
    pluginId: plugin.id,
    name: text(plugin.name) || plugin.id,
    category: text(plugin.categoryName),
    group: text(plugin.groupName),
    enabled: plugin.enable !== false,
    providerCode: text(provider?.code),
    providerName: text(provider?.name),
    providerEnabled: provider && !provider.disabled,
  };
}

async function catalog() {
  const before = context();
  const rows = await loadPluginDirectory<Plugin>(false, () => {
    if (!readable() || context() !== before)
      throw new Error('插件目录权限或范围已变化');
  });
  return rows.flatMap((p) =>
    p.providerList?.length
      ? p.providerList.map((v) => project(p, v))
      : [project(p)],
  );
}

export function pluginSkills(
  navigate: (path: string) => Promise<boolean>,
): AgentSkill[] {
  const bindings = agentServiceBindings(plugins, 'list');
  return [
    {
      id: 'com.levin.oak.base.plugin.catalog',
      risk: 'read',
      permission: '服务插件查询',
      available: readable,
      sourceBindings: bindings,
      maxRecords: 20,
      description:
        '配置插件前按关键词搜索插件、供应商和启用状态，按业务用途推荐。多个候选请用户选择。配置实例状态另查 servicePluginSetting.list。切勿索取密钥。',
      inputSchema: {
        required: [],
        properties: {
          keyword: { type: 'string', maxLength: 64 },
          page: { type: 'integer', minimum: 1 },
        },
      },
      async execute(args) {
        agentExactKeys(args, ['keyword', 'page']);
        const keyword = String(args.keyword ?? '')
          .trim()
          .toLowerCase();
        const page = Number(args.page ?? 1);
        if (!Number.isSafeInteger(page) || page < 1)
          throw new Error('页码无效');
        const matches = (await catalog()).filter((row) =>
          [
            row.name,
            row.pluginId,
            row.group,
            row.category,
            row.providerName,
            row.providerCode,
          ]
            .join(' ')
            .toLowerCase()
            .includes(keyword),
        );
        const items = matches.slice((page - 1) * 20, page * 20);
        return {
          source,
          count: items.length,
          data: { items, total: matches.length, page },
        };
      },
    },
    {
      id: 'com.levin.oak.base.plugin.configure',
      risk: 'confirm',
      permission: '插件配置管理',
      sourceBindings: bindings,
      maxRecords: 1,
      available: () =>
        allowed('tenant') || allowed('global') || allowed('platform'),
      writeIntent: [
        '测试连通性',
        '检查连通性',
        '配置',
        '设置',
        '启用',
        '停用',
        '禁用',
        '修改',
        '新增',
        '打开',
        '编辑',
      ],
      description:
        '按目录选择 pluginId 和 providerCode。scope 为 tenant 当前租户、platform 平台管理公共或指定租户设置、global 全局插件管理与启停。只定位表单，密钥仅在页面填写。用户保存后可在设置行确认测试连通性。',
      inputSchema: {
        required: ['pluginId', 'scope'],
        properties: {
          pluginId: { type: 'string', maxLength: 256 },
          providerCode: { type: 'string', maxLength: 128 },
          scope: { type: 'string', enum: Object.keys(routes) },
        },
      },
      async preview(args) {
        agentExactKeys(args, ['pluginId', 'providerCode', 'scope']);
        const scope = args.scope as Scope;
        if (!Object.hasOwn(routes, scope) || !allowed(scope))
          throw new Error('没有对应范围的配置权限');
        const before = context();
        const resolve = async () => {
          const row = (await catalog()).find(
            (r) =>
              r.pluginId === args.pluginId &&
              (scope === 'global' ||
                (r.providerCode && r.providerCode === args.providerCode)),
          );
          if (
            !row ||
            !allowed(scope) ||
            before !== context() ||
            (scope !== 'global' && (!row.enabled || !row.providerEnabled))
          )
            throw new Error('目标不可用，请重新核对插件、供应商和权限');
          return row;
        };
        const target = await resolve();
        const label = {
          tenant: '租户插件设置',
          platform: '平台插件设置',
          global: '全局插件管理',
        }[scope];
        const query = new URLSearchParams({ aiPlugin: target.pluginId });
        if (scope !== 'global') query.set('aiProvider', target.providerCode!);
        const recheck = async () =>
          JSON.stringify(await resolve()) === JSON.stringify(target);
        return {
          source,
          finishAfterVerification: true,
          description:
            '打开' +
            label +
            ' · ' +
            target.name +
            (scope === 'global'
              ? ''
              : ' / ' + (target.providerName || target.providerCode)) +
            '。仅定位，不自动保存。请在页面核对归属、域名和实例，密钥仅填入配置表单。',
          recheck,
          async execute() {
            if (!(await recheck()))
              throw new Error('插件目录已变化，请重新选择');
            if (!(await navigate('/clob/V1/' + routes[scope] + '?' + query)))
              throw new Error('未能打开配置页面，请检查菜单权限');
            return (
              '已定位' +
              label +
              '，尚未写入。请核对域名与实例，新增时先停用，按配置指南申请并填写参数。保存后可在设置行点击“测试连通性”，核对结果后再启用。'
            );
          },
        };
      },
    },
    {
      id: 'com.levin.oak.base.plugin.checkConnectivity',
      risk: 'confirm',
      permission: '服务插件设置详情',
      sourceBindings: agentServiceBindings(
        settings,
        'retrieve',
        'checkConnectivity',
      ),
      maxRecords: 1,
      available: canCheck,
      writeIntent: ['连通', '测试连接', '测试插件', '检测连接', '检查连接'],
      description:
        '验证已保存配置的连通性。先用 servicePluginSetting.list 查询并核对设置 id。确认后由插件检查本地依赖或受信主机，支持只读查询的插件可使用已保存凭据。',
      inputSchema: {
        required: ['id'],
        properties: {
          id: { type: 'string', maxLength: 128 },
          tenantId: { type: 'string', maxLength: 128 },
        },
      },
      async preview(args) {
        agentExactKeys(args, ['id', 'tenantId']);
        const id = agentId(args.id, '设置 ID');
        const { tenantId } = agentBusinessScope(args);
        const request = agentGenericRequest({
          id,
          ...(tenantId ? { tenantId } : {}),
        });
        const before = context();
        const guard = () => {
          if (!canCheck() || before !== context())
            throw new Error('检查权限或登录范围已变化');
        };
        const load = async () => {
          guard();
          const row = (await settings.retrieve(request)) as Record<
            string,
            unknown
          >;
          guard();
          if (
            row?.id !== id ||
            !Number.isSafeInteger(row.optimisticLock) ||
            (tenantId && row.tenantId && tenantId !== row.tenantId) ||
            typeof row.servicePluginProviderCode !== 'string'
          )
            throw new Error('设置不存在或归属不匹配');
          return {
            version: row.optimisticLock as number,
            provider: row.servicePluginProviderCode,
            tenant: row.tenantId,
          };
        };
        const snapshot = await load();
        const recheck = async () =>
          JSON.stringify(await load()) === JSON.stringify(snapshot);
        return {
          source: '服务插件设置连通性检查',
          description:
            '检查设置 ' +
            id +
            ' / ' +
            snapshot.provider +
            ' 的运行条件或主机连通性，插件可使用已保存凭据向供应商执行只读查询。',
          finishAfterVerification: true,
          recheck,
          async execute() {
            if (!(await recheck())) throw new Error('设置已变化，请重新预览');
            guard();
            const result = await settings.checkConnectivity(
              request,
              snapshot.version,
            );
            guard();
            // 只返回固定状态文案，不透传响应内容或供应商错误。
            if (result?.business === 'Local') return result.valid ? '本地检查通过。' : '本地检查未通过。';
            if (result?.valid && result.network === 'Connected' && result.business) {
              if (result.business === 'Passed') return '主机可达，业务查询成功。';
              if (result.business === 'Skipped') return '主机可达，未验证业务接口。';
              return '主机可达，业务检查未通过，请查看插件配置。';
            }
            if (result?.valid === false && result.network === 'NotTested')
              return '配置结构无效，未检查网络。请核对保存记录。';
            if (result?.valid === true) {
              if (result.network === 'Connected')
                return '配置结构通过，受信服务 TLS 连接和证书有效。未验证账号或凭据。';
              if (result.network === 'Failed')
                return '配置结构通过，TLS 连接或证书检查失败。';
              if (result.network === 'NotTested')
                return '配置结构通过，未执行网络验证。请检查受信目标设置或稍后再试。';
            }
            throw new Error('连通性检查返回无效状态');
          },
        };
      },
    },
  ];
}

function canCheck() {
  return (
    agentPermission(settings, 'retrieve') &&
    agentPermission(settings, 'checkConnectivity')
  );
}
