import type { AgentSkill } from '@levin/admin-framework';
import type {
  WorkflowNotificationEventName,
  WorkflowNotificationRouteInput,
} from './api/workflow-notification-route-service';
import type { DeliveryPlugin } from './api/workflow-plugin-plan';
import { useUserStore } from '@vben/runtime/stores';
import { agentExactKeys, agentId } from '@levin/admin-framework';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import {
  agentBusinessScope,
  agentPermission,
  agentServiceBindings,
  agentGenericRequest,
} from './agent-business-common';
import { workflowDefinitionVersionService as versions } from './api/workflow-definition-version-service';
import { workflowNotificationRouteService as routes } from './api/workflow-notification-route-service';
import {
  checkedPluginPlan,
  planSummary,
  providerOrders,
  smsOrder,
} from './api/workflow-plugin-plan';

const prefix = 'com.levin.oak.base.workflowPlugins.';
const source = '工作流通知渠道';
const id = { type: 'string', minLength: 1, maxLength: 128 } as const;
const taskEvents = [
  'TaskCreated',
  'TaskProcessed',
  'TaskReminder',
  'TaskDeadline',
] as const;
const events = [...taskEvents, 'NodeEntered', 'NodeCompleted'] as const;
const properties = {
  versionId: id,
  nodeKey: id,
  eventName: { ...id, enum: events },
  order: { ...id, enum: ['Email', 'Sms', 'Email,Sms', 'Sms,Email'] },
  retries: { type: 'integer', minimum: 0, maximum: 2 },
  onFailure: { ...id, enum: ['Stop', 'Continue'] },
  action: {
    ...id,
    enum: ['approve', 'reject', 'return', 'transfer', 'delegate', 'add-sign'],
  },
  smsProviders: { ...id, enum: providerOrders.map((item) => item.value) },
} as const;
const session = () =>
  JSON.stringify([
    useUserStore().userInfo?.id,
    useUserStore().userInfo?.tenantId,
    agentBusinessScope({}),
  ]);
const canRead = () =>
  agentPermission(versions, 'retrieve') && agentPermission(versions, 'list');
const canCreate = () =>
  canRead() &&
  agentPermission(routes, 'create') &&
  agentPermission(routes, 'retrieve');

interface EventNode {
  id: string;
  name?: string;
  type?: string;
  notifications?: {
    event: WorkflowNotificationEventName;
    channels: string[];
  }[];
}
async function loadGraph(versionId: string) {
  const version = await versions.retrieve({ id: versionId });
  const graph = version.lowflowDefinition as
    | { schemaVersion: number; processKey: string; nodes: EventNode[] }
    | undefined;
  if (
    version.id !== versionId ||
    version.lifecycle !== 'Published' ||
    !graph?.processKey ||
    ![4, 5].includes(graph.schemaVersion) ||
    !Array.isArray(graph.nodes)
  )
    throw new Error('请选择已发布且可读的工作流版本');
  return {
    processKey: graph.processKey,
    nodes: graph.nodes
      .map((node) => {
        const available = events.flatMap((event) => {
          const rule = node.notifications?.find((row) => row.event === event);
          const task =
            graph.schemaVersion === 5 &&
            node.type === 'userTask' &&
            event.startsWith('Task');
          if (!task && (!rule || event.startsWith('Task'))) return [];
          const channels = ['Email', 'Sms'].filter(
            (channel) => !rule || rule.channels.includes(channel),
          );
          return channels.length ? [{ event, channels }] : [];
        });
        return { id: node.id, name: node.name?.slice(0, 80), available };
      })
      .filter((node) => node.available.length),
  };
}
async function verifyFields(data: WorkflowNotificationRouteInput) {
  const policy = await usePermission().forMethod(routes, 'create', {
    method: 'POST',
    path: routes.buildRequestPath('create'),
  });
  const values = { ...data, editable: true };
  for (const [field, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (!policy.canWriteField(field)) throw new Error('缺少通知规则字段权限');
    const allowed = policy.getAllowedValues(field, values, true);
    if (allowed && !allowed.has(String(value)))
      throw new Error('通知字段值超出授权范围');
  }
}
export const workflowPluginSkills: readonly AgentSkill[] = [
  {
    id: prefix + 'nodes',
    sourceBindings: agentServiceBindings(versions, 'list', 'retrieve'),
    risk: 'read',
    permission: '流程版本查看',
    available: canRead,
    maxRecords: 10,
    description:
      '工作流节点插件编排。先传 definitionId 获取已发布版本，再单独传 versionId 查询支持邮件或短信的节点、事件和渠道。page 从1开始。',
    inputSchema: {
      properties: {
        definitionId: id,
        versionId: id,
        page: { type: 'integer', minimum: 1 },
      },
      required: [],
    },
    async execute(args) {
      agentExactKeys(args, ['definitionId', 'versionId', 'page']);
      if (!canRead() || !!args.definitionId === !!args.versionId)
        throw new Error('请指定单个已授权流程定义或版本');
      const actor = session();
      const page = Number(args.page ?? 1);
      if (!Number.isSafeInteger(page) || page < 1) throw new Error('页码无效');
      const data = args.versionId
        ? (await loadGraph(agentId(args.versionId, '版本'))).nodes.slice(
            (page - 1) * 10,
            page * 10,
          )
        : (
            await versions.list({
              workflowDefinitionId: agentId(args.definitionId, '流程定义'),
              lifecycle: 'Published',
              pageIndex: page,
              pageSize: 10,
            })
          ).items
            .filter((row) => row.lifecycle === 'Published')
            .slice(0, 10)
            .map((row) => ({ id: row.id, versionNo: row.versionNo }));
      if (!canRead() || session() !== actor) throw new Error('授权范围已变化');
      return { source, count: data.length, data };
    },
  },
  {
    id: prefix + 'create',
    sourceBindings: [
      ...agentServiceBindings(versions, 'retrieve'),
      ...agentServiceBindings(routes, 'create', 'retrieve'),
    ],
    risk: 'confirm',
    permission: '新增及查看工作流通知渠道',
    available: canCreate,
    maxRecords: 1,
    writeIntent: ['配置', '新增', '编排', '接入', '设置', '创建', '添加'],
    description:
      '确认后在当前租户和所选组织新增停用的工作流节点插件规则，页面人工启用。order 为执行顺序，smsProviders 为短信主备，备用需重试。action 仅用于 TaskProcessed，例如 approve。用 nodes 查真实版本与节点。',
    inputSchema: {
      properties,
      required: [
        'versionId',
        'nodeKey',
        'eventName',
        'order',
        'retries',
        'onFailure',
      ],
    },
    async preview(args) {
      agentExactKeys(args, Object.keys(properties));
      const actor = session();
      const verify = () => {
        if (!canCreate() || actor !== session())
          throw new Error('通知规则权限或登录范围已变化');
      };
      verify();
      const scope = agentBusinessScope({});
      const tenantId = scope.tenantId || useUserStore().userInfo?.tenantId;
      if (!tenantId) throw new Error('请先选择当前租户');
      const versionId = agentId(args.versionId, '流程版本');
      const nodeKey = agentId(args.nodeKey, '流程节点');
      const eventName = args.eventName as WorkflowNotificationEventName;
      const channels = String(args.order).split(',') as DeliveryPlugin[];
      const channel = channels[0]!;
      const plan = checkedPluginPlan(channel, {
        channels,
        retries: args.retries as number,
        onFailure: args.onFailure as 'Continue' | 'Stop',
        smsProviders: smsOrder(String(args.smsProviders ?? 'default')),
      });
      const action = args.action;
      if (
        action !== undefined &&
        (eventName !== 'TaskProcessed' ||
          !properties.action.enum.some((x) => x === action))
      )
        throw new Error('仅任务完成事件可按已登记动作过滤');
      const resolve = async () => {
        verify();
        const graph = await loadGraph(versionId);
        verify();
        const node = graph.nodes.find((n) => n.id === nodeKey);
        const allowed = node?.available.find(
          (item) => item.event === eventName,
        );
        if (!allowed || !channels.every((c) => allowed.channels.includes(c)))
          throw new Error('节点未授权该事件或通知渠道');
        const data: WorkflowNotificationRouteInput = agentGenericRequest({
          tenantId: String(tenantId),
          orgId: scope.orgId,
          workflowDefinitionVersionId: versionId,
          processKey: graph.processKey,
          nodeKey,
          eventName,
          channel,
          forceOverride: false,
          enable: false,
          priority: 100,
          targetConfig: { plan },
          ...(action ? { matchCondition: { action: String(action) } } : {}),
        });
        await verifyFields(data);
        verify();
        return data;
      };
      const data = await resolve();
      const summary = planSummary(plan);
      let created: string | undefined;
      let attempted = false;
      async function recheck() {
        verify();
        if (!created) return false;
        const saved = await routes.retrieve({
          ...agentGenericRequest(scope),
          id: created,
        });
        verify();
        return (
          saved.id === created &&
          saved.enable === false &&
          saved.forceOverride === false &&
          saved.priority === 100 &&
          saved.tenantId === tenantId &&
          (saved.orgId || '') === (scope.orgId || '') &&
          saved.workflowDefinitionVersionId === versionId &&
          saved.processKey === data.processKey &&
          saved.nodeKey === nodeKey &&
          saved.eventName === eventName &&
          saved.channel === channel &&
          saved.matchCondition?.action === action &&
          !!saved.targetConfig?.plan &&
          JSON.stringify(
            checkedPluginPlan(channel, saved.targetConfig.plan),
          ) === JSON.stringify(plan)
        );
      }
      return {
        source,
        finishAfterVerification: true,
        description:
          '新增停用的通知编排，租户 ' +
          tenantId +
          '，组织 ' +
          (scope.orgId || '租户全范围') +
          '，流程 ' +
          data.processKey +
          '，版本 ' +
          versionId +
          '，节点 ' +
          nodeKey +
          '，事件 ' +
          eventName +
          (action ? '，仅 ' + action : '') +
          '。' +
          summary +
          '。核对后请到工作流通知渠道手动启用。',
        recheck,
        async execute() {
          if (attempted) throw new Error('本次编排已尝试保存，请勿重复提交');
          attempted = true;
          if (JSON.stringify(await resolve()) !== JSON.stringify(data))
            throw new Error('规则依据已变化');
          verify();
          created = await routes.create(data);
          if (!(await recheck()))
            throw new Error(
              '未能核验新增规则，请在工作流通知渠道检查，避免重复提交',
            );
          return (
            '已确认新增停用的通知编排 ' +
            created +
            '，请在工作流通知渠道核对并启用。'
          );
        },
      };
    },
  },
];
