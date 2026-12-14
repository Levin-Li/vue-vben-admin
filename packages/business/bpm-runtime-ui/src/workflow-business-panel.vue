<script lang="ts" setup>
import type {
  WorkflowBusinessReference,
  WorkflowEligibility,
  WorkflowInstanceView,
  WorkflowRoundState,
} from './types';

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';

// 公共包显式导入自身使用的组件，不依赖宿主全局注册或源码自动扫描。
import {
  Alert as AAlert,
  Button as AButton,
  Card as ACard,
  Divider as ADivider,
  Empty as AEmpty,
  List as AList,
  ListItem as AListItem,
  ListItemMeta as AListItemMeta,
  Space as ASpace,
  Spin as ASpin,
  Tag as ATag,
} from 'ant-design-vue';

import { rejectionComments, workflowTitle } from './workflow-display';
import WorkflowInstanceOperations from './workflow-instance-operations.vue';
import WorkflowProcessDiagram from './workflow-process-diagram.vue';
import { WorkflowRuntimeService } from './workflow-runtime-service';
import { workflowStatusLabel } from './workflow-task-form';

// 宿主传入当前业务引用；身份、轮次与匹配结果始终由后端决定。
const props = withDefaults(
  defineProps<{
    businessReference: WorkflowBusinessReference;
    canNewRound?: boolean;
    canReadInstance?: boolean;
    canResubmit?: boolean;
    canRetry?: boolean;
    /** 宿主按实际启动方法权限传入；资格快照不代替动作授权。 */
    canStart?: boolean;
    canWithdraw?: boolean;
    /** 宿主明确声明的能力契约；缺省时不开放轮次命令。 */
    contractVersion?: string;
    /** 独立发起页只展示当前目录用途，业务对象入口缺省展示全部。 */
    purposeKey?: string;
    /** 宿主会话和授权初始化完成后读取；退出时同步撤销并清除旧数据。 */
    ready?: boolean;
    service?: WorkflowRuntimeService;
    /** 可分别嵌入全局发起入口与按契约展示的历史；缺省时保留完整面板。 */
    showEligibility?: boolean;
    showHistory?: boolean;
  }>(),
  {
    canStart: true,
    ready: true,
    purposeKey: undefined,
    contractVersion: undefined,
    service: undefined,
    showEligibility: true,
    showHistory: true,
  },
);
const emit = defineEmits<{
  error: [error: unknown];
  retried: [instanceId: string];
  roundChanged: [roundId: string];
  started: [instance: WorkflowInstanceView];
  withdrawn: [instanceId: string];
}>();
const defaultService = new WorkflowRuntimeService();
const service = computed(() => props.service ?? defaultService);
const eligibility = ref<WorkflowEligibility[]>([]);
const history = ref<WorkflowInstanceView[]>([]);
// 目录用途筛选不改变服务端资格判定，自动用途仍不得执行手动命令。
const visibleEligibility = computed(() =>
  eligibility.value.filter(
    (item) => !props.purposeKey || item.purposeKey === props.purposeKey,
  ),
);
// 版本页仅展示属于该冻结契约的历史，避免跨版本误导或重复显示。
const visibleHistory = computed(() =>
  props.contractVersion
    ? history.value.filter(
        (item) => item.businessContractVersion === props.contractVersion,
      )
    : history.value,
);
const loading = ref(false);
const starting = ref<string>();
const loadError = ref(false);
const startError = ref(false);
const retrying = ref<string>();
const retryError = ref(false);
const roundState = ref<WorkflowRoundState>();
const confirming = ref<'newRound' | 'resubmit'>();
const selectedAttempt = ref<WorkflowInstanceView>();
const roundBusy = ref(false);
const roundPreparing = ref(false);
const roundError = ref(false);
const roundBlockReason = ref('');
type RoundCommand =
  | {
      action: 'newRound';
      data: Parameters<WorkflowRuntimeService['newRound']>[0];
    }
  | {
      action: 'resubmit';
      data: Parameters<WorkflowRuntimeService['resubmit']>[0];
    };
const preparedCommand = ref<RoundCommand>();
// 失败或取消后保留完整命令，重开确认不能把技术重放变为新业务尝试。
const roundCommands = reactive(new Map<string, RoundCommand>());
const roundInteraction = computed(
  () => roundBusy.value || roundPreparing.value || !!confirming.value,
);
const requestKeys = new Map<string, string>();
let requestVersion = 0;
let referenceVersion = 0;
let roundVersion = 0;

// 仅在用户点击时读取本人获准查看的实例；切换记录、权限或刷新立即清空。
const progress = ref<WorkflowInstanceView>();
let progressGeneration = 0;
function clearProgress() {
  ++progressGeneration;
  progress.value = undefined;
}
async function viewProgress(id: string) {
  if (!id || !props.ready || !props.canReadInstance) return;
  clearProgress();
  const token = progressGeneration;
  try {
    const detail = await service.value.instance(id);
    if (token !== progressGeneration) return;
    if (
      detail.instanceId !== id ||
      detail.businessId !== props.businessReference.businessId ||
      detail.businessType !== props.businessReference.businessType ||
      (detail.tenantId &&
        detail.tenantId !== props.businessReference.tenantId) ||
      (detail.orgId && detail.orgId !== props.businessReference.orgId)
    )
      throw new Error('单据与流程不一致，请刷新。');
    progress.value = detail;
  } catch (error) {
    if (token === progressGeneration) emit('error', error);
  }
}
async function withdrawn(id: string) {
  clearProgress();
  emit('withdrawn', id);
  await refresh();
}
onBeforeUnmount(clearProgress);
const opinions = ref(new Map<string, string[]>());
async function loadOpinions(id: string) {
  if (!props.canReadInstance || !props.ready || !id || opinions.value.has(id))
    return;
  const version = requestVersion;
  opinions.value.set(id, ['正在读取意见…']);
  try {
    const result = await service.value.instance(id);
    if (version !== requestVersion) return;
    const comments = rejectionComments(result, id);
    opinions.value.set(
      id,
      comments.length > 0
        ? comments
        : [
            result.timelineTruncated
              ? '当前轨迹未包含拒绝意见'
              : '未填写拒绝意见',
          ],
    );
  } catch {
    if (version === requestVersion)
      opinions.value.set(id, ['无法读取意见，请确认你有权查看这次申请后刷新']);
  }
}

async function refresh() {
  if (!props.ready || roundInteraction.value) return;
  // 防止切换业务对象后的迟到响应覆盖当前对象，也不把失败当成空列表。
  clearProgress();
  opinions.value.clear();
  const version = ++requestVersion;
  loading.value = true;
  loadError.value = false;
  const reference = {
    ...props.businessReference,
    ...(props.purposeKey ? { purposeKey: props.purposeKey } : {}),
  };
  try {
    const results = await Promise.all([
      props.showEligibility === false
        ? Promise.resolve([])
        : service.value.eligibility(reference),
      props.showHistory === false
        ? Promise.resolve([])
        : service.value.history(reference),
      props.showHistory !== false &&
      props.contractVersion &&
      (props.canNewRound || props.canResubmit)
        ? service.value.roundState({
            ...reference,
            contractVersion: props.contractVersion,
          })
        : Promise.resolve(undefined),
    ]);
    if (version !== requestVersion) return;
    [eligibility.value, history.value, roundState.value] = results;
  } catch (error) {
    if (version !== requestVersion) return;
    // 刷新可能因权限或对象范围变化失败，旧历史不能继续留在当前授权页面。
    loadError.value = true;
    eligibility.value = [];
    history.value = [];
    roundState.value = undefined;
    emit('error', error);
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}

async function start(item: WorkflowEligibility) {
  if (
    !props.ready ||
    props.showEligibility === false ||
    !props.canStart ||
    (props.purposeKey && item.purposeKey !== props.purposeKey) ||
    !item.eligible ||
    item.startMode === 'event' ||
    roundInteraction.value ||
    starting.value ||
    retrying.value ||
    loading.value ||
    loadError.value
  )
    return;
  starting.value = item.purposeKey;
  startError.value = false;
  const reference = { ...props.businessReference };
  const version = referenceVersion;
  const key = JSON.stringify([
    reference.tenantId,
    reference.orgId,
    reference.businessType,
    reference.businessId,
    reference.contractVersion,
    item.purposeKey,
  ]);
  // 网络失败保留同一幂等键，只有明确成功后下一次命令才使用新键。
  const idempotencyKey = requestKeys.get(key) ?? crypto.randomUUID();
  requestKeys.set(key, idempotencyKey);
  try {
    const instance = await service.value.start({
      ...reference,
      purposeKey: item.purposeKey,
      idempotencyKey,
    });
    if (version !== referenceVersion) return;
    requestKeys.delete(key);
    emit('started', instance);
    await refresh();
  } catch (error) {
    if (version !== referenceVersion) return;
    startError.value = true;
    emit('error', error);
  } finally {
    if (version === referenceVersion) starting.value = undefined;
  }
}

function resubmittableAttempt(
  item: WorkflowInstanceView,
  state = roundState.value,
) {
  if (
    !props.ready ||
    props.showHistory === false ||
    !props.contractVersion ||
    item.businessContractVersion !== props.contractVersion
  )
    return false;
  // 未确认响应的原请求可以技术重放；服务端会先重验访问权限再返回原结果。
  if (props.canResubmit && roundCommands.has(roundCommandKey('resubmit', item)))
    return true;
  return (
    props.canResubmit &&
    !!item.runId &&
    !!item.purposeKey &&
    item.roundId === state?.currentRoundId &&
    item.effectStatus === 'Applied' &&
    item.executionStatus === 'Completed' &&
    state?.resubmittableRunIds?.includes(item.runId) &&
    !!item.outcome &&
    ['Rejected', 'Terminated', 'Withdrawn'].includes(item.outcome)
  );
}

function roundCommandKey(
  action: 'newRound' | 'resubmit',
  item?: WorkflowInstanceView,
) {
  return JSON.stringify([
    props.businessReference.tenantId,
    props.businessReference.orgId,
    props.businessReference.businessType,
    props.businessReference.businessId,
    props.businessReference.contractVersion,
    props.contractVersion,
    action,
    item?.runId,
  ]);
}

function cancelRoundAction() {
  if (roundBusy.value) return;
  // 取消也废弃尚未完成的准备查询，迟到结果不能重新打开确认区。
  roundVersion++;
  roundPreparing.value = false;
  confirming.value = undefined;
  selectedAttempt.value = undefined;
  preparedCommand.value = undefined;
  roundBlockReason.value = '';
  roundError.value = false;
}

async function prepareRoundAction(
  action: 'newRound' | 'resubmit',
  item?: WorkflowInstanceView,
) {
  // 契约来自宿主；独立权限、服务端来源许可和当前请求世代共同约束入口。
  const contractVersion = props.contractVersion;
  if (
    !props.ready ||
    props.showHistory === false ||
    !contractVersion ||
    roundInteraction.value ||
    loading.value ||
    loadError.value ||
    starting.value ||
    retrying.value
  )
    return;
  if (
    action === 'newRound'
      ? !props.canNewRound
      : !item || !resubmittableAttempt(item)
  )
    return;
  roundError.value = false;
  roundBlockReason.value = '';
  confirming.value = action;
  selectedAttempt.value = item;
  const commandKey = roundCommandKey(action, item);
  const previous = roundCommands.get(commandKey);
  if (previous) {
    preparedCommand.value = previous;
    return;
  }
  roundPreparing.value = true;
  const version = ++roundVersion;
  const reference = { ...props.businessReference };
  try {
    const state = await service.value.roundState({
      ...reference,
      contractVersion,
    });
    if (version !== roundVersion) return;
    roundState.value = state;
    if (
      state.contractVersion !== contractVersion ||
      !state.currentRoundId ||
      (action === 'newRound' && state.active) ||
      (action === 'resubmit' && (!item || !resubmittableAttempt(item, state)))
    ) {
      roundBlockReason.value =
        state.reasons?.join('；') ||
        '当前轮次或办理记录已变化，请取消后刷新流程信息。';
      return;
    }
    const data = {
      ...reference,
      contractVersion,
      expectedRevision: state.revision,
      expectedRoundId: state.currentRoundId,
      idempotencyKey: crypto.randomUUID(),
    };
    const command: RoundCommand =
      action === 'newRound'
        ? { action, data }
        : {
            action,
            data: {
              ...data,
              purposeKey: item!.purposeKey!,
              sourceRunId: item!.runId!,
            },
          };
    preparedCommand.value = command;
  } catch (error) {
    if (version !== roundVersion) return;
    roundError.value = true;
    emit('error', error);
  } finally {
    if (version === roundVersion) roundPreparing.value = false;
  }
}

async function confirmRoundAction() {
  // 二次确认与实际命令使用同一份刚读取的真实轮次/修订；服务端仍会在写入时重新加锁校验。
  const action = confirming.value;
  const command = preparedCommand.value;
  const attempt = selectedAttempt.value;
  if (
    !props.ready ||
    !action ||
    !command ||
    roundBusy.value ||
    roundPreparing.value ||
    roundBlockReason.value ||
    (action === 'newRound' ? !props.canNewRound : !props.canResubmit)
  )
    return;
  roundBusy.value = true;
  roundError.value = false;
  const version = roundVersion;
  const commandKey = roundCommandKey(action, attempt);
  roundCommands.set(commandKey, command);
  try {
    if (command.action === 'newRound') {
      const roundId = await service.value.newRound(command.data);
      if (version !== roundVersion) return;
      emit('roundChanged', roundId);
    } else {
      const instance = await service.value.resubmit(command.data);
      if (version !== roundVersion) return;
      emit('started', instance);
    }
    if (version !== roundVersion) return;
    roundCommands.delete(commandKey);
    roundBusy.value = false;
    confirming.value = undefined;
    selectedAttempt.value = undefined;
    preparedCommand.value = undefined;
    await refresh();
  } catch (error) {
    if (version !== roundVersion) return;
    roundError.value = true;
    emit('error', error);
  } finally {
    if (version === roundVersion) roundBusy.value = false;
  }
}

async function retry(item: WorkflowInstanceView) {
  // 权限和服务端返回的可重试交付标识缺一不可，点击时再次检查。
  if (
    !props.ready ||
    props.showHistory === false ||
    !props.canRetry ||
    roundInteraction.value ||
    !item.pendingDispatchId ||
    retrying.value ||
    starting.value ||
    loading.value ||
    loadError.value
  )
    return;
  retrying.value = item.pendingDispatchId;
  retryError.value = false;
  const reference = { ...props.businessReference };
  const version = referenceVersion;
  try {
    await service.value.retry({
      ...reference,
      dispatchId: item.pendingDispatchId,
    });
    if (version !== referenceVersion) return;
    emit('retried', item.instanceId);
    await refresh();
  } catch (error) {
    if (version !== referenceVersion) return;
    retryError.value = true;
    emit('error', error);
  } finally {
    if (version === referenceVersion) retrying.value = undefined;
  }
}

// 引用改变立即清空旧对象可见数据，加载当前对象的资格与历史。
watch(
  () => [
    props.businessReference.tenantId,
    props.businessReference.orgId,
    props.businessReference.businessType,
    props.businessReference.businessId,
    props.businessReference.contractVersion,
    props.contractVersion,
    props.service,
    props.showEligibility,
    props.showHistory,
    props.canReadInstance,
    props.canWithdraw,
    props.ready,
    props.purposeKey,
  ],
  () => {
    // 作用域切换创建新的请求世代；旧成功、失败及finally均不能影响当前对象。
    clearProgress();
    opinions.value.clear();
    referenceVersion++;
    requestVersion++;
    roundVersion++;
    roundPreparing.value = false;
    roundBusy.value = false;
    roundState.value = undefined;
    preparedCommand.value = undefined;
    roundBlockReason.value = '';
    eligibility.value = [];
    history.value = [];
    startError.value = false;
    retryError.value = false;
    roundError.value = false;
    confirming.value = undefined;
    selectedAttempt.value = undefined;
    starting.value = undefined;
    retrying.value = undefined;
    loading.value = false;
    loadError.value = false;
    if (!props.ready) {
      requestKeys.clear();
      roundCommands.clear();
      return;
    }
    void refresh();
  },
  { immediate: true, flush: 'sync' },
);

// 撤销启动权仍保留只读结果，但旧启动响应不能向宿主发出成功事件。
watch(
  () => props.canStart,
  (allowed) => {
    if (allowed) return;
    clearProgress();
    opinions.value.clear();
    referenceVersion++;
    starting.value = undefined;
    retrying.value = undefined;
    startError.value = false;
    retryError.value = false;
    requestKeys.clear();
  },
  { flush: 'sync' },
);

// 权限变更立即撤销未提交确认；已发送命令的服务端鉴权仍是最终安全边界。
watch(
  () => [props.canNewRound, props.canResubmit, props.canStart],
  () => {
    if (
      confirming.value === 'newRound'
        ? !props.canNewRound
        : confirming.value === 'resubmit' && !props.canResubmit
    )
      cancelRoundAction();
    // 异步权限变化需重新取得当前许可；旧响应不能恢复已撤销的轮次入口。
    roundState.value = undefined;
    if (!roundBusy.value && props.showHistory !== false) void refresh();
  },
);

// 宿主切换页面后不再发出旧命令事件或追加查询。
onBeforeUnmount(() => {
  referenceVersion++;
  requestVersion++;
  roundVersion++;
});
defineExpose({ refresh });
</script>

<template>
  <ACard
    :title="
      showHistory === false
        ? purposeKey
          ? '申请条件'
          : '可以办理的事项'
        : '业务流程'
    "
    size="small"
    class="levin-workflow-business-panel"
  >
    <template #extra>
      <AButton
        :loading="loading"
        :disabled="!ready || !!starting || !!retrying || roundInteraction"
        @click="refresh"
      >
        刷新
      </AButton>
    </template>
    <!-- 资格及阻断原因均来自服务端，不用客户端业务字段推断可发起状态。 -->
    <AAlert
      v-if="loadError"
      class="mb-3"
      type="error"
      message="流程信息加载失败，请重试。"
    />
    <AAlert
      v-if="showEligibility !== false && startError"
      class="mb-3"
      type="error"
      message="发起未成功，请根据错误提示修正后重试；重试将复用本次请求标识。"
    />
    <AAlert
      v-if="showHistory !== false && roundError"
      class="mb-3"
      type="error"
      message="轮次操作未成功。可再次确认以重试原请求；重试保留原轮次、修订和请求标识。"
    />
    <ASpin :spinning="loading">
      <AAlert
        v-if="showHistory !== false && retryError"
        class="mb-3"
        type="error"
        message="业务处理重试未成功，请根据错误提示处理后重试。"
      />
      <AList v-if="showEligibility !== false" :data-source="visibleEligibility">
        <template #renderItem="{ item }">
          <AListItem>
            <AListItemMeta
              :title="item.purposeName || item.purposeKey"
              :description="
                item.reasons?.join('；') ||
                (item.eligible ? '当前满足发起条件' : '当前不满足发起条件')
              "
            />
            <AButton
              v-if="ready && canStart && item.startMode !== 'event'"
              type="primary"
              :loading="starting === item.purposeKey"
              :disabled="
                !item.eligible ||
                item.startMode === 'event' ||
                !!starting ||
                !!retrying ||
                loading ||
                loadError ||
                roundInteraction
              "
              @click="start(item)"
            >
              发起流程
            </AButton>
            <ATag v-else-if="item.startMode === 'event'">系统自动发起</ATag>
          </AListItem>
        </template>
      </AList>
      <AEmpty
        v-if="
          showEligibility !== false &&
          visibleEligibility.length === 0 &&
          !loading &&
          !loadError
        "
        description="暂无可办事项，请联系流程负责人确认是否已发布。"
      />

      <!-- 三个状态维度分开显示，业务处理失败不能显示为已成功。 -->
      <ADivider v-if="showHistory !== false" orientation="left">
        办理历史
      </ADivider>
      <AAlert
        v-if="showHistory !== false && confirming"
        class="mb-3"
        type="warning"
        :message="
          confirming === 'newRound'
            ? '确认开始新一轮办理？旧轮次历史保留，原前置结果不再适用于新轮次。'
            : '确认按当前发布定义重新提交该失败尝试？将重新校验业务条件和前置依赖。'
        "
      >
        <template #action>
          <ASpace>
            <AButton :disabled="roundBusy" @click="cancelRoundAction">
              取消
            </AButton>
            <AButton
              type="primary"
              :loading="roundBusy"
              :disabled="
                roundPreparing || !preparedCommand || !!roundBlockReason
              "
              @click="confirmRoundAction"
            >
              确认
            </AButton>
          </ASpace>
        </template>
      </AAlert>
      <AAlert
        v-if="showHistory !== false && roundPreparing"
        class="mb-3"
        type="info"
        message="正在检查单据是否有变化、能否继续办理…"
      />
      <AAlert
        v-if="showHistory !== false && roundBlockReason"
        class="mb-3"
        type="warning"
        :message="roundBlockReason"
      />
      <AAlert
        v-if="
          showHistory !== false && roundState?.reasons?.length && !confirming
        "
        class="mb-3"
        type="info"
        :message="roundState.reasons.join('；')"
      />
      <AButton
        v-if="ready && showHistory !== false && contractVersion && canNewRound"
        class="mb-3"
        :disabled="
          loading || loadError || !!starting || !!retrying || roundInteraction
        "
        @click="prepareRoundAction('newRound')"
      >
        开始新一轮办理
      </AButton>
      <AList v-if="showHistory !== false" :data-source="visibleHistory">
        <template #renderItem="{ item }">
          <AListItem>
            <AListItemMeta :title="workflowTitle(item)">
              <template #description>
                <div>第 {{ item.attemptNo || 1 }} 次提交</div>
                <AButton
                  v-if="canReadInstance && item.instanceId"
                  size="small"
                  type="link"
                  @click="
                    progress?.instanceId === item.instanceId
                      ? clearProgress()
                      : viewProgress(item.instanceId)
                  "
                >
                  {{
                    progress?.instanceId === item.instanceId
                      ? '收起进度'
                      : '查看进度与记录'
                  }}
                </AButton>
                <section
                  v-if="progress && progress.instanceId === item.instanceId"
                  aria-label="原单审批进度"
                >
                  <WorkflowProcessDiagram :task="progress" />
                  <p v-for="(entry, i) in progress.timeline" :key="i">
                    {{ entry.time }} {{ entry.name }} {{ entry.comment }}
                  </p>
                  <p v-if="progress.timelineTruncated">
                    仅显示最近的办理记录。
                  </p>
                  <p
                    v-if="
                      canWithdraw &&
                      progress.allowedOperations?.includes('withdraw')
                    "
                  >
                    撤回将结束审批，已写入的业务状态不会自动还原。
                  </p>
                  <WorkflowInstanceOperations
                    v-if="
                      canWithdraw &&
                      progress.allowedOperations?.includes('withdraw')
                    "
                    :business-reference="businessReference"
                    :instance-id="item.instanceId"
                    :permissions="{ withdraw: true }"
                    :allowed-actions="progress.allowedOperations"
                    :execute="(_, cmd) => service.withdraw(cmd)"
                    @completed="withdrawn(item.instanceId)"
                    @error="emit('error', $event)"
                  />
                </section>
                <div v-if="item.executionStatus === 'Running'">
                  审批进行中，业务状态按流程配置更新
                </div>
                <template
                  v-if="
                    item.outcome === 'Rejected' &&
                    canReadInstance &&
                    item.instanceId
                  "
                >
                  <AButton
                    v-if="!opinions.has(item.instanceId)"
                    @click="loadOpinions(item.instanceId)"
                  >
                    查看拒绝意见
                  </AButton>
                  <p
                    v-for="(opinion, index) in opinions.get(item.instanceId)"
                    :key="index"
                  >
                    拒绝意见 · {{ opinion }}
                  </p>
                </template>
                <details>
                  <summary>流程编号</summary>
                  办理编号 {{ item.instanceId }}
                  <span v-if="item.roundId">· 轮次 {{ item.roundId }}</span>
                </details>
                <div v-if="item.lastError" class="text-destructive">
                  {{ item.lastError }}
                </div>
              </template>
            </AListItemMeta>
            <ASpace wrap>
              <ATag>
                执行：{{
                  workflowStatusLabel(item.executionStatus || item.status)
                }}
              </ATag>
              <AButton
                v-if="canRetry && item.pendingDispatchId"
                :loading="retrying === item.pendingDispatchId"
                :disabled="
                  !!retrying ||
                  !!starting ||
                  loading ||
                  loadError ||
                  roundInteraction
                "
                @click="retry(item)"
              >
                重试业务处理
              </AButton>
              <AButton
                v-if="resubmittableAttempt(item)"
                :disabled="
                  loading ||
                  loadError ||
                  !!starting ||
                  !!retrying ||
                  roundInteraction
                "
                @click="prepareRoundAction('resubmit', item)"
              >
                {{
                  roundCommands.has(roundCommandKey('resubmit', item))
                    ? '重试原提交'
                    : '重新提交'
                }}
              </AButton>
              <ATag v-if="item.outcome">
                结果：{{ workflowStatusLabel(item.outcome) }}
              </ATag>
              <ATag
                v-if="item.effectStatus"
                :color="item.effectStatus === 'Failed' ? 'error' : undefined"
              >
                业务处理：{{ workflowStatusLabel(item.effectStatus) }}
              </ATag>
            </ASpace>
          </AListItem>
        </template>
      </AList>
      <AEmpty
        v-if="
          showHistory !== false &&
          visibleHistory.length === 0 &&
          !loading &&
          !loadError
        "
        description="暂无办理历史"
      />
    </ASpin>
  </ACard>
</template>
