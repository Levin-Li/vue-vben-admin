<script lang="ts" setup>
import type { Component } from 'vue';

import type {
  WorkflowActionInput,
  WorkflowAttachmentMeta,
  WorkflowInstanceOperation,
  WorkflowInstanceOperationCommand,
  WorkflowInstanceView,
  WorkflowOption,
  WorkflowRuntimePage,
  WorkflowRuntimePageQuery,
  WorkflowTaskSubmitPayload,
  WorkflowTaskView,
  WorkflowVerificationChallenge,
} from './types';
import type { WorkflowPersonalPeriod } from './workflow-personal-filters';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { useTableDesignPixels } from '@levin/admin-framework/framework-commons/shared/design-scale';
import CrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
// 待办列表和具名槽依赖真实组件，不能退化为未注册的自定义DOM标签。
import {
  Alert as AAlert,
  Button as AButton,
  Card as ACard,
  Col as ACol,
  Empty as AEmpty,
  Form as AForm,
  Input as AInput,
  List as AList,
  ListItem as AListItem,
  Row as ARow,
  Select as ASelect,
  Space as ASpace,
  TabPane as ATabPane,
  Tabs as ATabs,
  Timeline as ATimeline,
  TimelineItem as ATimelineItem,
  Popconfirm as BatchConfirm,
  Input as BatchInput,
} from 'ant-design-vue';

import { mayBatch, sameApproval } from './workflow-batch';
import { workflowTitle } from './workflow-display';
import WorkflowInstanceOperations from './workflow-instance-operations.vue';
import {
  createPersonalWorkflowCrudConfig,
  isPersonalWorkflowInstance,
  isPersonalWorkflowTask,
} from './workflow-personal-crud';
import { personalPeriodStart } from './workflow-personal-filters';
import WorkflowProcessDiagram from './workflow-process-diagram.vue';
import { WorkflowRuntimeService } from './workflow-runtime-service';
import WorkflowStateEvents from './workflow-state-events.vue';
import { workflowStatusLabel } from './workflow-task-form';
import WorkflowTaskPanel from './workflow-task-panel.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const layoutPx = useTableDesignPixels();
const props = withDefaults(
  defineProps<{
    canComplete?: boolean;
    canDeletePendingAttachment?: boolean;
    canDownloadAttachment?: boolean;
    canLoadCopyRecipients?: boolean;
    canRecover?: boolean;
    canRetry?: boolean;
    canSaveTask?: boolean;
    canSendCopy?: boolean;
    canTerminate?: boolean;
    canUploadAttachment?: boolean;
    canViewAttachments?: boolean;
    canViewCopied?: boolean;
    canViewDone?: boolean;
    canViewPendingAttachments?: boolean;
    canViewStarted?: boolean;
    canViewTargetInstance?: boolean;
    canViewTargetTask?: boolean;
    canViewTodo?: boolean;
    canWithdraw?: boolean;
    detailComponents?: Record<string, Component>;
    listPermissions?: Partial<
      Record<'copied' | 'done' | 'started' | 'todo', string[]>
    >;
    loadCopyRecipients?: (
      instanceId: string,
      keyword: string,
    ) => Promise<WorkflowOption[]>;
    loadTargetInstance?: (instanceId: string) => Promise<WorkflowInstanceView>;
    loadTargetTask?: (taskId: string) => Promise<WorkflowTaskView>;
    service?: WorkflowRuntimeService;
    targetInstanceId?: string;
    targetTaskId?: string;
  }>(),
  {
    canComplete: true,
    canSaveTask: false,
    canWithdraw: false,
    canTerminate: false,
    canRecover: false,
    canDownloadAttachment: false,
    canDeletePendingAttachment: false,
    canUploadAttachment: false,
    canViewPendingAttachments: false,
    canViewAttachments: false,
    canViewDone: true,
    canViewStarted: true,
    canViewTodo: true,
    canViewTargetTask: false,
    canViewTargetInstance: false,
    targetTaskId: undefined,
    targetInstanceId: undefined,
    loadTargetTask: undefined,
    loadTargetInstance: undefined,
    detailComponents: undefined,
    canViewCopied: true,
    canSendCopy: false,
    canLoadCopyRecipients: false,
    loadCopyRecipients: undefined,
    service: undefined,
    listPermissions: undefined,
  },
);
const emit = defineEmits<{
  completed: [task: WorkflowTaskView];
  error: [error: unknown];
  retried: [instanceId: string];
  saved: [task: WorkflowTaskView];
}>();
// 默认连接器只创建一次，避免响应式刷新导致重复初始化。
const defaultService = new WorkflowRuntimeService();
const service = computed(() => props.service ?? defaultService);
// 独立包默认保留全部分栏；宿主必须按当前 API 方法权限显式关闭无权分栏。
const canViewTodo = computed(() => props.canViewTodo !== false);
const canViewDone = computed(() => props.canViewDone !== false);
const canViewStarted = computed(() => props.canViewStarted !== false);
const canViewCopied = computed(() => props.canViewCopied !== false);
const activeKey = ref(
  (['todo', 'done', 'started', 'copied'] as const).find(
    (key) =>
      ({
        todo: canViewTodo.value,
        done: canViewDone.value,
        started: canViewStarted.value,
        copied: canViewCopied.value,
      })[key],
  ) ?? '',
);
const loading = ref(false);
type TabKey = 'copied' | 'done' | 'started' | 'todo';
const searchText = ref('');
const selectedFlow = ref<string>();
// 未办结任务按原始创建日期查询，今天交接的旧任务也必须能在默认列表找到。
function defaultPeriod(): WorkflowPersonalPeriod {
  return activeKey.value === 'todo' ? 'all' : 'halfYear';
}
const period = ref<WorkflowPersonalPeriod>(defaultPeriod());
const filters = ref<WorkflowRuntimePageQuery>({
  timeFrom: personalPeriodStart(period.value),
});
const flowOptions = ref<WorkflowOption[]>([]);
const flowKeyword = ref('');
const flowCursor = ref<string>();
const flowHasMore = ref(false);
const flowLoading = ref(false);
let flowOptionsVersion = 0;
// 四个分栏由各自的标准CRUD维护游标；刷新通过代际重新挂载，避免两份页码状态。
const listEpoch = ref(0);
const tabs = computed(() => [
  ...(canViewTodo.value ? [{ key: 'todo' as const, label: '待我处理' }] : []),
  ...(canViewDone.value ? [{ key: 'done' as const, label: '我已处理' }] : []),
  ...(canViewStarted.value
    ? [{ key: 'started' as const, label: '我发起的' }]
    : []),
  ...(canViewCopied.value
    ? [{ key: 'copied' as const, label: '抄送我的' }]
    : []),
]);
const listConfigs = computed(() =>
  Object.fromEntries(
    tabs.value.map((tab) => [
      tab.key,
      createPersonalWorkflowCrudConfig(
        tab.key,
        (query) => loadPage(tab.key, query),
        {
          path:
            typeof service.value.buildRequestPath === 'function'
              ? service.value.buildRequestPath(`workflow-runtime/${tab.key}`)
              : `/com.levin.oak.base/V1/api/workflow-runtime/${tab.key}`,
          permissions: props.listPermissions?.[tab.key] ?? [],
        },
      ),
    ]),
  ),
);
const selectedTask = ref<WorkflowTaskView>();
// 仅存本次工作台的个人短语，切换用户时宿主按身份重新挂载。
const phrases = ref<string[]>([]);
function remember(value: string) {
  if (value.trim() && value.length <= 80)
    phrases.value = [
      value.trim(),
      ...phrases.value.filter((p) => p !== value.trim()),
    ].slice(0, 6);
}
const queue = ref<WorkflowTaskView[]>([]);
const batchNote = ref('');
const batchResult = ref('');
const canBatch = computed(
  () =>
    activeKey.value === 'todo' &&
    canViewTodo.value &&
    props.canComplete &&
    (!props.loadTargetTask || props.canViewTargetTask),
);
let batchGeneration = 0;
function clearBatch() {
  ++batchGeneration;
  queue.value = [];
  batchNote.value = '';
}
watch(
  canBatch,
  () => {
    clearBatch();
    batchResult.value = '';
  },
  { flush: 'sync' },
);
onBeforeUnmount(clearBatch);
function enqueue(task: WorkflowTaskView) {
  if (
    canBatch.value &&
    mayBatch(task) &&
    queue.value.length < 20 &&
    !queue.value.some((t) => t.taskId === task.taskId)
  )
    queue.value.push(task);
}
async function approveBatch() {
  if (
    !canBatch.value ||
    submitting.value ||
    queue.value.length === 0 ||
    !batchNote.value.trim()
  )
    return;
  const token = batchGeneration;
  const results: string[] = [];
  const note = batchNote.value.trim();
  submitting.value = true;
  batchResult.value = '';
  try {
    for (const [index, entry] of queue.value.entries()) {
      if (token !== batchGeneration || !canBatch.value) return;
      try {
        const current = props.loadTargetTask
          ? await props.loadTargetTask(entry.taskId)
          : await service.value.task(entry.taskId);
        if (token !== batchGeneration || !canBatch.value) return;
        if (!sameApproval(entry, current)) {
          results.push(`第${index + 1}笔已变化，未提交`);
          continue;
        }
        const result = await service.value.complete({
          taskId: entry.taskId,
          actionCode: 'approve',
          expectedBusinessRevision: entry.businessRevision,
          formData: {},
          comment: note,
        });
        if (token !== batchGeneration) return;
        emit('completed', result);
        results.push(`第${index + 1}笔已同意`);
      } catch {
        results.push(`第${index + 1}笔未确认成功，请核对待办和历史`);
      }
    }
    if (token === batchGeneration) {
      clearBatch();
      batchResult.value = results.join('；');
      await refresh();
    }
  } finally {
    submitting.value = false;
  }
}
const selectedInstance = ref<WorkflowInstanceView>();
const attachedFiles = ref<WorkflowAttachmentMeta[]>([]);
const pendingFiles = ref<WorkflowAttachmentMeta[]>([]);
const instanceFiles = ref<WorkflowAttachmentMeta[]>([]);
const uploadingFile = ref(false);
const downloadingFile = ref<string>();
const deletingFile = ref<string>();
const instanceDetail = ref<HTMLElement>();
const taskDetail = ref<HTMLElement>();
const submitting = ref(false);
const retrying = ref<string>();
const sendingCopy = ref(false);
const copyRecipients = ref<string[]>([]);
const copyOptions = ref<WorkflowOption[]>([]);
const loadingCopyOptions = ref(false);
let copyOptionsVersion = 0;
const errorMessage = ref('');
const listLoadError = ref(false);
const listHasMore = ref(false);
// 邮件链接只定位授权详情；链接本身不包含身份或办理命令。
const targetMessage = ref('');
const targetSelected = ref(false);
let targetVersion = 0;
const verificationMessage = ref('');
const verificationChallenge = ref<WorkflowVerificationChallenge>();
let refreshVersion = 0;
let attachmentVersion = 0;
let pendingVersion = 0;
let verificationVersion = 0;

// 分栏切换后移除旧分栏详情，防止我发起实例在抄送分栏继续展示。
const listRefs: Partial<Record<TabKey, { reload: () => Promise<unknown>; searchFromFirstPage?: () => void }>> =
  {};
function registerList(key: TabKey, instance: unknown) {
  listRefs[key] = instance as (typeof listRefs)[TabKey];
}
watch(activeKey, () => {
  ++refreshVersion;
  loading.value = false;
  clearSelection();
  // 切换分栏时恢复各自的时间范围，旧页、候选和迟到响应不能进入当前分栏。
  resetFilters();
  void loadTarget();
});

function resetFilters() {
  searchText.value = '';
  selectedFlow.value = undefined;
  period.value = defaultPeriod();
  flowOptions.value = [];
  flowCursor.value = undefined;
  flowHasMore.value = false;
  flowLoading.value = false;
  flowKeyword.value = '';
  ++flowOptionsVersion;
  applyFilters(true);
}

let filterTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleFilters() {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(() => applyFilters(), 350);
}
onBeforeUnmount(() => clearTimeout(filterTimer));

function applyFilters(remount = false) {
  clearTimeout(filterTimer);
  filters.value = {
    keyword: searchText.value.trim() || undefined,
    flowId: selectedFlow.value || undefined,
    timeFrom: personalPeriodStart(period.value),
  };
  const search = listRefs[activeKey.value as TabKey]?.searchFromFirstPage;
  if (remount || !search) {
    ++refreshVersion;
    clearSelection();
    clearPages();
  } else {
    search();
  }
}

/** 候选只来自当前分栏受权记录；空页也保留继续读取入口。 */
async function loadFlowOptions(keyword = '', append = false) {
  const key = activeKey.value as TabKey;
  if (!tabs.value.some((item) => item.key === key)) return;
  if (append && (!flowHasMore.value || !flowCursor.value)) return;
  const version = ++flowOptionsVersion;
  flowLoading.value = true;
  if (!append) {
    flowKeyword.value = keyword;
    flowCursor.value = undefined;
    flowHasMore.value = false;
    flowOptions.value = [];
  }
  try {
    const page = await service.value.flowOptions({
      tab: key,
      keyword: flowKeyword.value || undefined,
      cursor: append ? flowCursor.value : undefined,
      size: 20,
    });
    if (version !== flowOptionsVersion || activeKey.value !== key) return;
    const options = append ? [...flowOptions.value, ...page.items] : page.items;
    flowOptions.value = options.filter(
      (item, index) =>
        options.findIndex((x) => x.value === item.value) === index,
    );
    flowCursor.value = page.nextCursor;
    flowHasMore.value = page.hasMore;
  } catch (error) {
    if (version === flowOptionsVersion) emit('error', error);
  } finally {
    if (version === flowOptionsVersion) flowLoading.value = false;
  }
}

async function loadPendingAttachments(taskId: string) {
  const version = ++pendingVersion;
  // 待绑定附件只属于当前活动待办，已办详情不能再调用任务专用接口。
  if (
    !props.canViewPendingAttachments ||
    (activeKey.value !== 'todo' && !targetSelected.value) ||
    selectedTask.value?.status !== 'Todo'
  )
    return;
  try {
    const result = await service.value.pendingAttachments(taskId);
    if (version === pendingVersion && selectedTask.value?.taskId === taskId)
      pendingFiles.value = result;
  } catch (error) {
    if (version !== pendingVersion) return;
    pendingFiles.value = [];
    emit('error', error);
  }
}

async function loadAttachments(
  instanceId: string,
  target: 'instance' | 'task',
) {
  const version = ++attachmentVersion;
  if (!props.canViewAttachments) {
    attachedFiles.value = [];
    instanceFiles.value = [];
    return;
  }
  try {
    // 列表只通过服务端当前授权入口取得；迟到响应不能落入另一任务或实例。
    const result = await service.value.attachments(instanceId);
    if (version !== attachmentVersion) return;
    if (
      target === 'task' &&
      selectedTask.value?.processInstanceId === instanceId
    )
      attachedFiles.value = result;
    if (
      target === 'instance' &&
      selectedInstance.value?.instanceId === instanceId
    )
      instanceFiles.value = result;
  } catch (error) {
    if (version !== attachmentVersion) return;
    if (target === 'task') attachedFiles.value = [];
    else instanceFiles.value = [];
    emit('error', error);
  }
}

watch(
  () => selectedTask.value?.taskId,
  () => {
    ++pendingVersion;
    ++attachmentVersion;
    ++verificationVersion;
    pendingFiles.value = [];
    attachedFiles.value = [];
    verificationMessage.value = '';
    verificationChallenge.value = undefined;
    const taskId = selectedTask.value?.taskId;
    if (taskId) void loadPendingAttachments(taskId);
    const instanceId = selectedTask.value?.processInstanceId;
    if (instanceId) void loadAttachments(instanceId, 'task');
  },
);

watch(
  () => props.canViewPendingAttachments,
  () => {
    const taskId = selectedTask.value?.taskId;
    if (taskId) void loadPendingAttachments(taskId);
  },
);

watch(
  () => selectedInstance.value?.instanceId,
  () => {
    instanceFiles.value = [];
    const instanceId = selectedInstance.value?.instanceId;
    if (instanceId && (activeKey.value === 'started' || targetSelected.value))
      void loadAttachments(instanceId, 'instance');
  },
);

watch(
  () => props.canViewAttachments,
  () => {
    attachedFiles.value = [];
    instanceFiles.value = [];
    const taskInstance = selectedTask.value?.processInstanceId;
    const startedInstance = selectedInstance.value?.instanceId;
    if (taskInstance) void loadAttachments(taskInstance, 'task');
    else if (
      startedInstance &&
      (activeKey.value === 'started' || targetSelected.value)
    )
      void loadAttachments(startedInstance, 'instance');
  },
);

async function uploadAttachment(file: File) {
  const task = selectedTask.value;
  if (
    !props.canUploadAttachment ||
    task?.status !== 'Todo' ||
    uploadingFile.value
  )
    return;
  if (
    file.size === 0 ||
    file.size > 5 * 1024 * 1024 ||
    pendingFiles.value.length >= 5
  ) {
    errorMessage.value = '附件须非空、单件不超过5 MiB，且同一任务最多五件。';
    return;
  }
  uploadingFile.value = true;
  ++pendingVersion;
  errorMessage.value = '';
  try {
    const uploaded = await service.value.uploadAttachment(task.taskId, file);
    if (selectedTask.value?.taskId !== task.taskId) return;
    pendingFiles.value = [...pendingFiles.value, uploaded];
  } catch (error) {
    errorMessage.value = '私有附件上传失败，已保留当前审批输入。';
    emit('error', error);
  } finally {
    uploadingFile.value = false;
  }
}

async function deletePendingAttachment(item: WorkflowAttachmentMeta) {
  const taskId = selectedTask.value?.taskId;
  if (
    !props.canDeletePendingAttachment ||
    !taskId ||
    item.attached ||
    deletingFile.value
  )
    return;
  deletingFile.value = item.id;
  try {
    await service.value.deletePendingAttachment(taskId, item.id);
    if (selectedTask.value?.taskId === taskId) {
      ++pendingVersion;
      pendingFiles.value = pendingFiles.value.filter(
        (file) => file.id !== item.id,
      );
    }
  } catch (error) {
    errorMessage.value = '撤销待提交附件失败，请检查当前任务和业务权限。';
    emit('error', error);
  } finally {
    deletingFile.value = undefined;
  }
}

async function downloadAttachment(item: WorkflowAttachmentMeta) {
  if (!props.canDownloadAttachment || !item.attached || downloadingFile.value)
    return;
  downloadingFile.value = item.id;
  try {
    const blob = await service.value.downloadAttachment(item.id);
    if (!(blob instanceof Blob)) throw new Error('附件下载未返回二进制内容');
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = item.fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    // 浏览器异步接收 Blob 下载；过早撤销会使点击完成却没有实际下载事件。
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    errorMessage.value = '附件下载未成功，请检查当前业务和流程权限。';
    emit('error', error);
  } finally {
    downloadingFile.value = undefined;
  }
}

function attachmentLabel(item: WorkflowAttachmentMeta) {
  return `${item.fileName}（${item.sizeBytes} 字节）`;
}

function clearSelection() {
  ++targetVersion;
  targetSelected.value = false;
  targetMessage.value = '';
  selectedTask.value = undefined;
  selectedInstance.value = undefined;
  attachedFiles.value = [];
  pendingFiles.value = [];
  instanceFiles.value = [];
  copyRecipients.value = [];
  copyOptions.value = [];
  verificationMessage.value = '';
  verificationChallenge.value = undefined;
  ++attachmentVersion;
  ++pendingVersion;
  ++verificationVersion;
  ++copyOptionsVersion;
}

function clearPages() {
  ++listEpoch.value;
  for (const key of Object.keys(listRefs) as TabKey[]) delete listRefs[key];
}

// 标准CRUD只透传真实接口支持的游标和页大小，不把本页筛选伪装为全局查询。
async function loadPage(key: TabKey, query: { cursor?: string; size: number }) {
  const allowed = () => tabs.value.some((tab) => tab.key === key);
  if (!allowed() || activeKey.value !== key)
    return { items: [], hasMore: false };
  clearBatch();
  const version = ++refreshVersion;
  loading.value = true;
  listLoadError.value = false;
  listHasMore.value = false;
  clearSelection();
  try {
    const result: WorkflowRuntimePage<WorkflowInstanceView | WorkflowTaskView> =
      await service.value[key]({ ...query, ...filters.value });
    if (version !== refreshVersion || activeKey.value !== key || !allowed())
      return { items: [], hasMore: false };
    listHasMore.value = result.hasMore;
    return result;
  } catch (error) {
    if (version === refreshVersion) {
      listLoadError.value = true;
      emit('error', error);
    }
    throw error;
  } finally {
    if (version === refreshVersion) {
      loading.value = false;
      await loadTarget();
    }
  }
}

// 链接目标通过当前会话的专用读取接口重新授权，不扫描或扩大列表数据范围。
async function loadTarget() {
  const version = ++targetVersion;
  const taskId = props.targetTaskId;
  const instanceId = props.targetInstanceId;
  if (!taskId && !instanceId) return;
  targetMessage.value = '正在加载邮件关联的流程信息……';
  try {
    if (taskId && props.canViewTargetTask && props.loadTargetTask) {
      const task = await props.loadTargetTask(taskId);
      if (version !== targetVersion) return;
      if (task.taskId !== taskId) throw new Error('流程任务定位结果不一致');
      selectedTask.value = task;
      targetSelected.value = true;
      if (task.status === 'Todo') {
        targetMessage.value = task.actions?.length
          ? '已定位邮件关联任务，请核对内容后办理。'
          : '已定位邮件关联任务，当前无可用办理动作。';
      } else {
        targetMessage.value = '该任务已结束，当前显示只读详情。';
      }
    } else if (
      !taskId &&
      instanceId &&
      props.canViewTargetInstance &&
      props.loadTargetInstance
    ) {
      const instance = await props.loadTargetInstance(instanceId);
      if (version !== targetVersion) return;
      if (instance.instanceId !== instanceId)
        throw new Error('流程实例定位结果不一致');
      selectedInstance.value = instance;
      targetSelected.value = true;
      targetMessage.value = '已定位邮件关联流程，当前显示只读详情。';
    } else {
      targetMessage.value =
        '该流程信息不可用或当前账号无权查看，请确认登录账号。';
    }
  } catch {
    if (version !== targetVersion) return;
    selectedTask.value = undefined;
    selectedInstance.value = undefined;
    targetSelected.value = false;
    targetMessage.value =
      '该流程信息不可用或当前账号无权查看，请确认登录账号。';
  }
}

// 同一路由的目标改变或读取权限撤销时，丢弃旧详情并重新授权。
watch(
  () => [
    props.targetTaskId,
    props.targetInstanceId,
    props.canViewTargetTask,
    props.canViewTargetInstance,
  ],
  () => refresh(),
);

function refresh() {
  clearTimeout(filterTimer);
  ++refreshVersion;
  clearSelection();
  clearPages();
  // 当前分栏撤权后只进入仍获授权的第一个分栏。
  const visibleKeys: TabKey[] = [
    ...(canViewTodo.value ? ['todo' as const] : []),
    ...(canViewDone.value ? ['done' as const] : []),
    ...(canViewStarted.value ? ['started' as const] : []),
    ...(canViewCopied.value ? ['copied' as const] : []),
  ];
  const nextKey = visibleKeys.includes(activeKey.value as TabKey)
    ? activeKey.value
    : (visibleKeys[0] ?? '');
  if (nextKey === activeKey.value) {
    void loadTarget();
  } else {
    activeKey.value = nextKey;
  }
}

// 当前用户权限重新载入或撤销时丢弃旧详情，并重新按最新授权加载列表。
watch([canViewTodo, canViewDone, canViewStarted, canViewCopied], () => {
  resetFilters();
  refresh();
});

// 候选查询或发送权限撤销时立即清空选择，不保留可再次提交的旧命令。
watch(
  () => [props.canSendCopy, props.canLoadCopyRecipients],
  () => {
    if (props.canSendCopy && props.canLoadCopyRecipients) return;
    copyRecipients.value = [];
    copyOptions.value = [];
    ++copyOptionsVersion;
  },
);

// 公共CRUD的通用行记录必须先核验真实DTO必需字段，不强制断言缺失标识的记录。
function openListRecord(key: TabKey, record: unknown) {
  if (key === 'todo' || key === 'done') {
    if (key === activeKey.value && isPersonalWorkflowTask(record))
      void selectTask(record);
  } else if (isPersonalWorkflowInstance(record)) selectInstance(record);
}
function retryListRecord(record: unknown) {
  if (isPersonalWorkflowInstance(record)) void retry(record);
}

async function selectTask(task: WorkflowTaskView) {
  clearSelection();
  const version = targetVersion;
  if (activeKey.value === 'todo') {
    if (
      !canViewTodo.value ||
      (props.loadTargetTask && !props.canViewTargetTask)
    ) {
      targetMessage.value = '当前账号没有查看任务详情的权限。';
      return;
    }
    targetMessage.value = '正在读取最新办理内容…';
    try {
      const detail = props.loadTargetTask
        ? await props.loadTargetTask(task.taskId)
        : await service.value.task(task.taskId);
      if (
        version !== targetVersion ||
        activeKey.value !== 'todo' ||
        !canViewTodo.value
      )
        return;
      if (
        detail.taskId !== task.taskId ||
        (task.processInstanceId &&
          detail.processInstanceId !== task.processInstanceId)
      ) {
        throw new Error('任务与当前申请不一致');
      }
      if (detail.status !== 'Todo') {
        targetMessage.value = '该任务已结束或转交，请刷新待办。';
        return;
      }
      selectedTask.value = detail;
      targetMessage.value = '';
    } catch (error) {
      if (version !== targetVersion) return;
      targetMessage.value =
        '无法读取最新办理内容，请刷新待办。若任务仍在，请联系管理员核对权限。';
      emit('error', error);
      return;
    }
  } else {
    selectedTask.value = task;
  }
  await nextTick();
  if (version === targetVersion)
    taskDetail.value?.scrollIntoView?.({ block: 'start' });
}

async function selectInstance(instance: WorkflowInstanceView) {
  ++targetVersion;
  targetSelected.value = false;
  targetMessage.value = '';
  // 只从当前已授权列表选取实例，避免把旧任务详情与实例详情同时保留。
  selectedTask.value = undefined;
  selectedInstance.value = instance;
  copyRecipients.value = [];
  copyOptions.value = [];

  // 列表可能很长，详情挂载后将其带入视口，避免点击后看起来没有反应。
  await nextTick();
  instanceDetail.value?.scrollIntoView?.({ block: 'start' });
}

async function searchCopyRecipients(keyword = '') {
  const instanceId = selectedInstance.value?.instanceId;
  if (
    !props.canSendCopy ||
    !props.canLoadCopyRecipients ||
    !props.loadCopyRecipients ||
    !instanceId ||
    activeKey.value !== 'started'
  )
    return;
  const version = ++copyOptionsVersion;
  const searchText = keyword.trim();
  // 服务端只接受2至32字符的姓名片段；短词不发请求，也不清除已选人员。
  if (searchText.length < 2 || searchText.length > 32) {
    copyOptions.value = copyOptions.value.filter((item) =>
      copyRecipients.value.includes(item.value),
    );
    loadingCopyOptions.value = false;
    return;
  }
  loadingCopyOptions.value = true;
  try {
    const options = await props.loadCopyRecipients(instanceId, searchText);
    if (
      version === copyOptionsVersion &&
      props.canSendCopy &&
      props.canLoadCopyRecipients &&
      selectedInstance.value?.instanceId === instanceId
    ) {
      const selectedOptions = copyOptions.value.filter((item) =>
        copyRecipients.value.includes(item.value),
      );
      copyOptions.value = [
        ...new Map(
          [...selectedOptions, ...options].map((item) => [item.value, item]),
        ).values(),
      ];
    }
  } catch (error) {
    if (version !== copyOptionsVersion) return;
    copyOptions.value = [];
    emit('error', error);
  } finally {
    if (version === copyOptionsVersion) loadingCopyOptions.value = false;
  }
}

async function sendCopy() {
  const instance = selectedInstance.value;
  if (
    !props.canSendCopy ||
    !props.canLoadCopyRecipients ||
    !instance ||
    activeKey.value !== 'started' ||
    instance.status !== 'Running' ||
    sendingCopy.value
  )
    return;
  // 只提交当前授权目录给出的选项；不可由自由文本制造用户标识。
  const allowedIds = new Set(copyOptions.value.map((item) => item.value));
  const recipientUserIds = [...new Set(copyRecipients.value)];
  if (
    recipientUserIds.length === 0 ||
    recipientUserIds.some((id) => !allowedIds.has(id))
  )
    return;
  sendingCopy.value = true;
  errorMessage.value = '';
  try {
    await service.value.copy({
      instanceId: instance.instanceId,
      recipientUserIds,
    });
    copyRecipients.value = [];
    await refresh();
  } catch (error) {
    errorMessage.value = '抄送失败，请检查这次申请和收件人的权限。';
    emit('error', error);
  } finally {
    sendingCopy.value = false;
  }
}

// 同一保存内容失败后重放同一去重键；切换内容或任务才创建新命令。
let pendingSave: undefined | { fingerprint: string; idempotencyKey: string };
async function saveTask(payload: {
  attachmentIds?: string[];
  formData: Record<string, unknown>;
}) {
  const task = selectedTask.value;
  if (
    !task ||
    submitting.value ||
    !props.canSaveTask ||
    !task.canSave ||
    task.businessBasisChanged
  )
    return;
  if (!task.businessRevision) {
    errorMessage.value = '服务端未提供业务修订，无法安全保存，请刷新任务。';
    return;
  }
  const command = {
    ...payload,
    taskId: task.taskId,
    actionCode: 'save' as const,
    expectedBusinessRevision: task.businessRevision,
  };
  const fingerprint = JSON.stringify(command);
  if (pendingSave?.fingerprint !== fingerprint)
    pendingSave = { fingerprint, idempotencyKey: crypto.randomUUID() };
  const request = { ...command, idempotencyKey: pendingSave.idempotencyKey };
  const version = targetVersion;
  submitting.value = true;
  errorMessage.value = '';
  invalidateVerification();
  try {
    const result = await service.value.saveTask(request);
    pendingSave = undefined;
    if (
      selectedTask.value?.taskId === task.taskId &&
      targetVersion === version
    ) {
      selectedTask.value = result;
      pendingFiles.value = [];
      await loadPendingAttachments(task.taskId);
      if (result.processInstanceId)
        await loadAttachments(result.processInstanceId, 'task');
      emit('saved', result);
    }
  } catch (error) {
    if (selectedTask.value?.taskId !== task.taskId || targetVersion !== version)
      return;
    errorMessage.value = '保存未成功，输入已保留；重试将复用原保存命令。';
    emit('error', error);
  } finally {
    submitting.value = false;
  }
}

async function complete(payload: WorkflowTaskSubmitPayload) {
  if (
    !selectedTask.value ||
    submitting.value ||
    !props.canComplete ||
    selectedTask.value.businessBasisChanged
  )
    return;
  const taskId = selectedTask.value.taskId;
  submitting.value = true;
  errorMessage.value = '';
  verificationMessage.value = '';
  verificationChallenge.value = undefined;
  try {
    // 移除仅供界面展示的action对象，完整传递意见及动作专属参数。
    const { action, ...input } = payload;
    const result = await service.value.complete({
      ...input,
      actionCode: action.code,
      taskId,
    });
    emit('completed', result);

    // 成功命令可能同步取消同一实例的其他任务；旧任务附件读取随后失败不再属于当前选择。
    if (selectedTask.value?.taskId === taskId) {
      ++pendingVersion;
      ++attachmentVersion;
      selectedTask.value = undefined;
      pendingFiles.value = [];
    }
    await refresh();
  } catch (error) {
    errorMessage.value = '任务处理未成功，输入已保留，请根据错误提示重试。';
    emit('error', error);
  } finally {
    submitting.value = false;
  }
}

// 安全退出与显式接管不从任务审批动作推导，服务端分别复核当前运行与业务范围。
async function executeOperation(
  action: WorkflowInstanceOperation,
  command: WorkflowInstanceOperationCommand,
) {
  return service.value[action](command);
}
async function operationCompleted() {
  selectedTask.value = undefined;
  selectedInstance.value = undefined;
  await refresh();
}

async function retry(item: WorkflowInstanceView) {
  // 我发起列表中的重试同时要求宿主权限、可信交付标识及完整业务引用。
  if (
    !props.canRetry ||
    !item.pendingDispatchId ||
    !item.businessType ||
    !item.businessId ||
    retrying.value ||
    submitting.value ||
    loading.value
  )
    return;
  retrying.value = item.pendingDispatchId;
  errorMessage.value = '';
  try {
    await service.value.retry({
      businessType: item.businessType,
      businessId: item.businessId,
      tenantId: item.tenantId,
      orgId: item.orgId,
      dispatchId: item.pendingDispatchId,
    });
    emit('retried', item.instanceId);
    await refresh();
  } catch (error) {
    errorMessage.value = '业务处理重试未成功，请根据错误提示处理后重试。';
    emit('error', error);
  } finally {
    retrying.value = undefined;
  }
}
async function prepareVerification(
  payload: WorkflowActionInput & {
    action: { code: string };
    contextVersion?: number;
    verificationType: string;
  },
) {
  const taskId = selectedTask.value?.taskId;
  if (!taskId || !props.canComplete || selectedTask.value?.businessBasisChanged)
    return;
  const version = ++verificationVersion;
  verificationMessage.value = '';
  verificationChallenge.value = undefined;
  try {
    // 摘要由服务端规范化计算，不将原始表单伪装成客户端“摘要”。
    const { action, ...input } = payload;
    const challenge = await service.value.prepareStepUpAuth({
      ...input,
      actionCode: action.code,
      taskId,
    });
    if (
      version !== verificationVersion ||
      selectedTask.value?.taskId !== taskId
    )
      return;
    if (challenge.verificationType !== payload.verificationType) {
      verificationMessage.value = '验证类型不匹配，请重新获取挑战。';
      return;
    }
    if (challenge.successful && payload.contextVersion !== undefined) {
      verificationChallenge.value = {
        contextVersion: payload.contextVersion,
        interactionData: challenge.interactionData,
        successful: true,
        taskId,
        verificationType: challenge.verificationType,
      };
    }
    verificationMessage.value =
      challenge.message ||
      (challenge.successful
        ? '验证请求已发送，请完成验证。'
        : '验证请求未成功。');
  } catch (error) {
    if (
      version !== verificationVersion ||
      selectedTask.value?.taskId !== taskId
    )
      return;
    errorMessage.value = '获取验证挑战失败，请重试。';
    emit('error', error);
  }
}
function invalidateVerification() {
  ++verificationVersion;
  verificationMessage.value = '';
  verificationChallenge.value = undefined;
}
onMounted(() => {
  if (!activeKey.value) void loadTarget();
});
defineExpose({ refresh });
</script>

<template>
  <section class="levin-workflow-runtime-workbench vben-crud-layout">
    <div class="workflow-workbench-list">
    <AAlert
      v-if="targetMessage"
      class="mb-3"
      type="info"
      :message="targetMessage"
    />
    <AAlert
      v-if="verificationMessage"
      class="mb-3"
      type="info"
      :message="verificationMessage"
    />
    <AAlert
      v-if="canBatch && batchResult"
      :message="batchResult"
      type="info"
      closable
      @close="batchResult = ''"
    />
    <ACard
      v-if="canBatch && queue.length > 0"
      size="small"
      title="批量同意 · 请逐笔核对"
    >
      <ol>
        <li v-for="(item, i) in queue" :key="item.taskId">
          第{{ i + 1 }}笔 · {{ workflowTitle(item) }} · {{ item.taskName }}
          <AButton
            size="small"
            :disabled="submitting"
            @click="queue.splice(i, 1)"
          >
            移除
          </AButton>
        </li>
      </ol>
      <BatchInput
        v-model:value="batchNote"
        :maxlength="2000"
        placeholder="填写共同审批意见"
        :disabled="submitting"
      />
      <BatchConfirm
        title="确认逐笔同意？已成功的操作不会因其他单据失败而撤销。"
        :disabled="!batchNote.trim() || submitting"
        @confirm="approveBatch"
      >
        <AButton :disabled="!batchNote.trim()" :loading="submitting">
          同意这 {{ queue.length }} 笔
        </AButton>
      </BatchConfirm>
      <AButton :disabled="submitting" @click="clearBatch">清空</AButton>
    </ACard>
    <!-- 每个授权分栏使用真正的公共CRUD，办理详情仍由工作台专用面板承载。 -->
    <ATabs v-model:active-key="activeKey" class="workflow-workbench-tabs">
      <template #rightExtra>
        <slot name="header-action"></slot>
      </template>
      <ATabPane v-for="tab in tabs" :key="tab.key" :tab="tab.label">
        <CrudPage
          v-if="activeKey === tab.key"
          embedded
          clear-on-list-error
          :list-query-count="3"
          :row-detail="(record) => openListRecord(tab.key, record)"
          :ref="(instance) => registerList(tab.key, instance)"
          :key="`${tab.key}:${listEpoch}`"
          :config="listConfigs[tab.key]!"
        >
          <template #list-query="{ autoSearch, inline }">
            <AForm
              id="workflow-workbench-search"
              name="workflow-workbench-search"
              data-form-id="workflow-workbench-search"
              data-form-name="工作流工作台查询"
              :label-col="{ style: { width: '5.5rem' } }"
            >
              <div class="workflow-workbench-search-grid">
                <AForm.Item :label="inline ? undefined : '关键词'" class="mb-0 min-w-0">
                  <AInput
                    v-model:value="searchText"
                    aria-label="关键词"
                    @input="autoSearch && scheduleFilters()"
                    allow-clear
                    :maxlength="80"
                    placeholder="搜索业务标题或发起人"
                    @press-enter="applyFilters()"
                  />
                </AForm.Item>
                <AForm.Item :label="inline ? undefined : '流程'" class="mb-0 min-w-0">
                  <ASelect
                    v-bind="selectViewport.select"
                    v-model:value="selectedFlow"
                    aria-label="流程"
                    @change="autoSearch && applyFilters()"
                    allow-clear
                    show-search
                    :filter-option="false"
                    :options="flowOptions"
                    :loading="flowLoading"
                    placeholder="请选择流程"
                    @focus="loadFlowOptions()"
                    @search="loadFlowOptions($event)"
                  />
                </AForm.Item>
                <AForm.Item :label="inline ? undefined : '时间'" class="mb-0 min-w-0">
                  <ASelect
                    v-bind="selectViewport.select"
                    v-model:value="period"
                    aria-label="时间"
                    @change="autoSearch && applyFilters()"
                    :options="[
                      { label: '近 7 天', value: 'week' },
                      { label: '近 30 天', value: 'month' },
                      { label: '近半年', value: 'halfYear' },
                      { label: '近一年', value: 'year' },
                      { label: '全部时间', value: 'all' },
                    ]"
                  />
                </AForm.Item>
                <div class="workflow-workbench-actions">
                  <AButton v-if="!autoSearch" type="primary" @click="applyFilters()">查询</AButton>
                  <AButton :type="inline ? 'text' : 'default'" @click="resetFilters">重置</AButton>
                  <AButton
                    v-if="flowHasMore"
                    :loading="flowLoading"
                    @click="loadFlowOptions(flowKeyword, true)"
                  >
                    加载更多流程
                  </AButton>
                </div>
              </div>
            </AForm>
          </template>
          <template #row-actions="{ record }">
            <AButton
              :aria-label="`查看${workflowTitle(record)}${tab.key === 'started' ? '实例' : tab.key === 'copied' ? '抄送实例' : ''}`"
              size="small"
              type="link"
              @click="openListRecord(tab.key, record)"
            >
              {{ tab.key === 'todo' ? '办理' : '详情' }}
            </AButton>
            <AButton
              v-if="
                tab.key === 'started' &&
                canRetry &&
                record.pendingDispatchId &&
                record.businessType &&
                record.businessId
              "
              size="small"
              type="link"
              :loading="retrying === record.pendingDispatchId"
              :disabled="!!retrying || submitting || loading"
              @click="retryListRecord(record)"
            >
              重试业务处理
            </AButton>
          </template>
          <template #emptyText>
            <AEmpty
              :description="
                listLoadError && activeKey === tab.key
                  ? '流程列表加载失败，请重试。'
                  : listHasMore
                    ? '本页没有符合条件的记录，可继续查看下一页。'
                    : `暂无${tab.label}记录`
              "
            >
              <AButton
                v-if="listLoadError && activeKey === tab.key"
                size="small"
                @click="listRefs[tab.key]?.reload()"
              >
                重试
              </AButton>
            </AEmpty>
          </template>
        </CrudPage>
      </ATabPane>
    </ATabs>
    </div>
    <div
      v-if="
        selectedTask &&
        (targetSelected || activeKey === 'todo' || activeKey === 'done')
      "
      ref="taskDetail"
      class="workflow-detail-container"
    >
      <div class="workflow-detail-heading">
        <h2>{{ activeKey === 'todo' ? '办理详情' : '流程详情' }}</h2>
        <AButton @click="clearSelection">关闭</AButton>
      </div>
      <ARow class="mt-4" :gutter="layoutPx(16)">
        <!-- 办理面板先占完整宽度，避免并行流程图被固定侧栏裁掉。 -->
        <ACol :span="24">
          <AAlert
            v-if="errorMessage"
            class="mb-3"
            type="error"
            :message="errorMessage"
          />
          <WorkflowStateEvents
            :instance-id="selectedTask.processInstanceId"
            :visit-id="selectedTask.stateVisitId"
            :events="selectedTask.allowedStateEvents"
            :execute="(command) => service.triggerStateEvent(command)"
            @completed="operationCompleted"
            @error="emit('error', $event)"
          />
          <AButton
            v-if="canBatch && mayBatch(selectedTask)"
            :disabled="
              submitting ||
              queue.length >= 20 ||
              queue.some((t) => t.taskId === selectedTask?.taskId)
            "
            @click="enqueue(selectedTask)"
          >
            已核对，加入批量同意
          </AButton>
          <WorkflowTaskPanel
            :phrases="phrases"
            @remember="remember"
            :task="selectedTask"
            :can-complete="canComplete"
            :can-save-task="canSaveTask"
            :submitting="submitting"
            :detail-components="detailComponents"
            :attachments="[...attachedFiles, ...pendingFiles]"
            :can-upload-attachment="canUploadAttachment"
            :can-download-attachment="canDownloadAttachment"
            :can-delete-pending-attachment="canDeletePendingAttachment"
            :uploading-attachment="uploadingFile"
            :downloading-attachment-id="downloadingFile"
            :deleting-attachment-id="deletingFile"
            :verification-challenge="verificationChallenge"
            @prepare-verification="prepareVerification"
            @verification-invalidated="invalidateVerification"
            @submit="complete"
            @save="saveTask"
            @upload-attachment="uploadAttachment"
            @download-attachment="downloadAttachment"
            @delete-pending-attachment="deletePendingAttachment"
          />
        </ACol>
        <ACol
          v-if="
            selectedTask.processInstanceId &&
            selectedTask.businessType &&
            selectedTask.businessId
          "
          :span="24"
          class="mt-4"
        >
          <WorkflowInstanceOperations
            :instance-id="selectedTask.processInstanceId"
            :business-reference="{
              businessType: selectedTask.businessType,
              businessId: selectedTask.businessId,
              tenantId: selectedTask.tenantId,
              orgId: selectedTask.orgId,
            }"
            :dispatch-id="selectedTask.pendingDispatchId"
            :allowed-actions="selectedTask.allowedOperations"
            :permissions="{
              withdraw: canWithdraw,
              terminate: canTerminate,
              recover: canRecover,
            }"
            :execute="executeOperation"
            @completed="operationCompleted"
            @error="emit('error', $event)"
          />
        </ACol>
        <ACol :span="24" class="mt-4">
          <ACard size="small" title="流程图">
            <WorkflowProcessDiagram :task="selectedTask" />
          </ACard>
        </ACol>
      </ARow>
    </div>
    <div
      v-if="
        selectedInstance &&
        (targetSelected || activeKey === 'started' || activeKey === 'copied')
      "
      ref="instanceDetail"
      class="levin-workflow-instance-detail mt-4"
    >
      <div class="workflow-detail-heading">
        <h2>流程详情</h2>
        <AButton @click="clearSelection">关闭</AButton>
      </div>
      <AAlert
        v-if="errorMessage"
        class="mb-3"
        type="error"
        :message="errorMessage"
      />
      <ARow :gutter="layoutPx(16)" class="workflow-instance-layout">
        <ACol :span="24">
          <ACard size="small" title="流程图">
            <WorkflowProcessDiagram :task="selectedInstance" />
          </ACard>
        </ACol>
        <ACol :span="24" class="mt-4">
          <ACard
            size="small"
            :title="activeKey === 'copied' ? '抄送详情' : '办理详情'"
          >
            <!-- 实例只读详情只呈现服务端授权的固定事实，不补造任务动作。 -->
            <h3>
              {{ workflowTitle(selectedInstance) }}
            </h3>
            <AAlert
              v-if="selectedInstance.operationBlockedReason"
              class="my-3"
              type="warning"
              :message="selectedInstance.operationBlockedReason"
              show-icon
            />
            <WorkflowStateEvents
              :instance-id="selectedInstance.instanceId"
              :visit-id="selectedInstance.stateVisitId"
              :events="selectedInstance.allowedStateEvents"
              :execute="(command) => service.triggerStateEvent(command)"
              @completed="operationCompleted"
              @error="emit('error', $event)"
            />
            <WorkflowInstanceOperations
              v-if="
                selectedInstance.businessType && selectedInstance.businessId
              "
              :instance-id="selectedInstance.instanceId"
              :business-reference="{
                businessType: selectedInstance.businessType,
                businessId: selectedInstance.businessId,
                tenantId: selectedInstance.tenantId,
                orgId: selectedInstance.orgId,
              }"
              :dispatch-id="selectedInstance.pendingDispatchId"
              :allowed-actions="selectedInstance.allowedOperations"
              :permissions="{
                withdraw: canWithdraw,
                terminate: canTerminate,
                recover: canRecover,
              }"
              :execute="executeOperation"
              @completed="operationCompleted"
              @error="emit('error', $event)"
            />
            <details>
              <summary>办理编号</summary>
              {{ selectedInstance.instanceId }}
            </details>
            <p>
              执行：{{
                workflowStatusLabel(
                  selectedInstance.executionStatus || selectedInstance.status,
                )
              }}
            </p>
            <p v-if="selectedInstance.outcome">
              结果：{{ workflowStatusLabel(selectedInstance.outcome) }}
            </p>
            <p v-if="selectedInstance.effectStatus">
              业务处理：{{ workflowStatusLabel(selectedInstance.effectStatus) }}
            </p>
            <!-- 仅发起人可在运行实例上明确发送抄送，候选由当前实例的服务端授权接口返回。 -->
            <div
              v-if="
                !targetSelected &&
                activeKey === 'started' &&
                canSendCopy &&
                canLoadCopyRecipients &&
                loadCopyRecipients &&
                selectedInstance.status === 'Running'
              "
              class="mb-4"
            >
              <h4>发送抄送</h4>
              <ASpace wrap>
                <ASelect
                  v-bind="selectViewport.select"
                  v-model:value="copyRecipients"
                  mode="multiple"
                  show-search
                  :filter-option="false"
                  :options="copyOptions"
                  :loading="loadingCopyOptions"
                  style="min-width: 15rem"
                  placeholder="输入至少2字搜索接收人"
                  @search="searchCopyRecipients"
                />
                <AButton
                  :loading="sendingCopy"
                  :disabled="copyRecipients.length === 0"
                  @click="sendCopy"
                >
                  发送抄送
                </AButton>
              </ASpace>
            </div>
            <!-- 实例附件只来自当前授权的最小元数据，下载再次调用独立鉴权入口。 -->
            <template
              v-if="
                (targetSelected || activeKey === 'started') &&
                canViewAttachments &&
                instanceFiles.length > 0
              "
            >
              <h4>流程附件</h4>
              <AList :data-source="instanceFiles" size="small">
                <template #renderItem="{ item }">
                  <AListItem>
                    <ASpace wrap>
                      <span>{{ attachmentLabel(item) }}</span>
                      <AButton
                        v-if="canDownloadAttachment"
                        size="small"
                        :loading="downloadingFile === item.id"
                        @click="downloadAttachment(item)"
                      >
                        下载附件
                      </AButton>
                    </ASpace>
                  </AListItem>
                </template>
              </AList>
            </template>
            <h4>流程轨迹</h4>
            <AAlert
              v-if="selectedInstance.timelineTruncated"
              type="info"
              message="仅展示最近1000条记录，原始历史仍保留。"
            />
            <ATimeline v-if="selectedInstance.timeline?.length">
              <ATimelineItem
                v-for="(item, index) in selectedInstance.timeline"
                :key="item.id || index"
              >
                <div>{{ item.time }}</div>
                <strong>{{ item.name }}</strong>
                <div v-if="item.actor || item.comment">
                  {{ item.actor }} {{ item.comment }}
                </div>
              </ATimelineItem>
            </ATimeline>
            <AEmpty v-else description="暂无可展示的流程轨迹" />
          </ACard>
        </ACol>
      </ARow>
    </div>
  </section>
</template>

<style scoped>
/* 表头、表体和操作列的宽度统一交给公共表格计算。 */
.workflow-workbench-search-grid :deep(.ant-select-selection-placeholder) {
  color: hsl(var(--foreground));
  opacity: 1;
}
.workflow-workbench-search-grid {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.625rem;
}
.workflow-workbench-search-grid > .ant-form-item {
  flex: 1 1 7rem;
}
.workflow-workbench-search-grid > .ant-form-item:first-child {
  flex-basis: 11rem;
}

.workflow-workbench-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}

/* 只约束列表，详情仍在其下方按实际内容展开。 */
.workflow-workbench-list {
  display: flex;
  flex-direction: column;
  height: var(--vben-content-height, 100%);
}
.workflow-workbench-list > :not(.workflow-workbench-tabs) {
  flex-shrink: 0;
}
.workflow-workbench-tabs :deep(.ant-tabs-content) {
  height: 100%;
}
.workflow-workbench-tabs :deep(.ant-tabs-tabpane-active) {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.workflow-workbench-tabs {
  flex: 1;
  min-height: 0;
}
.workflow-workbench-tabs :deep(.ant-tabs-content-holder) {
  min-height: 0;
}
.workflow-workbench-list > .ant-card {
  max-height: 35%;
  overflow: auto;
}

.workflow-detail-container,
.levin-workflow-instance-detail {
  margin-top: 1.5rem;
}

.workflow-detail-heading {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.workflow-detail-heading h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  color: hsl(var(--foreground));
}

.workflow-instance-layout > :deep(.ant-col:first-child) {
  order: 2;
  margin-top: 1rem;
}

.workflow-instance-layout > :deep(.ant-col:nth-child(2)) {
  order: 1;
  margin-top: 0;
}

/* 长业务标题不能撑开表格正文；窄屏仍保留表格自身的横向滚动。 */
</style>
