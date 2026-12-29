<script lang="ts" setup>
import { ref } from 'vue';

import { useUserStore } from '@vben/runtime/stores';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import {
  isPlatformUser,
  isSuperAdminUser,
  isTenantAdminUser,
} from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Modal } from 'ant-design-vue';

import { workflowStaffService } from '../../api/workflow-staff-service';
import ApprovalArrangements from './approval-arrangements.vue';
import { userPageCrudConfig } from './config';
import UserPage from './user-page.vue';

const staffTarget = ref<string>();
const currentUser = useUserStore();

function mayViewArrangements(record: Record<string, any>) {
  const actor = currentUser.userInfo;
  if (!actor?.id || !record.id || String(actor.id) === String(record.id))
    return false;
  if (isPlatformUser(actor))
    return (
      !!record.tenantId &&
      (isSuperAdminUser(actor) ||
        actor.platformAdmin === true ||
        actor.isPlatformAdmin === true)
    );
  return isTenantAdminUser(actor);
}

const config = {
  ...userPageCrudConfig,
  rowActions: [
    ...(userPageCrudConfig.rowActions || []),
    {
      label: '审批安排',
      permission: buildApiMethodPermissions(workflowStaffService, 'employee'),
      visible: mayViewArrangements,
      handler: async (record: Record<string, any>) => {
        staffTarget.value = String(record.id);
      },
      reloadAfterAction: false,
      successMessage: false as const,
    },
  ],
};
</script>

<template>
  <UserPage :config="config" @scope-change="staffTarget = undefined" />
  <Modal
    width="32.5rem"
    :open="!!staffTarget"
    title="审批安排"
    :footer="null"
    @cancel="staffTarget = undefined"
  >
    <ApprovalArrangements
      v-if="staffTarget"
      :key="staffTarget"
      :employee-id="staffTarget"
    />
  </Modal>
</template>
