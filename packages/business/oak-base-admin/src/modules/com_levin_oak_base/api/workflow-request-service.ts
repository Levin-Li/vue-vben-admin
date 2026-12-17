import type { WorkflowPage } from './workflow-definition-service';

import { useUserStore } from '@vben/runtime/stores';

import {
  CRUD,
  rbacService,
  RequestService,
  ResAuthorize,
  Service,
} from '@levin/admin-framework';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';

import { OAK_BASE_API_MODULE } from './_module';

export interface WorkflowRequestRecord {
  amount: number | string;
  category: string;
  documentsComplete: boolean;
  id: string;
  optimisticLock?: number;
  resultSummary?: string;
  title: string;
}

/** 仅表达用户明确选择的范围意图，服务端仍按当前主体重新授权。 */
export interface WorkflowRequestScope {
  orgId: string;
  tenantId: string;
}

export interface WorkflowRequestActor {
  isPlatformAdmin?: boolean;
  isPlatformUser?: boolean;
  isSuperAdmin?: boolean;
  platformAdmin?: boolean;
  platformUser?: boolean;
  superAdmin?: boolean;
  tenantId?: null | string;
}

/** 普通主体省略受保护租户字段；已知跨租户拒绝，隐藏租户仅在调用方允许时交由服务端校验。 */
export function prepareWorkflowRequestScope(
  scope: Partial<WorkflowRequestScope>,
  actor: WorkflowRequestActor,
  allowHiddenTenant = false,
): Partial<WorkflowRequestScope> {
  const tenantId = scope.tenantId?.trim();
  if (!tenantId) return scope.orgId ? { orgId: scope.orgId } : {};
  if (isPlatformUser(actor)) {
    return { tenantId, ...(scope.orgId ? { orgId: scope.orgId } : {}) };
  }
  // 会话资料可能隐藏租户；普通主体不提交租户，由服务端从认证会话确定并验证实际记录。
  if (
    (!actor.tenantId && !allowHiddenTenant) ||
    (actor.tenantId && actor.tenantId !== tenantId)
  ) {
    throw new Error('流程业务申请：业务引用不属于当前会话租户，已阻止请求。');
  }
  return scope.orgId ? { orgId: scope.orgId } : {};
}

export type WorkflowRequestInput = Pick<
  WorkflowRequestRecord,
  'amount' | 'category' | 'documentsComplete' | 'title'
>;

/** 无业务状态字段的样例，仅允许提交明确公开的业务字段。 */
@Service({
  basePath: '/WorkflowRequest',
  controllerClass: 'com.levin.oak.base.controller.BizWorkflowRequestController',
  title: '流程业务申请',
  type: '业务数据-流程业务申请',
})
export class WorkflowRequestService extends RequestService {
  constructor(
    private readonly selectedScope?: () => undefined | WorkflowRequestScope,
    private readonly currentActor: () => WorkflowRequestActor = () =>
      (useUserStore().userInfo ?? {}) as WorkflowRequestActor,
    private readonly allowDraftScope = false,
  ) {
    super(OAK_BASE_API_MODULE);
  }

  @CRUD.Op({ opRefTargetType: 'None' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-流程业务申请',
    action: '创建流程业务申请',
  })
  create(data: Partial<WorkflowRequestScope> & WorkflowRequestInput) {
    // 草稿范围独立于列表范围；只接受完整的显式租户与组织，由服务端重新授权。
    const hasDraftScope =
      this.allowDraftScope && Boolean(data.tenantId || data.orgId);
    if (hasDraftScope && (!data.tenantId || !data.orgId)) {
      throw new Error('请选择归属租户和业务组织');
    }
    const scope = hasDraftScope
      ? prepareWorkflowRequestScope(
          { tenantId: data.tenantId, orgId: data.orgId },
          this.currentActor(),
        )
      : this.requestScope();
    return this.post<string>('create', {
      data: { ...toWorkflowRequestInput(data), ...scope },
      ...(hasDraftScope ? { __skipGlobalUserOrgContext: true } : {}),
    });
  }

  @CRUD.ListTable({
    refEntityClass: 'com.levin.oak.base.entities.WorkflowRequest',
  })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-流程业务申请',
    action: '查询流程业务申请',
  })
  list(params: { title?: string; pageIndex?: number; pageSize?: number } = {}) {
    const { tenantId, orgId, ...query } =
      params as Partial<WorkflowRequestScope> & typeof params;
    return this.get<WorkflowPage<WorkflowRequestRecord>>('list', {
      params: { ...query, ...this.requestScope({ tenantId, orgId }) },
    });
  }

  @CRUD.Op({ confirmText: 'None' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-流程业务申请',
    action: '查看流程业务申请',
  })
  retrieve(params: Partial<WorkflowRequestScope> & { id: string }) {
    return this.get<WorkflowRequestRecord>('retrieve', {
      params: { id: params.id, ...this.requestScope(params) },
    });
  }

  @CRUD.Op()
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-流程业务申请',
    action: '保存流程业务申请',
  })
  update(data: WorkflowRequestInput & { id: string; optimisticLock?: number }) {
    return this.put('update', {
      data: {
        ...toWorkflowRequestInput(data),
        id: data.id,
        optimisticLock: data.optimisticLock,
        ...this.requestScope(),
      },
      autoForceUpdateField: false,
    });
  }

  private requestScope(reference: Partial<WorkflowRequestScope> = {}) {
    const selected = this.selectedScope?.();
    if (
      selected &&
      reference.tenantId &&
      selected.tenantId !== reference.tenantId
    ) {
      throw new Error(
        '流程业务申请：页面选择与业务引用租户不一致，已阻止请求。',
      );
    }
    if (selected && reference.orgId && selected.orgId !== reference.orgId) {
      throw new Error(
        '流程业务申请：页面选择与业务引用组织不一致，已阻止请求。',
      );
    }
    const scope = { ...reference, ...selected };
    return prepareWorkflowRequestScope(
      scope,
      scope.tenantId ? this.currentActor() : {},
    );
  }
}

/** 当前登录用户的授权组织树，节点携带租户归属供本页显式选择。 */
export function loadWorkflowRequestOrgTree() {
  return rbacService.fetchAuthorizedOrgTree({ assembleTree: true });
}

/** 归属、流程结果及页面残留字段不能进入新增或更新载荷。 */
export function toWorkflowRequestInput(
  data: WorkflowRequestInput,
): WorkflowRequestInput {
  return {
    title: data.title,
    amount: data.amount,
    category: data.category,
    documentsComplete: data.documentsComplete,
  };
}

export const workflowRequestService = new WorkflowRequestService();
