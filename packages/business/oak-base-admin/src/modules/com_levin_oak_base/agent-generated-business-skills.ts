import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';
import {
  getServiceMeta,
  getResAuthorizeMeta,
} from '@levin/admin-framework/framework-commons/api-authorize';
import {
  checkResourceQuery,
  resourceOf,
  resourceResult,
  statResult,
  resolveQueryOptions,
  publicParams,
} from './agent-resource-policy';
import type { AgentSkill } from '@levin/admin-framework';

import {
  agentExactKeys,
  agentLimit,
  isDataAttrPolicyEnabled,
  loadDataAttrPolicy,
  assertDataAttrInput,
  pruneDataAttrOutput,
  getDataAttrPolicyEpoch,
  validatePolicy,
} from '@levin/admin-framework';

import {
  agentBusinessScope,
  agentGenericRequest,
  agentPermission,
  projectAgentRecord,
} from './agent-business-common';
import {
  generatedEntry,
  generatedFields,
  validateGeneratedData,
} from './agent-api-policy';
import catalog from './api/agent-api-candidates.json';
import { generatedAgentServices } from './api/generated-agent-services';

// 这些能力须走专门的业务流程或涉及凭证及资金，不能通过通用参数透传。
const forbidden =
  /password|credential|secret|token|api.?key|login|rbac|role|permission|script|codegen|webhook|payment|refund|payable|fundaccount|fundexchange|settlement|invoice|contract|sign|approve|publish|delete|remove|send|upload|download|transfer|批量删除|删除|发送|上传|下载|转账|支付|退款|签署|审批|发布|权限|凭证|密码|密钥|脚本/i;
const fields = [
  'id',
  'code',
  'name',
  'title',
  'status',
  'state',
  'createTime',
  'lastUpdateTime',
  'optimisticLock',
];

type Entry = (typeof catalog.candidates)[number];
export function getEntry(
  owner: string,
  method: string,
): { entry: Entry; service: object } {
  if (!/^[A-Z]\w{0,100}$/i.test(owner) || !/^[A-Z]\w{0,100}$/i.test(method))
    throw new Error('接口标识无效');
  const { entry, contract } = generatedEntry(owner, method);
  const service = generatedAgentServices[owner];
  if (
    !service ||
    typeof (service as Record<string, unknown>)[method] !== 'function'
  )
    throw new Error('接口没有唯一的业务服务绑定');
  if (
    forbidden.test(
      `${owner} ${method} ${entry.action ?? ''} ${entry.title ?? ''}`,
    )
  )
    throw new Error('该接口需要专门的业务技能');
  if (contract) {
    for (const [related, action] of resourceOf(owner)!.dependencies) {
      const target = generatedAgentServices[related];
      if (!target || !agentPermission(target, action))
        throw new Error('缺少页面依赖权限');
    }
    const meta = getServiceMeta(service);
    const handler = Reflect.get(service, method);
    const auth = getResAuthorizeMeta(handler);
    if (
      !auth ||
      auth.ignored ||
      auth.onlyRequireAuthenticated ||
      auth.action !== entry.action ||
      meta.controllerClass !== entry.controllerClass ||
      meta.basePath !== resourceOf(owner)?.base
    )
      throw new Error('权限声明与接口绑定不一致');
  }
  if (!agentPermission(service, method))
    throw new Error('当前用户无此接口权限');
  return { entry, service };
}
function isRead(entry: Entry) {
  return (
    entry.method === 'overview' ||
    entry.method === 'list' ||
    entry.method === 'stat' ||
    entry.method === 'retrieve'
  );
}
function input(args: Record<string, unknown>) {
  agentExactKeys(args, ['service', 'method', 'data']);
  if (
    typeof args.service !== 'string' ||
    typeof args.method !== 'string' ||
    typeof args.data !== 'string' ||
    args.data.length > 8000
  )
    throw new Error('接口参数无效');
  let data: unknown;
  try {
    data = JSON.parse(args.data);
  } catch {
    throw new Error('接口参数不是合法 JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('接口参数须为 JSON 对象');
  const { contract } = generatedEntry(args.service, args.method);
  if (contract) {
    const params = checkResourceQuery(
      contract,
      args.method,
      data as Record<string, unknown>,
    );
    const scope = agentBusinessScope({});
    if (args.method === 'overview' && Object.keys(scope).length)
      throw new Error('当前视图范围不适用于该概览');
    return {
      owner: args.service,
      method: args.method,
      data: agentGenericRequest({ ...params, ...scope }),
      contract,
    };
  }
  validateGeneratedData(args.method, data as Record<string, unknown>);

  return {
    owner: args.service,
    method: args.method,
    data: agentGenericRequest({
      ...(data as Record<string, unknown>),
      ...agentBusinessScope(data as Record<string, unknown>),
    }),
  };
}
function safeResult(raw: any): {
  count: number;
  data: unknown;
  source: string;
} {
  let rows: unknown[] = [];
  if (Array.isArray(raw)) rows = raw;
  else if (Array.isArray(raw?.items)) rows = raw.items;
  else if (Array.isArray(raw?.list)) rows = raw.list;
  else if (raw && typeof raw === 'object') rows = [raw];
  const items = rows
    .slice(0, 20)
    .map((row: unknown) => projectAgentRecord(row, fields));
  return {
    source: '当前用户授权的业务接口',
    count: items.length,
    data: {
      items,
      ...(Number.isSafeInteger(raw?.totals) && raw.totals >= 0
        ? { total: raw.totals }
        : {}),
    },
  };
}
async function invoke(
  service: object,
  method: string,
  data: object,
  before?: () => Promise<void>,
) {
  const handler = (service as Record<string, unknown>)[method];
  if (typeof handler !== 'function') throw new Error('业务服务方法不可用');
  if (!isDataAttrPolicyEnabled()) {
    await before?.();
    return handler.call(service, data);
  }
  const epoch = getDataAttrPolicyEpoch();
  const build = Reflect.get(service, 'buildRequestPath');
  if (typeof build !== 'function') throw new Error('缺少可验证的业务接口路径');
  const verb =
    method === 'create' ? 'POST' : method === 'update' ? 'PUT' : 'GET';
  const policy = await loadDataAttrPolicy(verb, build.call(service, method));
  validatePolicy(policy);
  assertDataAttrInput(policy, data);
  await before?.();
  if (epoch !== getDataAttrPolicyEpoch() || !agentPermission(service, method))
    throw new Error('调用前权限已变化');
  const result = await handler.call(service, data);
  if (epoch !== getDataAttrPolicyEpoch())
    throw new Error('查询期间字段权限已变化');
  if (method === 'list' && Array.isArray(result?.items))
    return { ...result, items: pruneDataAttrOutput(policy, result.items) };
  return pruneDataAttrOutput(policy, result);
}

const properties = {
  service: { type: 'string' as const, maxLength: 100 },
  method: { type: 'string' as const, maxLength: 100 },
  data: { type: 'string' as const, maxLength: 8000 },
};
const schema = { required: ['service', 'method', 'data'], properties };

// 目录发现与实际调用共用同一守卫。只暴露技能标识，不向模型传递服务对象。
export function generatedBinding(entry: Entry) {
  if (!entry.owner || !entry.method) throw new Error('缺少稳定业务服务标识');
  const checked = getEntry(entry.owner, entry.method);
  if (
    checked.entry.controllerClass !== entry.controllerClass ||
    checked.entry.action !== entry.action
  )
    throw new Error('接口绑定不一致');
  return isRead(entry)
    ? 'com.levin.oak.base.generatedApi.read'
    : 'com.levin.oak.base.generatedApi.write';
}

export const generatedBusinessSkills: AgentSkill[] = [
  {
    id: 'com.levin.oak.base.generatedApi.search',
    description:
      '无专用技能时，按业务关键词搜索可用的通用接口及允许参数；再用 generatedApi.read 查询。',
    risk: 'read',
    permission: '当前接口权限',
    maxRecords: 20,
    inputSchema: {
      required: ['query'],
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 80 },
        pageIndex: { type: 'integer', minimum: 1, maximum: 1000 },
      },
    },
    execute: async (args) => {
      agentExactKeys(args, ['query', 'pageIndex']);
      const query = String(args.query).trim().toLowerCase();
      const page =
        args.pageIndex === undefined ? 1 : agentLimit(args.pageIndex, 1000);
      const found = catalog.candidates.filter((entry) => {
        if (
          !entry.owner ||
          !entry.method ||
          !`${entry.title ?? ''} ${entry.owner} ${entry.method} ${entry.action ?? ''}`
            .toLowerCase()
            .includes(query)
        )
          return false;
        try {
          getEntry(entry.owner, entry.method);
          return true;
        } catch {
          return false;
        }
      });
      const items = found.slice((page - 1) * 20, page * 20).map((entry) => {
        const { contract } = generatedEntry(entry.owner!, entry.method!);
        return {
          service: entry.owner,
          method: entry.method,
          title: entry.title,
          action: entry.action,
          risk: isRead(entry) ? 'read' : 'confirm',
          ...(contract
            ? {
                parameters: publicParams(contract),
                required: contract.required,
                outputs: contract.outputs,
                labels: resourceOf(entry.owner!)?.labels,
              }
            : {
                parameters: entry.parameters,
                fields: generatedFields(entry.method!),
              }),
        };
      });
      return {
        source: '授权业务接口目录',
        count: items.length,
        data: { items, pageIndex: page, hasMore: found.length > page * 20 },
      };
    },
  },
  {
    id: 'com.levin.oak.base.generatedApi.read',
    description: '调用搜索结果中的只读业务接口；data 是 JSON 对象字符串。',
    risk: 'read',
    permission: '当前接口权限',
    maxRecords: 20,
    inputSchema: schema,
    execute: async (args) => {
      const { owner, method, data, contract } = input(args);
      const wait = useAuthStore().captureSessionGuard();
      await wait();
      const { entry, service } = getEntry(owner, method);
      if (!isRead(entry)) throw new Error('此接口不是只读接口');
      if (JSON.stringify(input(args).data) !== JSON.stringify(data))
        throw new Error('查询范围已改变');
      const request = contract
        ? await resolveQueryOptions(contract, data)
        : data;
      await wait();
      getEntry(owner, method);
      if (JSON.stringify(input(args).data) !== JSON.stringify(data))
        throw new Error('查询范围已改变');
      const result = await invoke(service, method, request);
      await wait();
      getEntry(owner, method);
      if (JSON.stringify(input(args).data) !== JSON.stringify(data))
        throw new Error('查询期间范围已变化');
      if (!contract && method === 'stat')
        return statResult(result, entry.title + ' · 统计');
      return contract
        ? resourceResult(contract, method, result, entry.title!)
        : safeResult(result);
    },
  },
  {
    id: 'com.levin.oak.base.generatedApi.write',
    description:
      '预览并确认执行搜索结果中的普通业务变更；data 是 JSON 对象字符串。',
    risk: 'confirm',
    taskWrite: (args) => args.method === 'create' || args.method === 'update',
    permission: '当前接口权限',
    maxRecords: 1,
    writeIntent: ['创建', '新增', '修改', '更新', '设置', '配置', '保存'],
    inputSchema: schema,
    preview: async (args) => {
      const { owner, method, data } = input(args);
      const { entry } = getEntry(owner, method);
      if (isRead(entry)) throw new Error('只读接口请使用查询技能');
      const wait = useAuthStore().captureSessionGuard();
      const assertReady = async () => {
        await wait();
        if (JSON.stringify(input(args).data) !== JSON.stringify(data))
          throw new Error('当前范围已变化，请重新预览');
        getEntry(owner, method);
        return getEntry(owner, 'retrieve').service;
      };
      const service = await assertReady();
      let id = method === 'update' ? String(data.id) : '';
      const read = async () => {
        if (!id || !/^[-.\w]{1,128}$/.test(id))
          throw new Error('无法定位写入目标');
        const target = await assertReady();
        const row = await invoke(target, 'retrieve', {
          ...agentGenericRequest(agentBusinessScope(data)),
          id,
        });
        await assertReady();
        if (!row || String(row.id) !== id)
          throw new Error('记录不可见或标识不一致');
        return row;
      };
      if (method === 'update') {
        if (
          !Number.isSafeInteger(data.optimisticLock) ||
          typeof data.name !== 'string'
        )
          throw new Error('编辑必须指定名称和已读取的记录版本');
        if ((await read()).optimisticLock !== data.optimisticLock)
          throw new Error('记录已变化，需重新读取');
      }
      const recheck = async () => {
        if (!id) return false;
        const row = await read();
        return (
          ['name', 'code'].every(
            (k) => !Object.hasOwn(data, k) || row[k] === data[k],
          ) &&
          (method === 'create' ||
            (Number.isSafeInteger(row.optimisticLock) &&
              row.optimisticLock > Number(data.optimisticLock)))
        );
      };
      return {
        description: `确认执行 ${entry.title ?? owner} / ${entry.action ?? method}，参数：${JSON.stringify(data)}`,
        source: '当前用户授权的业务接口',
        recheck,
        execute: async () => {
          await assertReady();
          if (
            method === 'update' &&
            (await read()).optimisticLock !== data.optimisticLock
          )
            throw new Error('记录版本已变化');
          const result = await invoke(service, method, data, async () => {
            await assertReady();
          });
          if (method === 'create') {
            const key = typeof result === 'object' ? result?.id : result;
            if (typeof key !== 'string' && !Number.isSafeInteger(key))
              throw new Error('缺少新增标识，请核对结果');
            id = String(key);
          } else if (result === false || result === 0 || result?.affected === 0)
            throw new Error('未更新记录');
          if (!(await recheck())) throw new Error('未能核实保存结果，请复查');
          return '业务记录已保存并回读核验，ID ' + id;
        },
      };
    },
  },
];

export { generatedEntry };
export const generatedRead = generatedBusinessSkills[1]!;
export const generatedWrite = generatedBusinessSkills[2]!;
