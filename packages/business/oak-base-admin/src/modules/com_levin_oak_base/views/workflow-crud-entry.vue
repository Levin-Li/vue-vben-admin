<script setup lang="ts">
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import type { WorkflowBusinessType } from '@levin/bpm-designer';
import type {
  WorkflowBusinessReference,
  WorkflowManualStart,
} from '@levin/bpm-runtime-ui';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useAccessStore, useUserStore } from '@vben/runtime/stores';

import { globalOrgContextRevision } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { isDataAttrPolicyReady } from '@levin/admin-framework/framework-commons/data-attr-policy';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { WorkflowBusinessPanel } from '@levin/bpm-runtime-ui';
import {
  Alert,
  Button,
  Drawer,
  Empty,
  message,
  Select,
  Spin,
  TabPane,
  Tabs,
} from 'ant-design-vue';

import { getSessionWorkflowCatalog } from '../api/session-directories';
import { workflowRuntimeService } from '../api/workflow-runtime-service';
import {
  workflowCrudContracts,
  workflowCrudReference,
} from './workflow-crud-resource';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

// 工作流适配只存在于业务包，公共 CRUD 与运行组件都不反向依赖业务模块。
const props = defineProps<{
  canReadRecord?: boolean;
  config: CrudPageConfig;
  stateBusinessType?: string;
}>();
const userStore = useUserStore();
const accessStore = useAccessStore();
const { hasPermission } = useRbacAccess();
const permits = (method: string) =>
  hasPermission(buildApiMethodPermissions(workflowRuntimeService, method));
const canEligibility = computed(() => permits('eligibility'));
const canHistory = computed(() => permits('history'));
const ready = computed(
  () => Boolean(accessStore.accessToken) && isDataAttrPolicyReady(),
);
const catalog = ref<WorkflowBusinessType[]>([]);
const stateObjects = ref<string[]>([]);
const hasBoundWorkflow = ref(false);
const stateObject = computed(() => {
  // 动态模型没有实体控制器名，必须与授权目录中的稳定业务键精确匹配。
  if (props.stateBusinessType)
    return stateObjects.value.find((item) => item === props.stateBusinessType);
  const resource = /^\/?([A-Z][A-Za-z0-9]*)\/?$/.exec(
    props.config.apiBase,
  )?.[1];
  // 同名实体无法安全判定归属时关闭入口，不能任取第一个实体。
  const matches = stateObjects.value.filter(
    (item) => item.split('.').pop() === resource,
  );
  return matches.length === 1 ? matches[0] : undefined;
});
const statePage = ref(1);
const stateMore = ref(false);
const stateLoading = ref(false);
const stateLoadFailed = ref(false);
const stateChoices = ref<WorkflowManualStart[]>([]);
const stateSelected = ref<string>();
const onlyChoice = computed(
  () =>
    !stateLoading.value &&
    statePage.value === 1 &&
    !stateMore.value &&
    stateChoices.value.length === 1,
);
const stateChoice = computed(() =>
  stateChoices.value.find((item) => item.purposeKey === stateSelected.value),
);
const contracts = computed(() =>
  workflowCrudContracts(props.config.apiBase, catalog.value),
);
const selectedContract = ref<string>();
const selected = ref<WorkflowBusinessReference>();
let reload: (() => unknown) | undefined;
let generation = 0;
const contract = computed(() =>
  contracts.value.find(
    (item) => String(item.contractVersion) === selectedContract.value,
  ),
);
const reference = computed(() =>
  selected.value && contract.value
    ? {
        ...selected.value,
        contractVersion: String(contract.value.contractVersion),
      }
    : undefined,
);
const options = computed(() =>
  contracts.value.map((item) => ({
    value: String(item.contractVersion),
    label: `${item.title} · ${item.contractVersion}`,
  })),
);

function close() {
  selected.value = undefined;
  selectedContract.value = undefined;
  reload = undefined;
  stateSelected.value = undefined;
  stateChoices.value = [];
  stateLoadFailed.value = false;
  stateMore.value = false;
}

// 角色、账号或资源变化立即卸载旧面板；迟到目录响应不能恢复旧范围。
watch(
  () =>
    JSON.stringify([
      props.config.apiBase,
      props.stateBusinessType,
      props.canReadRecord,
      userStore.userInfo,
      accessStore.accessCodes,
      globalOrgContextRevision.value,
      ready.value,
      permits('catalog'),
      permits('hasBoundWorkflow'),
      canEligibility.value,
      canHistory.value,
    ]),
  async () => {
    const request = ++generation;
    close();
    catalog.value = [];
    stateObjects.value = [];
    hasBoundWorkflow.value = false;
    if (
      !ready.value ||
      (!canEligibility.value && !canHistory.value) ||
      props.config.apiBase === '/WorkflowRequest'
    )
      return;
    if (permits('catalog')) {
      try {
        const result = await getSessionWorkflowCatalog();
        if (request === generation) catalog.value = result;
      } catch {
        // 工作流未安装或目录无权时，普通业务 CRUD 继续可用。
      }
    }
    if (permits('boundBusinessTypes')) {
      try {
        const result = await workflowRuntimeService.boundBusinessTypes();
        if (request === generation) stateObjects.value = result;
      } catch {
        // 目录无权或不可用时不展示状态流程入口。
      }
    }
    // 动态模型沿用既有独立入口；本次关联判断只作用于标准 CRUD。
    if (request === generation && props.stateBusinessType) {
      hasBoundWorkflow.value = Boolean(stateObject.value);
      return;
    }
    // 实体关联结果由当前页面共享；空结果同样保留直到授权上下文变化。
    if (
      request === generation &&
      stateObject.value &&
      permits('hasBoundWorkflow')
    ) {
      try {
        const result = await workflowRuntimeService.hasBoundWorkflow(
          stateObject.value,
        );
        if (request === generation) hasBoundWorkflow.value = result;
      } catch {
        // 关联状态不可确认时关闭入口。
      }
    }
  },
  { immediate: true, flush: 'sync' },
);

function rowReference(record: Record<string, unknown>) {
  const current = contracts.value[0];
  const object = stateObject.value;
  if (
    (!current && !object) ||
    !hasBoundWorkflow.value ||
    !ready.value ||
    (!canEligibility.value && !canHistory.value)
  )
    return undefined;
  // 后端在读取资格、启动与历史时独立重验当前业务读取权；前端还须具备原页面详情权。
  if (props.stateBusinessType) {
    if (props.canReadRecord !== true) return undefined;
  } else if (
    !props.config.apiService?.retrieve ||
    !hasPermission(
      buildApiMethodPermissions(props.config.apiService, 'retrieve'),
    )
  )
    return undefined;
  return workflowCrudReference(
    record,
    current?.defaultBinding?.identityField || props.config.recordKey || 'id',
    current?.businessType || object!,
    (userStore.userInfo ?? {}) as Record<string, unknown>,
  );
}
function open(record: Record<string, unknown>, refresh: () => unknown) {
  const target = rowReference(record);
  if (!target) return;
  close();
  selected.value = target;
  selectedContract.value = contracts.value[0]
    ? String(contracts.value[0].contractVersion)
    : undefined;
  reload = refresh;
  if (stateObject.value && props.stateBusinessType && permits('manualStarts'))
    void loadStatePage(1);
  else if (stateObject.value && permits('boundWorkflows'))
    void loadBoundWorkflows();
}
// 标准 CRUD 按当前记录一次读取关联流程，避免翻页扫描整个流程目录。
async function loadBoundWorkflows() {
  const current = selected.value;
  const object = stateObject.value;
  if (!current || !object) return;
  stateLoading.value = true;
  stateLoadFailed.value = false;
  try {
    const result = await workflowRuntimeService.boundWorkflows({
      ...current,
      businessType: object,
    });
    if (selected.value !== current) return;
    stateChoices.value = result;
    stateSelected.value = result[0]?.purposeKey;
  } catch (error) {
    if (selected.value === current) {
      stateLoadFailed.value = true;
      showError(error);
    }
  } finally {
    if (selected.value === current) stateLoading.value = false;
  }
}

async function loadStatePage(pageIndex: number) {
  const current = selected.value;
  const object = stateObject.value;
  if (!current || !object) return;
  stateLoading.value = true;
  stateChoices.value = [];
  stateSelected.value = undefined;
  try {
    const page = await workflowRuntimeService.manualStarts({
      tenantId: current.tenantId,
      pageIndex,
      pageSize: 20,
    });
    if (selected.value !== current) return;
    statePage.value = pageIndex;
    stateMore.value = page.hasMore;
    stateChoices.value = page.items.filter(
      (item) =>
        item.businessType === object &&
        ['state-graph-v4', 'task-graph-v5'].includes(item.contractVersion),
    );
    if (
      pageIndex === 1 &&
      page.hasMore === false &&
      stateChoices.value.length === 1
    )
      stateSelected.value = stateChoices.value[0]?.purposeKey;
  } catch (error) {
    if (selected.value === current) showError(error);
  } finally {
    if (selected.value === current) stateLoading.value = false;
  }
}
async function changed() {
  await reload?.();
}
function showError(error: unknown) {
  message.error(
    error instanceof Error ? error.message : '业务流程加载失败，请重试。',
  );
}
onBeforeUnmount(() => {
  ++generation;
});
</script>

<template>
  <slot
    :supported="hasBoundWorkflow"
    :can-open="rowReference"
    :open="open"
  ></slot>
  <Drawer
    :open="!!selected"
    title="业务流程与历史"
    width="min(56.25rem, 95vw)"
    @close="close"
  >
    <template v-if="selected">
      <!-- 不同专用契约通过标签切换。 -->
      <Tabs v-if="options.length > 1" v-model:active-key="selectedContract">
        <TabPane v-for="item in options" :key="item.value" :tab="item.label" />
      </Tabs>
      <!-- 标准 CRUD 每个关联流程对应一个标签，仅加载当前标签的资格与历史。 -->
      <Spin
        v-if="stateObject && !props.stateBusinessType"
        :spinning="stateLoading"
      >
        <Alert
          v-if="stateLoadFailed"
          type="error"
          message="流程加载失败，请重试"
        >
          <template #action>
            <Button
              data-testid="workflow-retry"
              size="small"
              @click="loadBoundWorkflows"
            >
              重试
            </Button>
          </template>
        </Alert>
        <Tabs
          v-else-if="stateChoices.length > 0"
          v-model:active-key="stateSelected"
        >
          <TabPane
            v-for="item in stateChoices"
            :key="item.purposeKey"
            :tab="item.definitionName"
          >
            <WorkflowBusinessPanel
              v-if="stateSelected === item.purposeKey"
              :business-reference="{
                ...selected,
                businessType: item.businessType,
                contractVersion: item.contractVersion,
              }"
              :contract-version="item.contractVersion"
              :purpose-key="item.purposeKey"
              :service="workflowRuntimeService"
              :ready="ready"
              :show-history="canHistory"
              :show-eligibility="canEligibility"
              :can-read-instance="permits('instance')"
              :can-withdraw="!!userStore.userInfo?.id && permits('withdraw')"
              @withdrawn="changed"
              :can-start="permits('start') && canEligibility"
              @error="showError"
              @started="changed"
            />
          </TabPane>
        </Tabs>
        <Empty v-else-if="!stateLoading" description="暂无可查看的已发布流程" />
      </Spin>
      <template
        v-if="stateObject && props.stateBusinessType && permits('manualStarts')"
      >
        <template v-if="!onlyChoice">
          <p>请选择要办的事项（第 {{ statePage }} 页）</p>
          <Select
            v-bind="selectViewport.select"
            v-model:value="stateSelected"
            class="mb-4 w-full"
            show-search
            allow-clear
            :loading="stateLoading"
            placeholder="选择流程"
            :options="
              stateChoices.map((item) => ({
                value: item.purposeKey,
                label: item.definitionName,
              }))
            "
          />
          <Button
            :disabled="statePage <= 1 || stateLoading"
            @click="loadStatePage(statePage - 1)"
          >
            上一页
          </Button>
          <Button
            :disabled="!stateMore || stateLoading"
            @click="loadStatePage(statePage + 1)"
          >
            下一页
          </Button>
        </template>
        <WorkflowBusinessPanel
          v-if="stateChoice"
          :key="stateChoice.purposeKey"
          :business-reference="{
            ...selected,
            businessType: stateChoice.businessType,
            contractVersion: stateChoice.contractVersion,
          }"
          :contract-version="stateChoice.contractVersion"
          :purpose-key="stateChoice.purposeKey"
          :service="workflowRuntimeService"
          :ready="ready"
          :show-history="canHistory"
          :show-eligibility="canEligibility"
          :can-read-instance="permits('instance')"
          :can-withdraw="!!userStore.userInfo?.id && permits('withdraw')"
          @withdrawn="changed"
          :can-start="permits('start') && canEligibility"
          @error="showError"
          @started="changed"
        />
      </template>
      <WorkflowBusinessPanel
        v-if="reference"
        :key="`${reference.tenantId}:${reference.orgId}:${reference.businessId}:${selectedContract}`"
        :business-reference="reference"
        :contract-version="selectedContract"
        :service="workflowRuntimeService"
        :ready="ready"
        :show-eligibility="canEligibility"
        :show-history="canHistory"
        :can-read-instance="permits('instance')"
        :can-withdraw="!!userStore.userInfo?.id && permits('withdraw')"
        @withdrawn="changed"
        :can-start="permits('start') && canEligibility"
        :can-retry="permits('retry')"
        :can-new-round="permits('newRound') && permits('roundState')"
        :can-resubmit="permits('resubmit') && permits('roundState')"
        @error="showError"
        @started="changed"
        @retried="changed"
        @round-changed="changed"
      />
    </template>
  </Drawer>
</template>
