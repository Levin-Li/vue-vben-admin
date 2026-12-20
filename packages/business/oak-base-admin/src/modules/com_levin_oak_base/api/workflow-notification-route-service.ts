import type { SupportPage } from './support-workbench-types';

import {
  CRUD,
  RequestService,
  ResAuthorize,
  Service,
} from '@levin/admin-framework';

import {
  checkedPluginPlan,
  type WorkflowPluginPlan,
} from './workflow-plugin-plan';
import { OAK_BASE_API_MODULE } from './_module';
import { toGenericSupportRequestScope } from './support-request-scope';

export type NotificationChannel =
  | 'DingTalkWebhook'
  | 'Email'
  | 'FeishuWebhook'
  | 'Sms'
  | 'Station'
  | 'WeComWebhook';
export type WorkflowNotificationEventName =
  | 'NodeCompleted'
  | 'NodeEntered'
  | 'TaskCreated'
  | 'TaskDeadline'
  | 'TaskProcessed'
  | 'TaskReminder';
export interface WorkflowNotificationRouteInput {
  channel: NotificationChannel;
  enable: boolean;
  eventName: WorkflowNotificationEventName;
  forceOverride: boolean;
  matchCondition?: Record<
    string,
    (boolean | number | string)[] | boolean | number | string
  >;
  nodeKey?: string;
  orgId?: string;
  priority: number;
  processKey?: string;
  remark?: string;
  targetConfig: {
    plan?: WorkflowPluginPlan;
    configRef?: string;
    groupId?: string;
  };
  tenantId?: string;
  workflowDefinitionVersionId?: string;
}
export interface WorkflowNotificationRouteRecord extends WorkflowNotificationRouteInput {
  editable?: boolean;
  id: string;
  optimisticLock: number;
  orgName?: string;
  tenantName?: string;
}

/** 只序列化当前路由合同；邮件/站内精确受众来自引擎，不开放外部邮箱或秘密字段。 */
export function toWorkflowNotificationRouteInput(
  data: WorkflowNotificationRouteInput,
): WorkflowNotificationRouteInput {
  const {
    tenantId,
    orgId,
    processKey,
    workflowDefinitionVersionId,
    nodeKey,
    eventName,
    channel,
    priority,
    forceOverride,
    enable,
    remark,
    matchCondition,
  } = data;
  const robot = ['DingTalkWebhook', 'FeishuWebhook', 'WeComWebhook'].includes(
    channel,
  );
  const targetConfig: WorkflowNotificationRouteInput['targetConfig'] = {};
  if (data.targetConfig?.plan)
    targetConfig.plan = checkedPluginPlan(channel, data.targetConfig.plan);
  else if (robot && data.targetConfig?.groupId)
    targetConfig.groupId = data.targetConfig.groupId;
  else if (robot) targetConfig.configRef = data.targetConfig?.configRef;
  return {
    tenantId,
    orgId,
    processKey,
    workflowDefinitionVersionId,
    nodeKey,
    eventName,
    channel,
    priority,
    forceOverride,
    enable,
    remark,
    matchCondition,
    targetConfig:
      data.targetConfig === undefined ? data.targetConfig : targetConfig,
  };
}
@Service({
  basePath: '/WorkflowNotificationRoute',
  controllerClass:
    'com.levin.oak.base.controller.BizWorkflowNotificationRouteController',
  title: '工作流通知路由',
  type: '业务数据-工作流通知路由',
})
export class WorkflowNotificationRouteService extends RequestService {
  constructor() {
    super(OAK_BASE_API_MODULE);
  }
  @CRUD.Op({ label: '新增', opRefTargetType: 'None' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-工作流通知路由',
    action: '新增',
  })
  async create(data: WorkflowNotificationRouteInput): Promise<string> {
    return this.post('create', {
      data: { ...toWorkflowNotificationRouteInput(data), editable: true },
      ...(data.tenantId ? { __skipGlobalUserOrgContext: true } : {}),
    });
  }
  @CRUD.ListTable({
    refEntityClass: 'com.levin.oak.base.entities.WorkflowNotificationRoute',
  })
  @CRUD.Op({ label: '查询列表' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-工作流通知路由',
    action: '查询列表',
  })
  async list(params: {
    channel?: NotificationChannel;
    enable?: boolean;
    eventName?: WorkflowNotificationEventName;
    orgId?: string;
    pageIndex: number;
    pageSize: number;
    tenantId?: string;
  }): Promise<SupportPage<WorkflowNotificationRouteRecord>> {
    const scope = toGenericSupportRequestScope(params);
    return this.get('list', {
      params: scope,
      // 显式租户条件不能继承全局选择器上的其它组织条件。
      ...(scope.tenantId && !scope.orgId && !Object.hasOwn(scope, 'orgIdList')
        ? { __skipGlobalUserOrgContext: true }
        : {}),
    });
  }
  @CRUD.Op({ label: '删除' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-工作流通知路由',
    action: '删除',
  })
  async remove(params: {
    id: string;
    orgId?: string;
    tenantId?: string;
  }): Promise<void> {
    const scope = toGenericSupportRequestScope(params);
    return this.deleteRequest('delete', {
      params: scope,
      ...(scope.tenantId && !scope.orgId
        ? { __skipGlobalUserOrgContext: true }
        : {}),
    });
  }
  @CRUD.Op({ label: '查看详情' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-工作流通知路由',
    action: '查看详情',
  })
  async retrieve(params: {
    id: string;
    orgId?: string;
    tenantId?: string;
  }): Promise<WorkflowNotificationRouteRecord> {
    const scope = toGenericSupportRequestScope(params);
    return this.get('retrieve', {
      params: scope,
      ...(scope.tenantId && !scope.orgId
        ? { __skipGlobalUserOrgContext: true }
        : {}),
    });
  }
  /** 根据服务端授权查询通知群候选，响应不包含 Webhook。 */
  async robotGroupCandidates(params: {
    channel: NotificationChannel;
    orgId?: string;
    tenantId?: string;
  }): Promise<{ channel: string; id: string; name: string }[]> {
    // 平台历史记录的空字符串表示未限定范围，不得传成非空查询参数。
    const scope = {
      channel: params.channel,
      ...(params.tenantId?.trim() ? { tenantId: params.tenantId } : {}),
      ...(params.orgId?.trim() ? { orgId: params.orgId } : {}),
    };
    return this.get('robot-group-candidates', {
      params: scope,
      // 平台空租户和空组织也是明确范围，不能由全局组织上下文补入其它组织。
      __skipGlobalUserOrgContext: true,
    });
  }
  @CRUD.Op({ label: '更新' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-工作流通知路由',
    action: '更新',
  })
  async update(
    data:
      | WorkflowNotificationRouteRecord
      | {
          enable: boolean;
          id: string;
          optimisticLock: number;
          orgId?: string;
          tenantId?: string;
        },
  ): Promise<void> {
    return this.put('update', {
      data: {
        ...('channel' in data
          ? toWorkflowNotificationRouteInput(data)
          : {
              tenantId: data.tenantId,
              orgId: data.orgId,
              enable: data.enable,
            }),
        id: data.id,
        optimisticLock: data.optimisticLock,
      },
      autoForceUpdateField: false,
      ...(data.tenantId && !data.orgId
        ? { __skipGlobalUserOrgContext: true }
        : {}),
    });
  }
}
export const workflowNotificationRouteService =
  new WorkflowNotificationRouteService();
