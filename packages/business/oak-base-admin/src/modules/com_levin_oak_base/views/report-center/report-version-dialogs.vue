<script setup lang="ts">
import type { ReportDefinitionManagementService, ReportVersion } from '../../api/report-definition-management-service';
import type { ReportPreviewService, ReportPreviewVersion } from '../../api/report-preview-service';
import type { ReportReader, ReportRuntimePage, ReportRuntimeQuery } from '../report-view/report-runtime';
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { Modal, Spin } from 'ant-design-vue';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { ReportRuntimeService } from '../../api/report-runtime-service';
import { DesignVersionDialogs, formatVersionLabel, type DesignVersion } from '../design-versions';
import ReportRuntimeView from '../report-view/report-runtime-view.vue';

const props = defineProps<{
  service: ReportDefinitionManagementService;
  previewService: ReportPreviewService;
  previewEnabled: boolean;
}>();
const permission = usePermission();
const dialogs = ref<InstanceType<typeof DesignVersionDialogs>>();
const previewTime = ref('');
const page = shallowRef<ReportRuntimePage>();
const previewTarget = shallowRef<ReportPreviewVersion>();
const canPreview = computed(() => props.previewEnabled &&
  permission.canCall(props.previewService, 'page'));
let generation = 0;

function closePreview() {
  previewTarget.value = undefined;
  page.value = undefined;
}

function close() {
  generation++;
  dialogs.value?.close();
  closePreview();
}
onBeforeUnmount(close);

function previewOptions(target: ReportVersion, serial: number) {
  if (!canPreview.value) return {};
  return { preview: async ({ revision, recordedAt }: DesignVersion) => {
    if (!canPreview.value || generation !== serial) return;
    const selected = { ...target, historyRevision: revision };
    previewTime.value = formatVersionLabel(revision, recordedAt);
    previewTarget.value = selected;
    page.value = undefined;
    try {
      const result = await props.previewService.page(selected);
      if (previewTarget.value === selected && canPreview.value) page.value = result;
    } catch (error) {
      if (previewTarget.value !== selected) return;
      closePreview();
      notifyApiErrorOnce(error);
    }
  } };
}

// 每个查询只读取刚刚选中的正式版本。旧弹层关闭后不能用新版本继续旧请求。
function ensurePreview(target?: ReportPreviewVersion): asserts target is ReportPreviewVersion {
  if (!target || target !== previewTarget.value || !canPreview.value) throw Error('历史预览已关闭');
}
const query = computed<ReportRuntimeQuery>(() => {
  const target = previewTarget.value;
  return (id, parameters, selection) => {
    ensurePreview(target);
    return props.previewService.query(target, id, parameters, selection);
  };
});
const reader = computed<ReportReader | undefined>(() => {
  const target = previewTarget.value;
  if (!target) return;
  return {
    read(input, signal) {
      ensurePreview(target);
      if (input.exporting) throw Error('预览不支持导出');
      return props.previewService.previewSlice(target, undefined, input, signal);
    },
    cancel: id => new ReportRuntimeService(true).cancel(target.reportId, id),
  };
});

async function history(target: ReportVersion, rollback?: (version: DesignVersion) => Promise<void>) {
  close();
  const serial = generation;
  const versions = target.tenantId ? await props.service.history(target.reportId, target.tenantId)
    : await props.service.history(target.reportId);
  if (serial !== generation) return;
  dialogs.value?.history(versions, {
    ...previewOptions(target, serial),
    rollback: rollback && (async version => {
      if (serial !== generation || version.online) return;
      await rollback(version);
    }),
  });
}

async function pick(target: ReportVersion, purpose: 'base' | 'online') {
  close();
  const serial = generation;
  const source = purpose === 'base' ? 'designVersions' : 'onlineVersions';
  const versions = await props.service[source](target.reportId, target.tenantId);
  if (serial !== generation) return;
  const choose = purpose === 'base' ? 'pickBase' : 'pickOnline';
  const picked = await dialogs.value?.[choose](versions, previewOptions(target, serial));
  if (serial === generation && picked && (purpose === 'base' || !picked.online)) return picked;
}
defineExpose({
  close, history, pick,
  isOpen: () => !!previewTarget.value || !!dialogs.value?.isOpen(),
  changeNote: (initial: string, title: string, submit: (note: string) => Promise<void>) =>
    dialogs.value?.changeNote(initial, title, submit),
});
</script>

<template>
  <DesignVersionDialogs ref="dialogs" />
  <Modal :open="!!previewTarget" :title="`预览正式版本 ${previewTime}`"
    width="90%" :footer="null" destroy-on-close @cancel="closePreview">
    <Spin :spinning="!page">
      <ReportRuntimeView v-if="page && previewTarget" :target-tenant-id="previewTarget.tenantId"
        :page="page" :context-key="JSON.stringify(previewTarget)" :query="query" :reader="reader" />
    </Spin>
  </Modal>
</template>
