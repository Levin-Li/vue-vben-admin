import type { WorkflowBusinessType } from '@levin/bpm-designer';
import type {
  WorkflowBusinessReference,
  WorkflowManualStart,
} from '@levin/bpm-runtime-ui';

import type { WorkflowRequestActor } from './workflow-request-service';

import { useUserStore } from '@vben/runtime/stores';

import { CRUD, ResAuthorize, Service } from '@levin/admin-framework';
import { WorkflowRuntimeService } from '@levin/bpm-runtime-ui';

import { prepareWorkflowRequestScope } from './workflow-request-service';

/** 对应业务命令服务实际校验的独立授权；HTTP入口本身仅要求登录。 */
export const workflowOperationPermissions = {
  withdraw: [] as string[],
  terminate: ['workflow.runtime.terminate'],
  recover: ['workflow.runtime.recover'],
};

/** 公共连接器维护地址，宿主按实际控制器声明登记页面操作与权限。 */
@Service({
  controllerClass: 'com.levin.oak.base.controller.BizWorkflowRuntimeController',
  title: '工作流运行时',
  type: '业务数据-工作流运行时',
})
export class OakWorkflowRuntimeService extends WorkflowRuntimeService {
  constructor(
    basePath?: string,
    private readonly currentActor: () => WorkflowRequestActor = () =>
      (useUserStore().userInfo ?? {}) as WorkflowRequestActor,
  ) {
    super(basePath);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询流程私有附件',
  })
  override attachments(
    ...args: Parameters<WorkflowRuntimeService['attachments']>
  ) {
    return super.attachments(...args);
  }
  /** 仅加载当前账号有权发起流程的业务实体标识。 */
  @ResAuthorize({ onlyRequireAuthenticated: true })
  boundBusinessTypes() {
    return this.get<string[]>('workflow-runtime/bound-business-types');
  }
  /** 查询当前实体在授权范围内是否关联流程。 */
  @ResAuthorize({ onlyRequireAuthenticated: true })
  hasBoundWorkflow(businessEntityKey: string) {
    return this.get<boolean>('workflow-runtime/has-bound-workflow', {
      params: this.selectionScope({ businessEntityKey, tenantId: undefined }),
    });
  }

  /** 按单条业务记录读取已授权的关联流程。 */
  @ResAuthorize({ onlyRequireAuthenticated: true })
  boundWorkflows(reference: WorkflowBusinessReference) {
    return this.get<WorkflowManualStart[]>('workflow-runtime/bound-workflows', {
      params: this.selectionScope(reference),
    });
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '发起业务流程',
  })
  override businessRecords(
    ...args: Parameters<WorkflowRuntimeService['businessRecords']>
  ) {
    return super.businessRecords(this.selectionScope(args[0]));
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询流程业务能力目录',
  })
  catalog() {
    return this.get<WorkflowBusinessType[]>('workflow-runtime/business-types');
  }

  @CRUD.Op({ label: '办理' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '完成工作流待办',
  })
  override complete(...args: Parameters<WorkflowRuntimeService['complete']>) {
    return super.complete(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询我收到的流程抄送',
  })
  override copied(...args: Parameters<WorkflowRuntimeService['copied']>) {
    return super.copied(...args);
  }

  @CRUD.Op({ label: '发送抄送' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '发送流程抄送',
  })
  override copy(...args: Parameters<WorkflowRuntimeService['copy']>) {
    return super.copy(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询流程抄送接收人',
  })
  override copyRecipients(
    ...args: Parameters<WorkflowRuntimeService['copyRecipients']>
  ) {
    return super.copyRecipients(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '撤销本人待绑定任务附件',
  })
  override deletePendingAttachment(
    ...args: Parameters<WorkflowRuntimeService['deletePendingAttachment']>
  ) {
    return super.deletePendingAttachment(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询我的工作流已办',
  })
  override done(...args: Parameters<WorkflowRuntimeService['done']>) {
    return super.done(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '下载流程私有附件',
  })
  override downloadAttachment(
    ...args: Parameters<WorkflowRuntimeService['downloadAttachment']>
  ) {
    return super.downloadAttachment(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询业务流程资格',
  })
  override eligibility(
    ...args: Parameters<WorkflowRuntimeService['eligibility']>
  ) {
    return super.eligibility(this.businessScope(args[0]));
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询业务流程历史',
  })
  override history(...args: Parameters<WorkflowRuntimeService['history']>) {
    return super.history(this.businessScope(args[0]));
  }

  // 链接读取不要求列表资源动作，服务端重新校验实例参与和业务读取范围。
  @ResAuthorize({ onlyRequireAuthenticated: true })
  override instance(...args: Parameters<WorkflowRuntimeService['instance']>) {
    return super.instance(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '发起业务流程',
  })
  override manualStarts(
    ...args: Parameters<WorkflowRuntimeService['manualStarts']>
  ) {
    return super.manualStarts(this.selectionScope(args[0] ?? {}));
  }

  @CRUD.Op({ label: '开启新办理轮次' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '开启业务流程新轮次',
  })
  override newRound(...args: Parameters<WorkflowRuntimeService['newRound']>) {
    return super.newRound(this.businessScope(args[0]));
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询本人待绑定任务附件',
  })
  override pendingAttachments(
    ...args: Parameters<WorkflowRuntimeService['pendingAttachments']>
  ) {
    return super.pendingAttachments(...args);
  }

  @CRUD.Op({ label: '二次验证' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '签发工作流节点二次验证挑战',
  })
  override prepareStepUpAuth(
    ...args: Parameters<WorkflowRuntimeService['prepareStepUpAuth']>
  ) {
    return super.prepareStepUpAuth(...args);
  }

  @ResAuthorize({ onlyRequireAuthenticated: true })
  override recover(command: Parameters<WorkflowRuntimeService['recover']>[0]) {
    return super.recover(this.businessScope(command));
  }

  @CRUD.Op({ label: '重新提交流程' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '重提已结束业务流程',
  })
  override resubmit(...args: Parameters<WorkflowRuntimeService['resubmit']>) {
    return super.resubmit(this.businessScope(args[0]));
  }

  @CRUD.Op({ label: '重试业务处理' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '重试业务流程交付',
  })
  override retry(...args: Parameters<WorkflowRuntimeService['retry']>) {
    return super.retry(this.businessScope(args[0]));
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询业务办理轮次状态',
  })
  override roundState(
    ...args: Parameters<WorkflowRuntimeService['roundState']>
  ) {
    return super.roundState(this.businessScope(args[0]));
  }

  @CRUD.Op({ label: '保存' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '完成工作流待办',
  })
  override saveTask(...args: Parameters<WorkflowRuntimeService['saveTask']>) {
    return super.saveTask(...args);
  }

  @CRUD.Op({ label: '发起流程' })
  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '发起业务流程',
  })
  override start(...args: Parameters<WorkflowRuntimeService['start']>) {
    return super.start(this.businessScope(args[0]));
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询我发起的工作流',
  })
  override started(...args: Parameters<WorkflowRuntimeService['started']>) {
    return super.started(...args);
  }

  // 查看我的工作流任务只依赖认证会话，任务资格和业务权限由详情接口判定。
  @ResAuthorize({ onlyRequireAuthenticated: true })
  override task(...args: Parameters<WorkflowRuntimeService['task']>) {
    return super.task(...args);
  }

  @ResAuthorize({ onlyRequireAuthenticated: true })
  override terminate(
    command: Parameters<WorkflowRuntimeService['terminate']>[0],
  ) {
    return super.terminate(this.businessScope(command));
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '查询我的工作流待办',
  })
  override todo(...args: Parameters<WorkflowRuntimeService['todo']>) {
    return super.todo(...args);
  }

  @ResAuthorize({
    domain: 'WorkflowRuntime',
    type: '业务数据-工作流运行时',
    action: '上传私有任务附件',
  })
  override uploadAttachment(
    ...args: Parameters<WorkflowRuntimeService['uploadAttachment']>
  ) {
    return super.uploadAttachment(...args);
  }

  @ResAuthorize({ onlyRequireAuthenticated: true })
  override withdraw(
    command: Parameters<WorkflowRuntimeService['withdraw']>[0],
  ) {
    return super.withdraw(this.businessScope(command));
  }

  private businessScope<T extends WorkflowBusinessReference>(input: T) {
    // 先移除原范围再合并授权后的范围，避免普通租户tenantId被原命令重新带回。
    // 其余完整命令保持不变，尤其来源、修订、轮次与幂等键不得在技术重放时丢失。
    const { tenantId, orgId, ...command } = input;
    const scope = prepareWorkflowRequestScope(
      { tenantId, orgId },
      tenantId ? this.currentActor() : {},
      true,
    );
    return { ...command, ...scope };
  }

  private selectionScope<T extends { tenantId?: string }>(input: T) {
    // 目录/选择器请求沿用普通租户受保护参数规则，保留显式分页与契约。
    const { tenantId, ...query } = input;
    return {
      ...query,
      ...prepareWorkflowRequestScope(
        { tenantId },
        tenantId ? this.currentActor() : {},
        true,
      ),
    };
  }
}

export const workflowRuntimeService = new OakWorkflowRuntimeService();
