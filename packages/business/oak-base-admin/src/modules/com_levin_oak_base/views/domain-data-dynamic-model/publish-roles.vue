<script setup lang="ts">
import { ref, computed } from 'vue';
import { Alert, Button, Select } from 'ant-design-vue';
import { useUserStore } from '@vben/runtime/stores';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { useAssignmentAccess } from '../../assignment-access';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import ResourcePermissionDialog from '@levin/admin-framework/framework-commons/shared/resource-permission-dialog.vue';
import type { ResourcePermissionChanges } from '@levin/admin-framework/framework-commons/shared/resource-permission-types';
import { roleService } from '../../api/role-service';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
const props = defineProps<{ title: string; modelKey: string }>();
const permission = usePermission();
const assignments = useAssignmentAccess(roleService, ['resources']);
const user = useUserStore();
const allowed = computed(() =>
  permission.canCall(roleService, 'list') && assignments.canOpen('resources'),
);
type Role = {
  id: string;
  name: string;
  tenantId?: string;
  code: string;
  editable?: boolean;
  permissionList?: string[];
  optimisticLock?: number;
};
const roles = ref<Role[]>([]);
const selected = ref<string>();
const open = ref(false);
const loading = ref(false);
let request = 0;
function editable(role: Role) {
  return (
    role.editable !== false &&
    (isPlatformUser(user.userInfo) ||
      Boolean(role.tenantId && role.tenantId === user.userInfo?.tenantId))
  );
}
async function search(keyword = '') {
  if (!allowed.value) return;
  const seq = ++request;
  loading.value = true;
  try {
    const result = (await roleService.list({
      pageIndex: 1,
      pageSize: 50,
      enable: true,
      containsName: keyword || undefined,
    })) as { items: Role[] };
    if (seq === request) roles.value = (result.items || []).filter(editable);
  } catch (e) {
    notifyApiErrorOnce(e);
  } finally {
    if (seq === request) loading.value = false;
  }
}
async function loadTarget() {
  await assignments.require('resources');
  const row = (await roleService.retrieve({ id: selected.value })) as Role;
  if (
    !editable(row) ||
    !row.id ||
    row.id !== selected.value ||
    !Array.isArray(row.permissionList)
  )
    throw Error('角色权限信息不完整，请在角色管理中检查');
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    permissions: row.permissionList,
    optimisticLock: row.optimisticLock,
  };
}
async function saveTarget(changes: ResourcePermissionChanges) {
  await assignments.require('resources');
  if (!allowed.value || changes.id !== selected.value)
    throw Error('请重新选择角色');
  return roleService.update({
    id: changes.id,
    optimisticLock: changes.optimisticLock,
    forceUpdateFields: ['permissionList'],
    autoForceUpdateField: false,
    permissionList: changes.permissions,
  });
}
</script>
<template>
  <p>
    菜单位于“开发&amp;工具”。请选择角色，在资源权限里搜索“{{
      title
    }}”，勾选菜单及所需操作后保存。请核对已有权限。
  </p>
  <div v-if="allowed" class="my-3 flex flex-wrap gap-2">
    <Select
      v-bind="selectViewport.select"
      class="min-w-56 flex-1"
      placeholder="搜索可编辑的角色"
      show-search
      :filter-option="false"
      :loading="loading"
      v-model:value="selected"
      :options="roles.map((role) => ({ label: role.name, value: role.id }))"
      @search="search"
      @dropdown-visible-change="
        (v) => {
          if (v) search();
        }
      "
    />
    <Button type="primary" :disabled="!selected" @click="open = true"
      >分配权限</Button
    >
  </div>
  <Alert
    v-else
    type="info"
    message="请联系有角色管理权限的管理员分配菜单和操作权限。"
  />
  <ResourcePermissionDialog
    v-if="open"
    v-model:open="open"
    :load-target="loadTarget"
    :save-target="saveTarget"
    :auto-include-menu-ancestors="
      (path) => path === '/clob/V1/DataModelRecord/' + props.modelKey
    "
    subject-label="角色"
    :title="'分配权限 · ' + title"
  />
</template>
