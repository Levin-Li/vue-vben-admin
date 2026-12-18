<script setup lang="ts">
import type {
  WorkflowInstanceView,
  WorkflowManualStart,
  WorkflowStartPage,
  WorkflowStartRecord,
} from './types';
import type { WorkflowRuntimeService } from './workflow-runtime-service';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useTableDesignPixels } from '@levin/admin-framework/framework-commons/shared/design-scale';
import CrudLayout from '@levin/admin-framework/framework-commons/shared/crud-layout.vue';
// 发起页明确使用本包组件，宿主只提供实际 API 权限和授权连接器。
import {
  Alert as AAlert,
  Button as AButton,
  Empty as AEmpty,
  Select as ASelect,
  Space as ASpace,
  Table as ATable,
} from 'ant-design-vue';

import WorkflowBusinessPanel from './workflow-business-panel.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const layoutPx = useTableDesignPixels();
const props = defineProps<{
  canReadCatalog: boolean;
  canReadEligibility: boolean;
  canReadRecords: boolean;
  canStart: boolean;
  service: WorkflowRuntimeService;
  /** 来自宿主已授权范围选择，不能由文本框或 URL 随意传入。 */
  tenantId?: string;
}>();
const emit = defineEmits<{
  error: [error: unknown];
  started: [instance: WorkflowInstanceView];
}>();

// 每页固定有界读取；列表不拼接全量数据，也不自行推断业务记录或定义。
const catalog = ref<WorkflowStartPage<WorkflowManualStart>>({
  items: [],
  pageIndex: 1,
  hasMore: false,
});
const records = ref<WorkflowStartPage<WorkflowStartRecord>>({
  items: [],
  pageIndex: 1,
  hasMore: false,
});
// 分页说明只反映当前页，API没有授权总数时不推算总页数。
const catalogPageSummary = computed(
  () =>
    `第 ${catalog.value.pageIndex} 页 · 本页 ${catalog.value.items.length} 条`,
);
const recordsPageSummary = computed(
  () =>
    `第 ${records.value.pageIndex} 页 · 本页 ${records.value.items.length} 条`,
);
const selectedPurpose = ref<WorkflowManualStart>();
const catalogKeyword = ref('');
const selectedPurposeKey = ref<string>();
function purposeKey(item: WorkflowManualStart) {
  return JSON.stringify([
    item.businessType,
    item.contractVersion,
    item.purposeKey,
  ]);
}
const catalogOptions = computed(() =>
  catalog.value.items.map((item) => ({
    value: purposeKey(item),
    label:
      item.definitionName === item.purposeName
        ? item.definitionName
        : `${item.definitionName} · ${item.purposeName}`,
  })),
);
const selectedRecord = ref<WorkflowStartRecord>();
// 展示标题不属于启动载荷，命令只提交明确的业务引用和范围。
const selectedReference = computed(() => {
  const record = selectedRecord.value;
  return record
    ? {
        businessId: record.businessId,
        businessType: record.businessType,
        contractVersion: selectedPurpose.value?.contractVersion,
        tenantId: record.tenantId,
        orgId: record.orgId,
      }
    : undefined;
});
const catalogLoading = ref(false);
const recordsLoading = ref(false);
const catalogError = ref(false);
const recordsError = ref(false);
let catalogGeneration = 0;
let recordsGeneration = 0;
let catalogSearchTimer: ReturnType<typeof setTimeout> | undefined;

// 对象/用途切换和撤权立即清除旧引用，迟到响应无法恢复已撤销的选择。
function clearRecords() {
  recordsGeneration++;
  records.value = { items: [], pageIndex: 1, hasMore: false };
  selectedRecord.value = undefined;
  recordsLoading.value = false;
  recordsError.value = false;
}
async function loadCatalog(pageIndex = 1) {
  clearTimeout(catalogSearchTimer);
  catalogSearchTimer = undefined;
  const generation = ++catalogGeneration;
  clearRecords();
  selectedPurpose.value = undefined;
  selectedPurposeKey.value = undefined;
  catalog.value = { items: [], pageIndex, hasMore: false };
  catalogError.value = false;
  catalogLoading.value = false;
  if (!props.canReadCatalog || !props.canStart) return;
  catalogLoading.value = true;
  try {
    const result = await props.service.manualStarts({
      tenantId: props.tenantId,
      ...(catalogKeyword.value ? { keyword: catalogKeyword.value } : {}),
      pageIndex,
      pageSize: 20,
    });
    if (generation !== catalogGeneration) return;
    catalog.value = result;
  } catch (error) {
    if (generation !== catalogGeneration) return;
    catalogError.value = true;
    emit('error', error);
  } finally {
    if (generation === catalogGeneration) catalogLoading.value = false;
  }
}
async function loadRecords(pageIndex = 1) {
  const purpose = selectedPurpose.value;
  clearRecords();
  const generation = recordsGeneration;
  records.value.pageIndex = pageIndex;
  if (
    !purpose ||
    !props.canReadCatalog ||
    !props.canReadRecords ||
    !props.canStart
  )
    return;
  recordsLoading.value = true;
  try {
    const result = await props.service.businessRecords({
      tenantId: props.tenantId,
      businessType: purpose.businessType,
      contractVersion: purpose.contractVersion,
      ...(purpose.contractVersion === 'state-graph-v4'
        ? { purposeKey: purpose.purposeKey }
        : {}),
      pageIndex,
      pageSize: 20,
    });
    if (generation !== recordsGeneration) return;
    // 只接受所选受控业务类型的引用，绝不根据任意主键补读对象。
    records.value = {
      ...result,
      items: result.items.filter(
        (item) => item.businessType === purpose.businessType,
      ),
    };
  } catch (error) {
    if (generation !== recordsGeneration) return;
    recordsError.value = true;
    emit('error', error);
  } finally {
    if (generation === recordsGeneration) recordsLoading.value = false;
  }
}
function selectPurpose(value: unknown) {
  clearRecords();
  selectedPurpose.value = undefined;
  selectedPurposeKey.value = undefined;
  const key = typeof value === 'string' ? value : undefined;
  const item = catalog.value.items.find(
    (candidate) => purposeKey(candidate) === key,
  );
  if (!props.canReadCatalog || !props.canStart || !item) return;
  selectedPurposeKey.value = key;
  selectedPurpose.value = item;
  void loadRecords();
}
function searchCatalog(keyword: string) {
  catalogKeyword.value = keyword.trim();
  clearTimeout(catalogSearchTimer);
  catalogGeneration++;
  clearRecords();
  selectedPurpose.value = undefined;
  selectedPurposeKey.value = undefined;
  catalog.value = { items: [], pageIndex: 1, hasMore: false };
  catalogError.value = false;
  catalogLoading.value = true;
  catalogSearchTimer = setTimeout(() => void loadCatalog(), 250);
}
function selectRecord(item: WorkflowStartRecord) {
  if (
    !props.canReadCatalog ||
    !props.canReadRecords ||
    !props.canReadEligibility ||
    !props.canStart ||
    !records.value.items.includes(item)
  )
    return;
  selectedRecord.value = item;
}

// 权限和宿主范围变化重新读取第一页，旧页和对象详情不保留。
watch(
  () => [
    props.tenantId,
    props.service,
    props.canReadCatalog,
    props.canReadRecords,
    props.canReadEligibility,
    props.canStart,
  ],
  () => {
    void loadCatalog();
  },
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  clearTimeout(catalogSearchTimer);
  catalogGeneration++;
  recordsGeneration++;
});
</script>

<template>
  <div class="levin-workflow-start-workbench space-y-4">
    <!-- 当前权限逐项约束目录、记录、资格及启动；菜单权限不替代 API 权限。 -->
    <AAlert
      v-if="!canReadCatalog || !canStart"
      type="info"
      message="你没有查看可办事项或发起申请的权限。"
    />
    <!-- 下拉选项由服务端按关键词和授权范围分页提供。 -->
    <CrudLayout
      v-else
      form-id="workflow-start-catalog"
      form-name="选择要办的事项"
    >
      <template #toolbar>
        <h2 class="mr-auto font-medium">1. 选择要办的事项</h2>
        <AButton :loading="catalogLoading" @click="loadCatalog()">
          刷新流程
        </AButton>
      </template>
      <ASelect
        v-bind="selectViewport.select"
        :value="selectedPurposeKey"
        :loading="catalogLoading"
        :options="catalogOptions"
        :filter-option="false"
        aria-label="选择要办的事项"
        placeholder="按名称查找要办的事项"
        class="w-full"
        show-search
        allow-clear
        @search="searchCatalog"
        @change="selectPurpose"
      >
        <template #notFoundContent>
          <AEmpty
            :description="
              catalogError
                ? '流程加载失败，请刷新重试。'
                : '暂时没有可以发起的申请。'
            "
          >
            <AButton v-if="catalogError" size="small" @click="loadCatalog()">
              重试
            </AButton>
          </AEmpty>
        </template>
      </ASelect>
      <!-- API只有页码和继续信号，不展示未经授权计算的总数。 -->
      <template #footer>
        <ASpace wrap>
          <AButton
            :disabled="catalogLoading || catalog.pageIndex <= 1"
            @click="loadCatalog(catalog.pageIndex - 1)"
          >
            上一页流程
          </AButton>
          <span>{{ catalogPageSummary }}</span>
          <AButton
            :disabled="catalogLoading || !catalog.hasMore"
            @click="loadCatalog(catalog.pageIndex + 1)"
          >
            下一页流程
          </AButton>
        </ASpace>
      </template>
    </CrudLayout>

    <!-- 业务记录沿原授权选择接口分页，选择后才加载发起资格。 -->
    <CrudLayout
      v-if="selectedPurpose"
      form-id="workflow-start-records"
      form-name="选择对应的单据"
    >
      <template #toolbar>
        <h2 class="mr-auto font-medium">2. 选择对应的单据</h2>
        <AButton
          v-if="canReadRecords"
          :loading="recordsLoading"
          @click="loadRecords()"
        >
          刷新记录
        </AButton>
      </template>
      <AAlert
        v-if="!canReadRecords"
        type="info"
        message="你没有查看相关单据的权限。"
      />
      <template v-else>
        <ATable
          :data-source="records.items"
          :loading="recordsLoading"
          :pagination="false"
          :scroll="{ x: layoutPx(500) }"
          :row-key="
            (item: WorkflowStartRecord) =>
              `${item.businessType}:${item.businessId}`
          "
        >
          <ATable.Column title="单据名称" key="businessTitle">
            <template #default="{ record: item }">
              {{ item.businessTitle || '未命名单据' }}
            </template>
          </ATable.Column>
          <ATable.Column title="操作" key="actions" fixed="right" width="10rem">
            <template #default="{ record: item }">
              <AButton
                :aria-label="`选择记录${item.businessTitle || '未命名单据'}`"
                :disabled="!canReadEligibility"
                :type="selectedRecord === item ? 'primary' : 'link'"
                @click="selectRecord(item)"
              >
                查看发起资格
              </AButton>
            </template>
          </ATable.Column>
          <template #emptyText>
            <AEmpty
              :description="
                recordsError
                  ? '未能加载单据，请刷新重试。'
                  : '本页没有可查看的单据。'
              "
            >
              <AButton v-if="recordsError" size="small" @click="loadRecords()">
                重试
              </AButton>
            </AEmpty>
          </template>
        </ATable>
        <AAlert
          v-if="!canReadEligibility"
          class="mt-3"
          type="info"
          message="当前没有查询发起资格的权限。"
        />
      </template>
      <template v-if="canReadRecords" #footer>
        <ASpace wrap>
          <AButton
            :disabled="recordsLoading || records.pageIndex <= 1"
            @click="loadRecords(records.pageIndex - 1)"
          >
            上一页记录
          </AButton>
          <span>{{ recordsPageSummary }}</span>
          <AButton
            :disabled="recordsLoading || !records.hasMore"
            @click="loadRecords(records.pageIndex + 1)"
          >
            下一页记录
          </AButton>
        </ASpace>
      </template>
    </CrudLayout>

    <!-- 复用业务对象入口的资格与幂等启动命令，自动用途不会产生手动按钮。 -->
    <WorkflowBusinessPanel
      v-if="
        selectedReference && selectedPurpose && canReadEligibility && canStart
      "
      :business-reference="selectedReference"
      :purpose-key="selectedPurpose.purposeKey"
      :can-start="canStart"
      :service="service"
      :show-history="false"
      @error="emit('error', $event)"
      @started="emit('started', $event)"
    />
  </div>
</template>
