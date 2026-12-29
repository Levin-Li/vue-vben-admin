<script lang="ts" setup>
import type { ResourcePermissionChanges } from '@levin/admin-framework/framework-commons/shared/resource-permission-types';

import { computed, onMounted } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import DataPermissionDialog from '@levin/admin-framework/framework-commons/shared/data-permission-dialog.vue';
import ResourcePermissionDialog from '@levin/admin-framework/framework-commons/shared/resource-permission-dialog.vue';
import { canMutateCrudRecord } from '@levin/admin-framework/framework-commons/shared/crud-editable-access';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';

import { userService } from '../../api/user-service';
import { useAssignmentAccess } from '../../assignment-access';
import { roleService } from '../../api/role-service';
import { createDataPermissionCallbacks } from '../../data-permission-adapter';
import CrudPage from '../crud-page.vue';
import { isGeneratedReportMenuPath } from '../report-center/report-menu-permission';
import { rolePageCrudConfig, useRolePageConfig } from './config';
import OrgScopeCell from './org-scope-cell.vue';
import { createDataPermissionSnapshot, createResourcePermissionSnapshot } from './permission-snapshot';

const assignments = useAssignmentAccess(roleService, ['resources', 'scope']);
const userStore = useUserStore();
function isPublicRole(row: null | Record<string, any>) {
  return !isPlatformUser(userStore.userInfo) && row?.tenantId === null;
}
function canEdit(kind: 'resources' | 'scope', row: Record<string, any>) {
  return !isPublicRole(row) && canMutateCrudRecord(rolePageCrudConfig.fields, row, userStore.userInfo)
    && assignments.canOpen(kind);
}
const {
  config,
  resourceReadOnly,
  dataReadOnly,
  dataPermissionDialogOpen,
  handleSaved,
  loadScopeNames,
  pageKey,
  resourcePermissionDialogOpen,
  selectedDataPermissionRecord,
  selectedResourcePermissionRecord,
  scopeNames,
} = useRolePageConfig({
  canEdit,
  check: (kind) => assignments.require(kind),
});
const resourceSnapshot = computed(() => {
  const row = selectedResourcePermissionRecord.value;
  if (!resourceReadOnly.value || !row) return undefined;
  return createResourcePermissionSnapshot(row);
});
const dataSnapshot = computed(() => {
  const row = selectedDataPermissionRecord.value;
  if (!dataReadOnly.value || !row) return undefined;
  return createDataPermissionSnapshot(row, scopeNames.value);
});
onMounted(() => loadScopeNames(isPlatformUser(userStore.userInfo)));

// 目标定位留在角色页面，弹窗只通过回调取得归一化详情和提交变更。
function dataPermissionCallbacks() {
  if (!selectedDataPermissionRecord.value) throw new Error('未选择角色');
  return createDataPermissionCallbacks(
    selectedDataPermissionRecord.value,
    'role',
  );
}

const loadDataPermissionTarget = () => dataPermissionCallbacks().loadTarget();
const saveDataPermissionTarget = async (changes: Record<string, any>) => {
  await assignments.require('scope');
  if (dataReadOnly.value || !selectedDataPermissionRecord.value?.id ||
      !canEdit('scope', selectedDataPermissionRecord.value) ||
      String(selectedDataPermissionRecord.value.id) !== changes.id)
    throw new Error('角色只读或已变化，请重新选择');
  return dataPermissionCallbacks().saveTarget(changes);
};

async function loadResourcePermissionTarget() {
  const id = selectedResourcePermissionRecord.value?.id;
  if (!id) throw new Error('未选择角色');
  const detail = (await roleService.retrieve({ id })) as Record<string, any>;
  if (String(detail.id) !== String(id) || !Object.hasOwn(detail, 'permissionList'))
    throw new Error('原角色授权不可见，无法分配资源权限');
  return {
    code: detail.code,
    id: String(detail.id),
    name: String(detail.name || ''),
    optimisticLock: detail.optimisticLock,
    permissions: Array.isArray(detail.permissionList)
      ? detail.permissionList.map(String)
      : [],
  };
}

// 使用当前管理员可见的用户列表范围，只取分页总数，不枚举用户。
async function loadRoleImpact(code: string): Promise<number> {
  const page = (await userService.list({
    roleList: [code], pageIndex: 1, pageSize: 1, requireTotals: true,
  })) as { total?: number; totals?: number } | undefined;
  return page?.totals ?? page?.total ?? Number.NaN;
}

async function saveResourcePermissionTarget(
  changes: ResourcePermissionChanges,
) {
  await assignments.require('resources');
  if (resourceReadOnly.value || !selectedResourcePermissionRecord.value?.id ||
      !canEdit('resources', selectedResourcePermissionRecord.value) ||
      String(selectedResourcePermissionRecord.value.id) !== changes.id)
    throw new Error('角色只读或已变化，请重新选择');
  return roleService.update({
    autoForceUpdateField: false,
    forceUpdateFields: ['permissionList'],
    id: changes.id,
    ...(changes.optimisticLock === undefined
      ? {}
      : { optimisticLock: changes.optimisticLock }),
    permissionList: changes.permissions,
  });
}
</script>

<template>
  <div>
    <CrudPage :key="pageKey" :config="config">
      <template #table-cell-orgScopeList="{ record }">
        <OrgScopeCell :record="record" :names="scopeNames.org" />
      </template>
    </CrudPage>
    <ResourcePermissionDialog
      v-if="selectedResourcePermissionRecord"
      :key="selectedResourcePermissionRecord.id"
      v-model:open="resourcePermissionDialogOpen"
      :load-target="loadResourcePermissionTarget"
      :load-impact="loadRoleImpact"
      :save-target="saveResourcePermissionTarget"
      :read-only="resourceReadOnly"
      :read-only-message="isPublicRole(selectedResourcePermissionRecord) ? '平台公共角色，不可编辑' : '当前角色权限仅可查看'"
      :local-snapshot="resourceSnapshot"
      :auto-include-menu-ancestors="isGeneratedReportMenuPath"
      subject-label="角色"
      :title="resourceReadOnly ? '角色资源权限查看' : '角色资源权限分配'"
      @saved="handleSaved"
    />
    <DataPermissionDialog
      v-if="selectedDataPermissionRecord"
      :key="selectedDataPermissionRecord.id"
      v-model:open="dataPermissionDialogOpen"
      :load-target="loadDataPermissionTarget"
      :save-target="saveDataPermissionTarget"
      :read-only="dataReadOnly"
      :read-only-message="isPublicRole(selectedDataPermissionRecord) ? '平台公共角色，不可编辑' : '当前角色权限仅可查看'"
      :preview-payload="dataSnapshot"
      @saved="handleSaved"
    />
  </div>
</template>
