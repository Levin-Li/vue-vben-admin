<script lang="ts" setup>
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { computed, ref } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import { isPlatformUser, isSuperAdminUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import {
  Button,
  Select,
} from 'ant-design-vue';

import { customerService } from '../../api/customer-service';
import { createModeFields } from '../create-mode-fields';
import { useMineCreateAvailability } from '../use-mine-create-availability';
import CrudPage from '../crud-page.vue';
import { partnerCertificationActions } from '../partner/certification-actions';
import CertificationLogModal from '../partner/certification-log-modal.vue';
import {
  buildPartnerCertificationLog,
  buildPartnerCertificationLogAction,
} from '../partner/certification-log';
import { isLegalSubjectPickerLocked } from '../partner/legal-subject-edit-lock';
import LegalSubjectPicker from '../partner/legal-subject-picker.vue';
import QuickAdd from '../partner/quick-add.vue';
import SubjectInfoAction from '../partner/subject-info-action.vue';
import OwnershipRowAction from '../partner/ownership-row-action.vue';
import { ownershipFieldsReadOnlyOnEdit, ownershipSelectorFields, partnerOwnershipGroups } from '../partner/ownership-groups';
import OwnershipCreateSelector from '../partner/ownership-create-selector.vue';
import ChannelPartnerPicker from './channel-partner-picker.vue';
import { customerPageCrudConfig } from './config';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const userStore = useUserStore();
const ownershipFields = ownershipSelectorFields(partnerOwnershipGroups);
const { hasPermission } = useRbacAccess();
const { available: mineAvailable, refresh: refreshMine } = useMineCreateAvailability(
  () => hasPermission(buildApiMethodPermissions(customerService, 'createMine')),
  () => customerService.mineCreateAvailable(),
);
const requireTenant = computed(() => isPlatformUser(userStore.userInfo));
const mineMode = ref(false);
const logOpen = ref(false);
const logItems = ref<ReturnType<typeof buildPartnerCertificationLog>>([]);

// 两种普通新增使用同一表单，但服务端写入的参与方不同。
async function openCreateMode(mine: boolean, openCreate: () => void) {
  if (mine) {
    await refreshMine();
    if (!mineAvailable.value) return;
  }
  mineMode.value = mine;
  openCreate();
}

// 客户复用伙伴认证事件与流程日志，普通编辑不直接提交状态。
const pageConfig = computed<CrudPageConfig>(() => ({
  ...customerPageCrudConfig,
  afterSave: async (context) => {
    try { return await customerPageCrudConfig.afterSave?.(context); }
    finally { void refreshMine(); }
  },
  createButtonVisible: false,
  prepareAgentCreate(isListOperationVisible) {
    if (!(isListOperationVisible('Customer:createBusiness') &&
          hasPermission(buildApiMethodPermissions(customerService, 'create')))) return false;
    mineMode.value = false;
    return true;
  },
  createPath: () =>
    mineMode.value ? '/Customer/saveMyCustomer' : '/Customer/saveCustomer',
  fields: ownershipFieldsReadOnlyOnEdit(createModeFields(customerPageCrudConfig.fields, mineMode.value,
    requireTenant.value && isSuperAdminUser(userStore.userInfo)), partnerOwnershipGroups),
  listOperations: [
    ...(customerPageCrudConfig.listOperations || []),
    { key: 'Customer:createMine', label: '新增我的', placement: 'left' },
    { key: 'Customer:createBusiness', label: '新增', placement: 'left' },
  ],
  rowActions: [
    ...(customerPageCrudConfig.rowActions || []),
    ...partnerCertificationActions,
    buildPartnerCertificationLogAction(customerService, (logs) => {
      logItems.value = logs;
      logOpen.value = true;
    }),
  ],
}));

function updateType(formState: Record<string, any>, type?: unknown) {
  formState.type = type;
  formState.channelPartnerId = undefined;
}
</script>

<template>
  <CrudPage :config="pageConfig">
    <template v-for="item in ownershipFields" :key="item.field" #[`form-field-${item.field}`]="{ formState, disabled }">
      <OwnershipCreateSelector :form-state="formState" :field="item.field" :org-field="item.orgField" :user-field="item.userField" :disabled="disabled" />
    </template>
    <template #row-actions="{ record, reload }">
      <OwnershipRowAction :record="record" :reload="reload" :service="customerService"
        resource="Customer" label="客户" :descriptors="partnerOwnershipGroups" />
      <SubjectInfoAction :record="record" :reload="reload" target="Customer" />
    </template>
    <template
      #toolbar-before-create="{ loadList, isListOperationVisible, openCreate }"
    >
      <QuickAdd
        target="Customer"
        :load-list="loadList"
        :visible="isListOperationVisible('customer:quickAdd')"
      />
      <Button
        v-if="
          mineAvailable && isListOperationVisible('Customer:createMine') &&
          hasPermission(
            buildApiMethodPermissions(customerService, 'createMine'),
          )
        "
        type="primary"
        @click="openCreateMode(true, openCreate)"
        >新增我的</Button
      >
      <Button
        v-if="
          isListOperationVisible('Customer:createBusiness') &&
          hasPermission(buildApiMethodPermissions(customerService, 'create'))
        "
        type="primary"
        @click="openCreateMode(false, openCreate)"
        >新增</Button
      >
    </template>
    <template
      #form-field-legalSubjectId="{ disabled, editingRecord, formState }"
    >
      <LegalSubjectPicker
        v-model="formState.legalSubjectId"
        :tenant-id="formState.tenantId"
        :require-tenant="requireTenant"
        :disabled="isLegalSubjectPickerLocked(disabled, editingRecord)"
      />
    </template>
    <template #form-field-type="{ disabled, formState }">
      <Select
        v-bind="selectViewport.select"
        :disabled="disabled"
        :options="[
          { label: '直接客户', value: 'DirectCustomer' },
          { label: '渠道客户', value: 'ChannelCustomer' },
        ]"
        :value="formState.type"
        class="w-full"
        @update:value="(value) => !disabled && updateType(formState, value)"
      />
    </template>
    <template #form-field-channelPartnerId="{ disabled, formState }">
      <ChannelPartnerPicker
        v-if="formState.type === 'ChannelCustomer'"
        v-model="formState.channelPartnerId"
        :disabled="disabled"
        :tenant-id="formState.tenantId"
        :require-tenant="requireTenant"
      />
      <span v-else class="customer-channel-field-hidden"></span>
    </template>
  </CrudPage>

  <!-- 客户认证日志按服务端记录的时间顺序展示。 -->
  <CertificationLogModal v-model:open="logOpen" :items="logItems" />
</template>

<style scoped>
/* 直接客户不展示渠道关系整行；字段仍保留在 CRUD 校验和提交配置中。 */
:deep(
  [data-crud-form-field='channelPartnerId']:has(.customer-channel-field-hidden)
) {
  display: none;
}
</style>
