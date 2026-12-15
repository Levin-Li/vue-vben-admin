<script setup lang="ts">
import type { ReportManagementInfo, ReportPageDesign, ReportSourceCatalog, ReportVersion } from '../../api/report-definition-management-service';
import type { ReportRuntimePage } from '../report-view/report-runtime';

import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
import { Page } from '@vben/common-ui';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import { getApiErrorMessage, notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { globalOrgContextRevision } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { isSuperAdminUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Alert, Button, message, Modal, Spin } from 'ant-design-vue';

import { ReportDefinitionManagementService } from '../../api/report-definition-management-service';
import { ReportPreviewService } from '../../api/report-preview-service';
import ReportDesignEditor from '../report-center/report-design-editor.vue';
import { newReportDesign, validateReportDesign } from '../report-center/report-design';
import ReportRuntimeView from '../report-view/report-runtime-view.vue';

const route = useRoute();
const router = useRouter();
const user = useUserStore();
const access = useAccessStore();
const { hasPermission } = useRbacAccess();
const service = new ReportDefinitionManagementService(true);
const previewService = new ReportPreviewService(true);
const reportId = computed(() => typeof route.query.reportId === 'string' ? route.query.reportId : '');
const sessionEpoch = ref(0);
const userEpoch = ref(0);
watch(() => access.accessToken, () => { sessionEpoch.value += 1; }, { flush: 'sync' });
watch(() => user.userInfo, () => { userEpoch.value += 1; }, { deep: true, flush: 'sync' });
const context = computed(() => JSON.stringify({ userEpoch: userEpoch.value, permissions: access.accessCodes,
  orgRevision: globalOrgContextRevision.value, sessionEpoch: sessionEpoch.value }));
const current = ref<ReportManagementInfo>();
const catalog = ref<ReportSourceCatalog>({ sources: [], relations: [] });
const design = ref<ReportPageDesign>(newReportDesign('新报表'));
const designEditor = ref<{ openDesignPreview: () => void }>();
const loading = ref(false);
const saving = ref(false);
const readonly = ref(true);
const readonlyNotice = ref('无法取得或续期设计占用，当前仅供查看；请稍后重新打开。');
const blocked = ref(false);
const imagePending = ref(false);
const error = ref('');
const savedSnapshot = ref('');
const previewOpen = ref(false);
const previewLoading = ref(false);
const previewPage = ref<ReportRuntimePage>();
const previewVersion = ref<ReportVersion>();
const previewDataset = ref<string>();
const previewAvailable = ref(false);
const catalogUnavailable = ref(false);
const canPreview = computed(() => previewAvailable.value && isSuperAdminUser(user.userInfo)
  && hasPermission(buildApiMethodPermissions(previewService, 'page')));
let generation = 0;
let previewGeneration = 0;
let inactive = false;
let lease: { reportId: string; id: string } | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let releasePending: Promise<void> = Promise.resolve();
let loadedContext = '';
let loadedReportId = '';
let unresolvedSave = false;

// 同一编辑页面只持有自己的租约；关闭和身份切换均尝试释放。
function releaseLease() {
  if (timer) clearInterval(timer);
  timer = undefined;
  const held = lease;
  lease = undefined;
  if (held) {
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => { deadline = setTimeout(resolve, 3000); });
    const release = service.releaseEditLease(held.reportId, held.id).then(() => {}).catch(() => {});
    releasePending = Promise.race([release, timeout]).finally(() => { if (deadline) clearTimeout(deadline); });
  }
  return releasePending;
}

async function acquireLease(id: string, serial: number) {
  const leaseId = await service.acquireEditLease(id);
  if (serial !== generation || inactive) {
    void service.releaseEditLease(id, leaseId).catch(() => {});
    return false;
  }
  lease = { reportId: id, id: leaseId };
  readonly.value = false;
  timer = setInterval(async () => {
    const held = lease;
    if (!held) return;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error('设计占用续期超时')), 10_000);
      });
      if (!await Promise.race([service.renewEditLease(held.reportId, held.id), timeout])) throw new Error('设计占用已失效');
    } catch {
      if (lease === held) {
        releaseLease(); readonly.value = true; blocked.value = true;
        message.warning('设计占用已失效，请保留内容并重新打开设计页面');
      }
    } finally { if (deadline) clearTimeout(deadline); }
  }, 30_000);
  return true;
}

// 参数只定位目标，实际身份、权限和数据范围由后端重新校验。
async function load() {
  const serial = ++generation;
  // 旧报表或旧身份下的预览及在途响应不能留在新上下文中。
  closePreview();
  const releasing = releaseLease();
  current.value = undefined;
  unresolvedSave = false;
  saving.value = false;
  loading.value = false;
  readonly.value = true;
  readonlyNotice.value = '无法取得或续期设计占用，当前仅供查看；请稍后重新打开。';
  blocked.value = false;
  error.value = '';
  previewAvailable.value = false;
  catalogUnavailable.value = false;
  if (!reportId.value || reportId.value.length > 64) { error.value = '请从报表管理进入设计页面'; return; }
  loading.value = true;
  try {
    // 等待旧持有者释放，避免新请求与仍在途的释放互相竞争；等待有界。
    await releasing;
    if (serial !== generation || inactive) return;
    const capabilities = await service.capabilities().catch(() => ({ writeEnabled: false, savedPreviewEnabled: false }));
    if (serial !== generation || inactive) return;
    previewAvailable.value = capabilities.savedPreviewEnabled === true;
    const canEdit = hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'));
    const canReadCatalog = hasPermission(buildApiMethodPermissions(service, 'catalog'));
    catalogUnavailable.value = !canReadCatalog;
    if (!capabilities.writeEnabled) readonlyNotice.value = '当前报表写入暂不可用，设计仅供查看。';
    else if (!canEdit) readonlyNotice.value = '当前账号无权修改报表设计，设计仅供查看。';
    else if (!canReadCatalog) readonlyNotice.value = '当前账号无法查看数据源目录，设计仅供查看。';
    if (capabilities.writeEnabled && canEdit && canReadCatalog) {
      try { if (!await acquireLease(reportId.value, serial)) return; }
      catch (cause) {
        if (serial !== generation) return;
        readonly.value = true;
        if (getApiErrorMessage(cause) === '报表设计正在被其他人占用，请稍后重试') {
          readonlyNotice.value = '报表设计正在被其他人占用，当前仅供查看；请稍后重新打开。';
        }
      }
    }
    const [draft, available] = await Promise.all([service.getDraft(reportId.value),
      canReadCatalog ? service.catalog() : Promise.resolve({ sources: [], relations: [] })]);
    if (serial !== generation || inactive) return;
    current.value = draft;
    loadedContext = context.value;
    loadedReportId = reportId.value;
    catalog.value = available;
    design.value = draft.draft ? structuredClone(draft.draft) : newReportDesign(draft.name);
    savedSnapshot.value = JSON.stringify(design.value);
  } catch (cause) {
    if (serial === generation) { releaseLease(); error.value = '报表设计加载失败'; notifyApiErrorOnce(cause); }
  } finally { if (serial === generation) loading.value = false; }
}

// 保存只提交设计与当前版本；成功后重新获取版本并保留请求期间的新修改。
async function save() {
  const draft = current.value;
  const held = lease;
  if (!draft || !held || held.reportId !== draft.reportId || readonly.value || blocked.value || saving.value) return;
  if (imagePending.value) { message.warning('图片仍在处理中，请稍候'); return; }
  const issues = validateReportDesign(design.value, catalog.value);
  if (issues.length) { message.warning(issues[0]); return; }
  const serial = generation;
  const snapshot = JSON.stringify(design.value);
  saving.value = true;
  try {
    await service.saveDraft({ reportId: draft.reportId, leaseId: held.id, expectedLock: draft.optimisticLock,
      expectedDefinitionVersion: draft.definitionVersion, name: draft.name, menuId: draft.menuId || null,
      design: JSON.parse(snapshot) as ReportPageDesign });
    if (serial !== generation || inactive) return;
    savedSnapshot.value = snapshot;
    const latest = await service.getDraft(draft.reportId);
    if (serial !== generation || inactive) return;
    if (latest.optimisticLock !== draft.optimisticLock + 1 || latest.definitionVersion !== draft.definitionVersion + 1)
      throw new Error('报表版本已变化');
    current.value = latest;
    message.success('报表设计已保存');
  } catch (cause) {
    if (serial === generation) { blocked.value = true; notifyApiErrorOnce(cause); }
  } finally { if (serial === generation) saving.value = false; }
}

// 预览只读取已保存版本，未保存的画布修改不会进入查询。
function closePreview() { previewGeneration += 1; previewOpen.value = false; previewPage.value = undefined; previewVersion.value = undefined; }
async function preview(datasetId?: string) {
  if (!current.value || !canPreview.value) return;
  const serial = ++previewGeneration;
  previewOpen.value = true; previewLoading.value = true; previewPage.value = undefined; previewDataset.value = undefined;
  try {
    const draft = await service.getDraft(current.value.reportId);
    const version: ReportVersion = { reportId: draft.reportId, expectedLock: draft.optimisticLock, expectedDefinitionVersion: draft.definitionVersion };
    const components = datasetId ? (draft.draft?.components || []).filter((item) => item.dataset === datasetId) : undefined;
    const page = datasetId && !components?.length ? await previewService.datasetPage(version, datasetId) : await previewService.page(version);
    if (serial !== previewGeneration) return;
    if (datasetId && !components?.length) previewDataset.value = datasetId;
    if (components?.length) {
      const ids = new Set(components.map((item) => item.id));
      const bound = new Set(components.flatMap((item) => Object.values(item.bindings)));
      const selected = page.components.filter((item) => ids.has(item.id));
      if (!selected.length) { closePreview(); message.warning('已保存草稿中该数据集没有可预览的组件，请先添加组件并保存'); return; }
      previewPage.value = { ...page, components: selected,
        parameters: page.parameters.filter((item) => item.required || bound.has(item.key)) };
    } else previewPage.value = page;
    previewVersion.value = version;
  } catch (cause) { if (serial === previewGeneration) { closePreview(); notifyApiErrorOnce(cause); } }
  finally { if (serial === previewGeneration) previewLoading.value = false; }
}
function queryPreview(component: string, parameters: Readonly<Record<string, string>>) {
  if (!previewVersion.value) return Promise.reject(new Error('草稿预览不可用'));
  return previewDataset.value ? previewService.datasetQuery(previewVersion.value, previewDataset.value, parameters)
    : previewService.query(previewVersion.value, component, parameters);
}

// 离开或切换报表时确认未保存内容，避免无意丢失设计。
function confirmLeave() {
  if (saving.value) return false;
  if (!current.value || JSON.stringify(design.value) === savedSnapshot.value) return true;
  return new Promise<boolean>((resolve) => Modal.confirm({ title: '放弃未保存的修改？',
    content: '离开后，本次尚未保存的报表设计将丢失。', okText: '放弃修改', cancelText: '继续编辑',
    onOk: () => resolve(true), onCancel: () => resolve(false) }));
}
onBeforeRouteLeave(confirmLeave);
onBeforeRouteUpdate((to, from) => to.query.reportId === from.query.reportId ? true : confirmLeave());
watch([reportId, context], () => { if (!inactive) void load(); }, { immediate: true, flush: 'sync' });
onDeactivated(() => {
  inactive = true; generation += 1;
  if (saving.value) unresolvedSave = true;
  saving.value = false; releaseLease(); closePreview();
  if (current.value) { readonly.value = true; blocked.value = true; }
});
onActivated(() => {
  if (!inactive) return;
  inactive = false;
  // 有未保存内容时保留画布；身份或范围变化时先清除旧上下文并重新授权。
  if (!current.value || loadedContext !== context.value || loadedReportId !== reportId.value
      || (!unresolvedSave && JSON.stringify(design.value) === savedSnapshot.value)) void load();
});
onBeforeUnmount(() => { inactive = true; generation += 1; releaseLease(); closePreview(); });
</script>

<template>
  <Page>
    <div class="report-designer-shell">
      <div class="report-designer-toolbar">
        <Button @click="router.push('/clob/V1/ReportDefinitionManagement')">返回报表管理</Button>
        <strong v-if="current">{{ current.name }}</strong>
        <Alert v-if="error" class="report-designer-notice" type="error" show-icon :message="error" />
        <Alert v-if="current && readonly && !blocked" class="report-designer-notice" type="warning" show-icon :message="readonlyNotice" />
        <Alert v-if="current && catalogUnavailable" class="report-designer-notice" type="info" show-icon message="无数据源目录权限，部分名称将显示为标识。" />
        <Alert v-if="blocked" class="report-designer-notice" type="warning" show-icon message="保存结果或租约需要重新核对，请保留内容并重新打开。" />
        <div v-if="current" class="report-designer-actions">
          <Button @click="designEditor?.openDesignPreview()">预览整张报表（示例数据）</Button>
          <Button v-if="canPreview" :disabled="saving" @click="preview()">预览已保存草稿</Button>
          <Button type="primary" :loading="saving" :disabled="readonly || blocked || imagePending" @click="save">保存设计</Button>
        </div>
      </div>
      <Spin :spinning="loading || saving">
        <template v-if="current">
          <ReportDesignEditor ref="designEditor" v-model="design" :catalog="catalog" :disabled="readonly || blocked || saving"
            :allow-saved-data-preview="canPreview" @image-pending="imagePending = $event"
            @preview-saved-dataset="preview" />
        </template>
      </Spin>
    </div>
    <Modal :open="previewOpen" title="已保存草稿预览" :footer="null" width="75rem" destroy-on-close @cancel="closePreview">
      <Spin :spinning="previewLoading"><ReportRuntimeView v-if="previewPage" :page="previewPage" :query="queryPreview" :context-key="context" /></Spin>
    </Modal>
  </Page>
</template>

<style scoped>
.report-designer-shell { padding: 0.75rem; }
.report-designer-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.625rem; padding: 0.5rem; border: 1px solid hsl(var(--border)); border-radius: 0.5rem; background: hsl(var(--card)); }
.report-designer-notice { flex: 1 1 13.75rem; padding: 0.25rem 0.625rem; }
.report-designer-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-left: auto; }
@media (max-width: 640px) { .report-designer-actions { margin-left: 0; } }
</style>
