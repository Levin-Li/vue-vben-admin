<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { globalOrgContextRevision } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { Alert, Button, Input, Modal, Table, Timeline, message } from 'ant-design-vue';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';

import { ReportDefinitionManagementService } from '../../api/report-definition-management-service';
import type { ReportPublicationVersion, ReportVersion } from '../../api/report-definition-management-service';
import type { ReportRuntimePage } from '../report-view/report-runtime';
import { ReportPreviewService } from '../../api/report-preview-service';
import { ReportMenuService } from '../../api/report-menu-service';
import ReportRuntimeView from '../report-view/report-runtime-view.vue';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { createReportCrudConfig } from './report-crud-config';

const router = useRouter();
const user = useUserStore();
const access = useAccessStore();
const service = new ReportDefinitionManagementService(true);
const menuService = new ReportMenuService(true);
const previewService = new ReportPreviewService(true);
const { hasPermission } = useRbacAccess();
const sessionEpoch = ref(0);
const userEpoch = ref(0);
watch(() => access.accessToken, () => { sessionEpoch.value += 1; }, { flush: 'sync' });
watch(() => user.userInfo, () => { userEpoch.value += 1; }, { deep: true, flush: 'sync' });
const context = computed(() => JSON.stringify({ userEpoch: userEpoch.value, permissions: access.accessCodes,
  orgRevision: globalOrgContextRevision.value, sessionEpoch: sessionEpoch.value }));
const writeEnabled = ref(false);
const capabilityKnown = ref(false);
const capabilityError = ref(false);
const menuEnabled = ref(false);
const reviewPreviewEnabled = ref(false);
const reviewTarget = ref<ReportVersion>();
const reviewPage = ref<ReportRuntimePage>();
const reviewRemark = ref('');
const historyTarget = ref<ReportVersion>();
const historyVersions = ref<ReportPublicationVersion[]>([]);
const historyColumns = [
  { title: '发布序号', dataIndex: 'revision', key: 'revision', width: 90 },
  { title: '草稿版本', dataIndex: 'draftVersion', key: 'draftVersion', width: 90 },
  { title: '记录类型', key: 'kind', width: 110 },
  { title: '记录时间', key: 'recordedAt', width: 180 },
  { title: '操作人', key: 'operator', width: 150, ellipsis: true },
  { title: '操作', key: 'action', width: 120 },
];
const reloadKey = ref(0);
const crudPage = ref<{ reload: () => Promise<void> }>();
const logsOpen = ref(false);
const logs = ref<NonNullable<import('../../api/report-definition-management-service').ReportManagementInfo['flowLogs']>>([]);
const busy = ref(false);
let generation = 0;
let dialogGeneration = 0;
let busyGeneration = 0;
let inactive = false;

// 旧会话中的完成回调不能解除新会话正在执行的操作。
function beginBusy() {
  if (busy.value) return 0;
  busy.value = true;
  return ++busyGeneration;
}
function endBusy(token: number) { if (token === busyGeneration) busy.value = false; }
function resetBusy() { busyGeneration += 1; busy.value = false; }
async function runSimpleWrite(operation: () => Promise<void>, success: string) {
  if (!writeEnabled.value) return;
  const token = beginBusy();
  if (!token) return;
  const serial = generation;
  try {
    await operation();
    if (serial === generation && !inactive) message.success(success);
  } finally { endBusy(token); }
}

// 能力未知时只开放查询与详情，不允许新增、修改或进入设计。
async function refreshCapabilities() {
  const serial = ++generation;
  writeEnabled.value = false;
  menuEnabled.value = false;
  reviewPreviewEnabled.value = false;
  capabilityKnown.value = false;
  capabilityError.value = false;
  try {
    const capabilities = await service.capabilities();
    if (serial === generation && !inactive) {
      writeEnabled.value = capabilities.writeEnabled === true;
      menuEnabled.value = capabilities.menuGenerationEnabled === true;
      reviewPreviewEnabled.value = capabilities.savedPreviewEnabled === true;
      capabilityKnown.value = true;
    }
  } catch { if (serial === generation && !inactive) capabilityError.value = true; }
}

const config = computed(() => {
  const base = createReportCrudConfig(service, {
    writeEnabled: writeEnabled.value,
    canEdit: hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'))
      && hasPermission(buildApiMethodPermissions(service, 'catalog')),
    openDesign: async (reportId) => {
      if (!reportId) return;
      await router.push({ path: '/clob/V1/ReportDesigner', query: { reportId } });
    },
  });
  return { ...base, rowActions: [...(base.rowActions || []), {
    displayKey: 'report:submit-review', label: '提交审核', permission: buildApiMethodPermissions(service, 'submitReview'),
    visible: (record: Record<string, any>) => writeEnabled.value && ['Draft', 'AuditRejected'].includes(record.draftReviewStatus),
    flowFormFields: [], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      await runSimpleWrite(() => service.submitReview(versionOf(record)), '已提交审核');
    },
  }, {
    displayKey: 'report:delete', label: '删除', danger: true, permission: buildApiMethodPermissions(service, 'deleteDraft'),
    visible: (record: Record<string, any>) => writeEnabled.value && !record.publishedVersion
      && ['Draft', 'AuditRejected'].includes(record.draftReviewStatus),
    flowFormFields: [], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      await runSimpleWrite(() => service.deleteDraft(versionOf(record)), '报表已删除');
    },
  }, {
    displayKey: 'report:review', label: '审核预览', permission: buildApiMethodPermissions(previewService, 'reviewPage'),
    visible: (record: Record<string, any>) => reviewPreviewEnabled.value && record.draftReviewStatus === 'AuditPending',
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      const serial = generation;
      const target = versionOf(record);
      closeDialogs();
      const request = dialogGeneration;
      try {
        const page = await previewService.reviewPage(target);
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        reviewTarget.value = target; reviewPage.value = page; reviewRemark.value = '';
      } catch (failure) {
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        throw failure;
      }
    },
  }, {
    displayKey: 'report:history', label: '历史版本', permission: buildApiMethodPermissions(service, 'history'),
    visible: (record: Record<string, any>) => !!record.publishedVersion,
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      const serial = generation;
      const target = versionOf(record);
      closeDialogs();
      const request = dialogGeneration;
      try {
        const versions = await service.history(target.reportId);
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        historyTarget.value = target; historyVersions.value = versions;
      } catch (failure) {
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        throw failure;
      }
    },
  }, {
    displayKey: 'report:offline', label: '下线', permission: buildApiMethodPermissions(service, 'offline'),
    visible: (record: Record<string, any>) => writeEnabled.value && record.publishedOnline === true,
    flowFormFields: [], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => { await runSimpleWrite(() => service.offline(versionOf(record)), '报表已下线'); },
  }, {
    displayKey: 'report:online', label: '重新上线', permission: buildApiMethodPermissions(service, 'online'),
    visible: (record: Record<string, any>) => writeEnabled.value && record.publishedOnline === false && !!record.publishedVersion,
    flowFormFields: [], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => { await runSimpleWrite(() => service.online(versionOf(record)), '报表已上线'); },
  }, {
    displayKey: 'report:logs', label: '操作日志', permission: buildApiMethodPermissions(service, 'getDraft'),
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      const serial = generation;
      closeDialogs();
      const request = dialogGeneration;
      try {
        const detail = await service.getDraft(String(record.reportId));
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        logs.value = detail.flowLogs || [];
        logsOpen.value = true;
      } catch (failure) {
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        throw failure;
      }
    },
  }, {
    displayKey: 'report:menu', label: '生成菜单', permission: buildApiMethodPermissions(menuService, 'generateMenu'),
    visible: (record: Record<string, any>) => writeEnabled.value && menuEnabled.value && !record.publishedVersion,
    confirmText: '确认生成访问菜单吗？', reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      if (!writeEnabled.value || !menuEnabled.value) return;
      const token = beginBusy();
      if (!token) return;
      const serial = generation;
      try {
        const detail = await service.getDraft(String(record.reportId));
        if (serial !== generation || inactive) return;
        if (detail.menuId || detail.publishedVersion) throw new Error('报表状态已变化，请刷新后重试');
        await menuService.generateMenu({ reportId: detail.reportId, expectedLock: detail.optimisticLock,
          expectedDefinitionVersion: detail.definitionVersion });
        if (serial === generation && !inactive) message.success('报表菜单已创建，请在角色权限中分配');
      } finally { endBusy(token); }
    },
  }] };
});

function versionOf(record: Record<string, any>): ReportVersion {
  const { reportId, optimisticLock, definitionVersion } = record;
  if (!reportId || !Number.isInteger(optimisticLock) || optimisticLock < 0 || !Number.isInteger(definitionVersion) || definitionVersion < 1) {
    throw new Error('报表版本不可用，请刷新列表后重试');
  }
  return { reportId: String(reportId), expectedLock: optimisticLock, expectedDefinitionVersion: definitionVersion };
}

function closeDialogs() {
  dialogGeneration += 1;
  reviewPage.value = undefined; reviewTarget.value = undefined; reviewRemark.value = '';
  historyTarget.value = undefined; historyVersions.value = [];
  logsOpen.value = false; logs.value = [];
}
function closeReview() { closeDialogs(); }
function statusLabel(status?: null | string) {
  return ({ Draft: '草稿', AuditPending: '待审核', AuditRejected: '审核拒绝', Approved: '审核通过',
    Published: '已发布', Offline: '已下线', Archived: '已归档', Deleted: '已删除' } as Record<string, string>)[status || ''] || '未知';
}
function closeHistory() { closeDialogs(); }
function formatHistoryTime(value?: null | string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date);
}
function rollback(revision: number) {
  const target = historyTarget.value;
  if (!target || !writeEnabled.value || busy.value || !Number.isSafeInteger(revision) || revision < 1) return;
  const serial = generation;
  const request = dialogGeneration;
  Modal.confirm({ title: `确认恢复历史版本 ${revision} 吗？`,
    content: '恢复后将重新发布该版本，当前草稿不会被覆盖。', okText: '恢复并发布', cancelText: '取消', onOk: async () => {
    if (!writeEnabled.value || serial !== generation || request !== dialogGeneration || historyTarget.value !== target) return;
    const token = beginBusy();
    if (!token) return;
    try {
      await service.rollbackPublished(target, revision);
      if (serial !== generation || inactive) return;
      if (request === dialogGeneration && historyTarget.value === target) closeHistory();
      reloadKey.value += 1; message.success('历史版本已恢复并发布');
    } catch {
      // 请求失败可能是版本冲突或响应中断，先刷新状态，不能自动重复发布。
      if (serial !== generation || inactive) return;
      if (request === dialogGeneration && historyTarget.value === target) closeHistory();
      reloadKey.value += 1; message.error('恢复结果未确认，请刷新列表核对状态后重试');
    } finally { endBusy(token); }
  } });
}
async function queryReview(component: string, parameters: Readonly<Record<string, string>>) {
  const target = reviewTarget.value;
  if (!target) throw new Error('审核预览已关闭');
  return previewService.reviewQuery(target, component, parameters);
}
function decideReview(approve: boolean) {
  const target = reviewTarget.value;
  if (!target || !writeEnabled.value || busy.value) return;
  const remark = reviewRemark.value;
  const serial = generation;
  const request = dialogGeneration;
  Modal.confirm({ title: approve ? '确认审核通过并发布吗？' : '确认「审核拒绝」吗？',
    onOk: async () => {
      if (!writeEnabled.value || serial !== generation || request !== dialogGeneration || reviewTarget.value !== target) return;
      const token = beginBusy();
      if (!token) return;
      try {
        if (approve) await service.approveReview(target, remark);
        else await service.rejectReview(target, remark);
        if (serial !== generation || inactive) return;
        if (request === dialogGeneration && reviewTarget.value === target) closeReview();
        reloadKey.value += 1;
        message.success(approve ? '审核通过，报表已发布' : '已拒绝审核');
      } finally { endBusy(token); }
    },
  });
}

watch(context, () => {
  closeDialogs();
  resetBusy();
  // 销毁旧列表以清除上一身份或组织范围的数据和未完成请求。
  reloadKey.value += 1;
  if (!inactive) void refreshCapabilities();
}, { immediate: true, flush: 'sync' });
onDeactivated(() => { inactive = true; generation += 1; closeDialogs(); resetBusy(); writeEnabled.value = false; capabilityKnown.value = false; });
onBeforeUnmount(() => { inactive = true; generation += 1; closeDialogs(); resetBusy(); });
onActivated(() => {
  if (!inactive) return;
  inactive = false;
  void refreshCapabilities();
  // 保留现有表单和筛选状态，仅重新读取当前列表；身份切换已通过 key 清除旧组件。
  const page = crudPage.value;
  void nextTick(() => { if (!inactive && page === crudPage.value) void page?.reload(); });
});
</script>

<template>
  <Alert v-if="!writeEnabled" type="info" show-icon
    :message="capabilityError ? '无法确认报表写入能力，当前只允许查看。' : capabilityKnown ? '当前报表写入暂不可用，可查看基本信息。' : '正在确认报表写入能力，确认前只允许查看。'" />
  <DynamicCrudPage :key="reloadKey" ref="crudPage" :config="config" />
  <Modal :open="!!reviewPage" title="审核预览" width="90%" :footer="null" @cancel="closeReview">
    <ReportRuntimeView v-if="reviewPage && reviewTarget" :page="reviewPage" :context-key="JSON.stringify(reviewTarget)" :query="queryReview" />
    <Input.TextArea v-model:value="reviewRemark" :maxlength="512" placeholder="审核意见（可选）" />
    <div v-if="writeEnabled" class="review-actions">
      <Button v-if="hasPermission(buildApiMethodPermissions(service, 'rejectReview'))" :loading="busy" @click="decideReview(false)">拒绝</Button>
      <Button v-if="hasPermission(buildApiMethodPermissions(service, 'approveReview'))" type="primary" :loading="busy" @click="decideReview(true)">通过并发布</Button>
    </div>
  </Modal>
  <Modal :open="!!historyTarget" title="历史发布版本" :footer="null" :width="880" @cancel="closeHistory">
    <p class="history-hint">选择历史版本可恢复并重新发布，当前草稿不会被覆盖。</p>
    <Table :data-source="historyVersions" row-key="revision" :pagination="false" :columns="historyColumns"
      :scroll="{ x: 740 }" size="middle">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'kind'">
          {{ record.baseline ? '历史基线' : record.rollbackFrom ? `回滚自 ${record.rollbackFrom}` : '发布' }}
        </template>
        <template v-if="column.key === 'recordedAt'">{{ formatHistoryTime(record.recordedAt) }}</template>
        <template v-if="column.key === 'operator'"><span :title="record.operator || '未知'">{{ record.operator || '—' }}</span></template>
        <template v-if="column.key === 'action'">
          <Button v-if="writeEnabled && hasPermission(buildApiMethodPermissions(service, 'rollbackPublished'))"
            type="link" :loading="busy" @click="rollback(record.revision)">恢复此版本</Button>
        </template>
      </template>
    </Table>
  </Modal>
  <Modal :open="logsOpen" title="操作日志" :footer="null" @cancel="closeDialogs">
    <Timeline v-if="logs.length">
      <Timeline.Item v-for="(log, index) in logs" :key="index">
        <div>{{ log.occurTime || '时间未知' }}</div>
        <div>{{ log.operator || '操作人未知' }}</div>
        <div>{{ statusLabel(log.beforeStatus) }} → [{{ log.action || '操作' }}] → {{ statusLabel(log.afterStatus) }}</div>
        <div v-if="log.remark?.trim()">{{ log.remark }}</div>
      </Timeline.Item>
    </Timeline>
    <div v-else>暂无操作日志</div>
  </Modal>
</template>

<style scoped>
.review-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.75rem; }
.history-hint { color: var(--ant-color-text-secondary, #6b7280); margin-bottom: 0.75rem; }
</style>
