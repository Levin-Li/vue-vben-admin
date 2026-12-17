<script lang="ts" setup>
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import type { QuickAddTarget } from '../../api/quick-partner-onboarding';

import { computed, ref } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { Button } from 'ant-design-vue';

import CrudPage from '../crud-page.vue';
import { createModeFields } from '../create-mode-fields';
import { useMineCreateAvailability } from '../use-mine-create-availability';
import { partnerCertificationActions } from './certification-actions';
import CertificationLogModal from './certification-log-modal.vue';
import {
  buildPartnerCertificationLog,
  buildPartnerCertificationLogAction,
} from './certification-log';
import { isLegalSubjectPickerLocked } from './legal-subject-edit-lock';
import LegalSubjectPicker from './legal-subject-picker.vue';
import QuickAdd from './quick-add.vue';
import SubjectInfoAction from './subject-info-action.vue';
import OwnershipRowAction from './ownership-row-action.vue';
import { ownershipFieldsReadOnlyOnEdit, ownershipSelectorFields, partnerOwnershipGroups } from './ownership-groups';
import OwnershipCreateSelector from './ownership-create-selector.vue';
import { supplierPartnerService } from '../../api/supplier-partner-service';
import { channelPartnerService } from '../../api/channel-partner-service';

const props = defineProps<{
  config: CrudPageConfig;
  quickTarget?: QuickAddTarget;
}>();
const ownershipFields = ownershipSelectorFields(partnerOwnershipGroups);
const userStore = useUserStore();
const { hasPermission } = useRbacAccess();
const { available: mineAvailable, refresh: refreshMine } = useMineCreateAvailability(
  () => Boolean(props.quickTarget) && hasPermission(buildApiMethodPermissions(props.config.apiService, 'createMine')),
  () => (props.quickTarget === 'SupplierPartner' ? supplierPartnerService : channelPartnerService).mineCreateAvailable(),
);
const requireTenant = computed(() => isPlatformUser(userStore.userInfo));
const mineMode = ref(false);
const logOpen = ref(false);
const logItems = ref<ReturnType<typeof buildPartnerCertificationLog>>([]);

// 普通建档只选择商务对接方；“新增我的”主体方由服务端确认。
async function openCreateMode(mine: boolean, openCreate: () => void) {
  if (mine) {
    await refreshMine();
    if (!mineAvailable.value) return;
  }
  mineMode.value = mine;
  openCreate();
}

// 两类伙伴页面保留独立配置，共用认证事件与日志的局部交互。
const pageConfig = computed<CrudPageConfig>(() => ({
  ...props.config,
  afterSave: async (context) => {
    try { return await props.config.afterSave?.(context); }
    finally { void refreshMine(); }
  },
  createButtonVisible: false,
  prepareAgentCreate(isListOperationVisible) {
    if (!(props.quickTarget &&
          isListOperationVisible(`${props.quickTarget}:createBusiness`) &&
          hasPermission(buildApiMethodPermissions(props.config.apiService, 'create')))) return false;
    mineMode.value = false;
    return true;
  },
  // 仅个人供应伙伴建档标明自身信息，保留其他模式的原有标题。
  createFormTitle:
    mineMode.value && props.quickTarget === 'SupplierPartner'
      ? '新增供应伙伴自身信息'
      : props.config.createFormTitle,
  createPath: () =>
    mineMode.value && props.quickTarget
      ? `/${props.quickTarget}/saveMy${props.quickTarget}`
      : String(props.config.createPath),
  fields: ownershipFieldsReadOnlyOnEdit(createModeFields(props.config.fields, mineMode.value), partnerOwnershipGroups),
  listOperations: [
    ...(props.config.listOperations || []),
    ...(props.quickTarget
      ? [
          {
            key: `${props.quickTarget}:createMine`,
            label: '新增我的',
            placement: 'left' as const,
          },
        ]
      : []),
    ...(props.quickTarget
      ? [
          {
            key: `${props.quickTarget}:createBusiness`,
            label: '新增',
            placement: 'left' as const,
          },
        ]
      : []),
  ],
  rowActions: [
    ...(props.config.rowActions || []),
    ...partnerCertificationActions,
    ...(props.config.apiService
      ? [
          buildPartnerCertificationLogAction(
            props.config.apiService,
            (logs) => {
              logItems.value = logs;
              logOpen.value = true;
            },
          ),
        ]
      : []),
  ],
}));
</script>

<template>
  <CrudPage :config="pageConfig">
    <template v-for="item in ownershipFields" :key="item.field" #[`form-field-${item.field}`]="{ formState, disabled }">
      <OwnershipCreateSelector :form-state="formState" :field="item.field" :org-field="item.orgField" :user-field="item.userField" :disabled="disabled" />
    </template>
    <template #row-actions="{ record, reload }">
      <OwnershipRowAction v-if="quickTarget" :record="record" :reload="reload"
        :service="quickTarget === 'SupplierPartner' ? supplierPartnerService : channelPartnerService"
        :resource="quickTarget" :label="quickTarget === 'SupplierPartner' ? '供应伙伴' : '渠道伙伴'"
        :descriptors="partnerOwnershipGroups" />
      <SubjectInfoAction
        v-if="quickTarget"
        :record="record"
        :reload="reload"
        :target="quickTarget"
      />
    </template>
    <template
      #toolbar-before-create="{ loadList, isListOperationVisible, openCreate }"
    >
      <QuickAdd
        v-if="quickTarget"
        :target="quickTarget"
        :load-list="loadList"
        :visible="isListOperationVisible(`${quickTarget}:quickAdd`)"
      />
      <Button
        v-if="
          quickTarget && mineAvailable &&
          isListOperationVisible(`${quickTarget}:createMine`) &&
          hasPermission(
            buildApiMethodPermissions(config.apiService, 'createMine'),
          )
        "
        type="primary"
        @click="openCreateMode(true, openCreate)"
        >新增我的</Button
      >
      <Button
        v-if="
          quickTarget &&
          isListOperationVisible(`${quickTarget}:createBusiness`) &&
          hasPermission(buildApiMethodPermissions(config.apiService, 'create'))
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
  </CrudPage>

  <!-- 流程日志固定按时间、操作人、状态迁移、非空备注展示。 -->
  <CertificationLogModal v-model:open="logOpen" :items="logItems" />
</template>
