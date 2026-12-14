/**
 * 流程执行组件的稳定展示契约。
 * 实际动作许可、字段必填与二次验证要求必须来自服务端，不由组件自行推断。
 */
export interface WorkflowTaskAction {
  addSignPositions?: WorkflowOption[];
  candidateUsers?: WorkflowOption[];
  code: string;
  /** 本动作允许编辑的字段，只能收窄节点公开的可写字段。 */
  editableFields?: string[];
  label: string;
  /** 本动作额外必填字段，服务端授权后返回。 */
  requiredFields?: string[];
  requiresComment?: boolean;
  returnTargets?: WorkflowOption[];
}

/** 选项必须来自本次任务的服务端授权结果，不提供任意人员输入。 */
export interface WorkflowOption {
  label: string;
  value: string;
}
export interface WorkflowBusinessReference {
  businessId: string;
  businessType: string;
  /** 手动目录选择的契约约束；对象入口缺省由服务端匹配全部授权版本。 */
  contractVersion?: string;
  orgId?: string;
  /** 用户明确选择的候选作用域，服务端仍须校验实际对象归属与访问权限。 */
  tenantId?: string;
}
export interface WorkflowBusinessField {
  key: string;
  label: string;
  value?: unknown;
}

/** 私有附件只暴露最小元数据，原始字节仅经当前授权下载接口获取。 */
export interface WorkflowAttachmentMeta {
  attached: boolean;
  contentSha256: string;
  fileName: string;
  id: string;
  mimeType: string;
  sizeBytes: number;
}
export interface WorkflowBusinessDetail extends WorkflowBusinessReference {
  businessFields?: WorkflowBusinessField[];
  businessTitle?: string;
  detailComponentKey?: string;
}

export interface WorkflowNotification {
  channel: string;
  content: string;
  createdAt?: string;
  read?: boolean;
  title?: string;
}
export interface WorkflowTimelineItem {
  action?: string;
  actor?: string;
  comment?: string;
  id?: string;
  name: string;
  nodeId?: string;
  status?: string;
  taskId?: string;
  time?: string;
}

export type WorkflowNodeStatus =
  | 'active'
  | 'cancelled'
  | 'completed'
  | 'pending'
  | 'skipped';
export interface WorkflowDiagramNode {
  /** 仅服务端执行事实；不从浏览器点击次数计算会签或并行进度。 */
  completedCount?: null | number;
  id: string;
  name: string;
  status?: WorkflowNodeStatus;
  totalCount?: null | number;
  type?: string;
  waitingCount?: null | number;
  x?: number;
  y?: number;
}
export interface WorkflowDiagramEdge {
  id: string;
  source: string;
  target: string;
}
export interface WorkflowFormItem {
  key: string;
  label: string;
  options?: Array<{ label: string; value: boolean | number | string }>;
  readOnly?: boolean;
  required?: boolean;
  type?: 'boolean' | 'date' | 'number' | 'select' | 'text' | 'textarea';
  value?: unknown;
}

/** 运行命令绑定业务引用与去重标识，身份始终由服务端会话决定。 */
export type WorkflowInstanceOperation = 'recover' | 'terminate' | 'withdraw';
export interface WorkflowInstanceOperationCommand extends WorkflowBusinessReference {
  dispatchId?: string;
  instanceId: string;
  reason: string;
  requestId: string;
}

export interface WorkflowTaskView {
  actions?: WorkflowTaskAction[];
  allowedOperations?: string[];
  allowedStateEvents?: WorkflowOption[];
  batchApproval?: boolean;
  businessBasisChanged?: boolean;
  businessFields?: WorkflowBusinessField[];
  businessId?: string;
  businessRevision?: string;
  businessTitle?: string;
  businessType?: string;
  canSave?: boolean;
  definitionId?: string;
  definitionName?: string;
  detailComponentKey?: string;
  effectStatus?: string;
  executionStatus?: string;
  formItems?: WorkflowFormItem[];
  initiatorName?: string;
  notifications?: WorkflowNotification[];
  operationBlockedReason?: string;
  orgId?: string;
  outcome?: string;
  pendingDispatchId?: string;
  previousFields?: WorkflowBusinessField[];
  processDiagramEdges?: WorkflowDiagramEdge[];
  processDiagramNodes?: WorkflowDiagramNode[];
  processInstanceId?: string;
  /** 固定版本模型标识，任务图不按第三版树或第四版状态图解释。 */
  processSchemaVersion?: number;
  relevantTime?: string;
  requiredFields?: string[];
  stateVisitId?: string;
  status?: string;
  taskDefinitionKey?: string;
  taskId: string;
  taskName?: string;
  tenantId?: string;
  timeline?: WorkflowTimelineItem[];
  timelineTruncated?: boolean;
  verificationTypes?: string[];
}

/** 运行四分栏由服务端授权并按游标分页；不提供推测出的总数。 */
export interface WorkflowRuntimePage<T> {
  hasMore: boolean;
  items: T[];
  nextCursor?: string;
}

export interface WorkflowRuntimePageQuery {
  cursor?: string;
  flowId?: string;
  keyword?: string;
  size?: number;
  timeFrom?: string;
}

export interface WorkflowInstanceView {
  allowedOperations?: string[];
  allowedStateEvents?: WorkflowOption[];
  attemptNo?: number;
  businessBasisChanged?: boolean;
  businessContractVersion?: string;
  businessId?: string;
  businessTitle?: string;
  businessType?: string;
  definitionId?: string;
  definitionName?: string;
  definitionVersionId?: string;
  effectStatus?: string;
  executionStatus?: string;
  initiatorName?: string;
  instanceId: string;
  lastError?: string;
  operationBlockedReason?: string;
  orgId?: string;
  outcome?: string;
  pendingDispatchId?: string;
  processDefinitionId?: string;
  processDiagramEdges?: WorkflowDiagramEdge[];
  processDiagramNodes?: WorkflowDiagramNode[];
  /** 固定版本模型标识，任务图不按第三版树或第四版状态图解释。 */
  processSchemaVersion?: number;
  purposeKey?: string;
  relevantTime?: string;
  roundId?: string;
  /** 平台用途运行记录标识，显式重提必须引用它而不是引擎实例标识。 */
  runId?: string;
  stateVisitId?: string;
  status: string;
  tenantId?: string;
  timeline?: WorkflowTimelineItem[];
  timelineTruncated?: boolean;
}

/** 所有动作参数与审批意见均参与二次验证，禁止动作切换后沿用旧凭据。 */
export interface WorkflowActionInput {
  addSignPosition?: string;
  attachmentIds?: string[];
  comment?: string;
  formData: Record<string, unknown>;
  targetNodeId?: string;
  targetUserId?: string;
  targetUserIds?: string[];
}

export interface WorkflowTaskSubmitPayload extends WorkflowActionInput {
  action: WorkflowTaskAction;
  verificationCode?: string;
  verificationType?: string;
}

/** 挑战只可交付给发起准备请求时的任务及输入代际。 */
export interface WorkflowVerificationChallenge {
  contextVersion: number;
  interactionData?: unknown;
  successful: boolean;
  taskId: string;
  verificationType: string;
}

/** 保存仅写授权字段，固定修订与去重键不推进任务。 */
export interface WorkflowTaskSaveRequest {
  actionCode: 'save';
  attachmentIds?: string[];
  expectedBusinessRevision: string;
  formData: Record<string, unknown>;
  idempotencyKey: string;
  taskId: string;
}

export interface WorkflowCompleteRequest extends WorkflowActionInput {
  actionCode: string;
  expectedBusinessRevision?: string;
  formSummary?: string;
  taskId: string;
  verificationCode?: string;
  verificationType?: string;
}

export interface WorkflowEligibility {
  definitionVersionId?: string;
  eligible: boolean;
  purposeKey: string;
  purposeName?: string;
  reasons?: string[];
  /** event 用途不能被普通发起按钮触发，只能走受控事件或同轮重提。 */
  startMode?: 'event' | 'manual';
}

export interface WorkflowRoundState {
  active: boolean;
  contractVersion: string;
  currentRoundId?: string;
  reasons?: string[];
  /** 服务端完整校验同轮最新失败来源后返回；不能从截断历史猜测。 */
  resubmittableRunIds?: string[];
  revision: string;
}

/** 手动发起目录只包含后端按当前业务读取权限过滤的已发布用途。 */
export interface WorkflowManualStart {
  businessType: string;
  contractVersion: string;
  definitionName: string;
  purposeKey: string;
  purposeName: string;
}

/** 记录选择器只投影当前主体有权读取的最小业务引用。 */
export interface WorkflowStartRecord extends WorkflowBusinessReference {
  businessTitle?: string;
}

/** 发起目录与业务记录按页授权，不提供未经授权统计的总数。 */
export interface WorkflowStartPage<T> {
  hasMore: boolean;
  items: T[];
  pageIndex: number;
}
export interface WorkflowStartPageQuery {
  keyword?: string;
  pageIndex?: number;
  pageSize?: number;
  tenantId?: string;
}

/** 事件不携带目标状态，服务端以固定版本、旧访问和最新业务值决定路线。 */
export interface WorkflowStateEventCommand {
  eventId: string;
  expectedVisitId: string;
  idempotencyKey: string;
  instanceId: string;
}
