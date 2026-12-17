<script lang="ts" setup>
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { computed, ref, watch } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { modalLength } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { isSuperAdminUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Button, message, Modal } from 'ant-design-vue';

import { moduleUpdateCrudRecord } from './api-module';
import CrudPage from './crud-page.vue';
import {
  getSettingDisplayName,
  isSettingEditable,
  serializeSettingValueFromEditor,
} from './setting-for-tenant/setting-for-tenant';
import SettingHistoryDialog from './setting-history-dialog.vue';
import SettingValueContentField from './setting-value-content-field.vue';

type Row = Record<string, any>;

// 允许供应商等结构化设置复用同一个查看、编辑和刷新流程。
const props = defineProps<{
  /** 页面可将内容值编辑与记录自身 editable 标记分离。 */
  alwaysAllowValueEdit?: boolean;
  config: CrudPageConfig;
  forceJsonValueEditor?: boolean;
  historyBizType?: string;
  serializeValueContent?: (
    record: Record<string, any>,
    value: unknown,
  ) => unknown;
  valueAdapter?: {
    allowed: (record: Row, edit: boolean) => boolean;
    payload: (record: Row, value: unknown) => Row;
    prepare: (record: Row) => Row;
  };
}>();
const userStore = useUserStore();

const editValueModalOpen = ref(false);
const editValueRecord = ref<null | Record<string, any>>(null);
const editValueFormState = ref<Record<string, any>>({});
const editValueMode = ref<'edit' | 'view'>('edit');
const savingValue = ref(false);
const reloadList = ref<(() => Promise<void> | void) | null>(null);
const historyModalOpen = ref(false);
const historyTarget = ref<null | Record<string, any>>(null);
const historyReload = ref<(() => Promise<void> | void) | null>(null);

const editor = ref<InstanceType<typeof SettingValueContentField>>();
watch(
  () => userStore.userInfo?.id,
  () => {
    editValueModalOpen.value = false;
    editValueRecord.value = null;
    editValueFormState.value = {};
  },
);
const editValueReadonly = computed(() => editValueMode.value === 'view');
const canSaveEditValue = computed(
  () =>
    editValueMode.value === 'edit' &&
    editValueRecord.value &&
    canEditValue(editValueRecord.value) &&
    (!props.valueAdapter || editor.value?.ready),
);

const editValueTitle = computed(() => {
  if (!editValueRecord.value) return '';
  const name = props.valueAdapter
    ? editValueFormState.value.name
    : getSettingDisplayName(editValueRecord.value);
  const actionName = editValueReadonly.value ? '查看值' : '编辑值';

  return name ? `${actionName} - ${name}` : actionName;
});

const editValueModalBodyStyle = {
  maxHeight: 'calc(var(--admin-interface-viewport-height, 100vh) - 15rem)',
  overflowY: 'auto' as const,
};

function canEditValue(record: Record<string, any>) {
  if (props.valueAdapter) return props.valueAdapter.allowed(record, true);
  return (
    props.alwaysAllowValueEdit ||
    isSuperAdminUser(userStore.userInfo) ||
    isSettingEditable(record)
  );
}

function openPreviewValue(record: Record<string, any>) {
  if (props.valueAdapter && !props.valueAdapter.allowed(record, false)) return;
  editValueMode.value = 'view';
  editValueRecord.value = record;
  editValueFormState.value = props.valueAdapter?.prepare(record) ?? {
    ...record,
  };
  reloadList.value = null;
  editValueModalOpen.value = true;
}

function openEditValue(
  record: Record<string, any>,
  reload?: () => Promise<void> | void,
) {
  if (!canEditValue(record)) return;
  editValueMode.value = 'edit';
  editValueRecord.value = record;
  editValueFormState.value = props.valueAdapter?.prepare(record) ?? {
    ...record,
  };
  reloadList.value = reload || null;
  editValueModalOpen.value = true;
}

function openHistory(
  record: Record<string, any>,
  reload?: () => Promise<void> | void,
) {
  if (!props.historyBizType) return;
  historyTarget.value = record;
  historyReload.value = reload || null;
  historyModalOpen.value = true;
}

async function handleHistoryRestored() {
  await historyReload.value?.();
}

async function updateSettingValue(payload: Record<string, any>) {
  if (props.config.apiService?.update && !props.config.updatePath) {
    return props.config.apiService.update(payload);
  }

  return moduleUpdateCrudRecord(
    props.config.updatePath || `${props.config.apiBase}/update`,
    payload,
  );
}

async function saveEditValue() {
  const record = editValueRecord.value;

  if (!record) {
    return;
  }

  if (savingValue.value || !canSaveEditValue.value) {
    return;
  }

  savingValue.value = true;

  try {
    const payload: Record<string, any> = props.valueAdapter
      ? props.valueAdapter.payload(
          record,
          editValueFormState.value.valueContent,
        )
      : {
          autoForceUpdateField: false,
          id: record.id,
          forceUpdateFields: ['valueContent'],
          valueContent: props.serializeValueContent
            ? props.serializeValueContent(
                editValueFormState.value,
                editValueFormState.value.valueContent,
              )
            : serializeSettingValueFromEditor(
                editValueFormState.value,
                editValueFormState.value.valueContent,
              ),
        };

    if (record.optimisticLock !== undefined && record.optimisticLock !== null) {
      payload.optimisticLock = record.optimisticLock;
    }

    await updateSettingValue(payload);
    message.success('值更新成功');
    editValueModalOpen.value = false;
    await reloadList.value?.();
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    savingValue.value = false;
  }
}
</script>

<template>
  <CrudPage :config="config">
    <template
      v-for="slotName in Object.keys($slots).filter(
        (name) => !['value-header', 'value-options'].includes(name),
      )"
      :key="slotName"
      #[slotName]="slotProps"
    >
      <slot :name="slotName" v-bind="slotProps || {}"></slot>
    </template>
    <template #form-field-valueContent="{ formState }">
      <SettingValueContentField
        :force-json-when-editor-missing="forceJsonValueEditor"
        :form-state="formState"
      />
    </template>

    <template #row-actions="{ record, reload }">
      <Button
        v-if="!valueAdapter || valueAdapter.allowed(record, false)"
        size="small"
        type="link"
        @click="openPreviewValue(record)"
      >
        查看值
      </Button>
      <Button
        v-if="historyBizType"
        size="small"
        type="link"
        @click="openHistory(record, reload)"
      >
        恢复数据
      </Button>
      <Button
        v-if="canEditValue(record)"
        size="small"
        type="link"
        @click="openEditValue(record, reload)"
      >
        编辑值
      </Button>
    </template>
  </CrudPage>

  <SettingHistoryDialog
    v-if="historyTarget && historyBizType"
    v-model:open="historyModalOpen"
    :biz-data-id="historyTarget.id"
    :biz-type="historyBizType"
    :tenant-id="historyTarget.tenantId"
    :title="`恢复数据 · ${historyTarget.name || historyTarget.code || historyTarget.id}`"
    @restored="handleHistoryRestored"
  />

  <Modal
    v-model:open="editValueModalOpen"
    :body-style="editValueModalBodyStyle"
    :confirm-loading="savingValue"
    :footer="editValueReadonly ? null : undefined"
    :mask-closable="false"
    ok-text="保存"
    :ok-button-props="{ disabled: !canSaveEditValue }"
    :destroy-on-close="Boolean(valueAdapter)"
    :width="modalLength(config.modalWidth || 'min(82vw, 92.5rem)')"
    @ok="saveEditValue"
  >
    <template #title>
      <div class="flex items-center justify-between gap-4 pr-8">
        <span>{{ editValueTitle }}</span>
        <slot
          v-if="editValueRecord"
          name="value-header"
          :record="editValueRecord"
        ></slot>
      </div>
    </template>
    <div
      class="setting-edit-value-form"
      data-form-id="setting-value"
      data-form-name="设置内容值"
    >
      <slot
        v-if="editValueRecord"
        name="value-options"
        :record="editValueRecord"
        :state="editValueFormState"
        :readonly="editValueReadonly"
      ></slot>
      <div class="text-sm font-medium">值</div>
      <SettingValueContentField
        ref="editor"
        :disabled="editValueReadonly"
        :force-json-when-editor-missing="forceJsonValueEditor"
        :form-state="editValueFormState"
        inline
      />
    </div>
  </Modal>
</template>

<style scoped>
.setting-edit-value-form {
  display: grid;
  width: 100%;
  gap: 0.5rem;
}
</style>
