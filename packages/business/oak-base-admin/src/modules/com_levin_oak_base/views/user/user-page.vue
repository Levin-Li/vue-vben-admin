<script lang="ts" setup>
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type { UserOrgSelectorRecord } from '@levin/admin-framework/framework-commons/shared/user-org-selector-types';

import {
  computed,
  onBeforeUnmount,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';
import { useUserStore } from '@vben/runtime/stores';

import { rbacService, UserOrgSelector } from '@levin/admin-framework';
import { createPageRoleOptionsLoader } from '@levin/admin-framework/framework-commons/shared/config-helpers';
import {
  buildApiMethodPermissions,
  buildCrudOperationPermissions,
} from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import DataPermissionDialog from '@levin/admin-framework/framework-commons/shared/data-permission-dialog.vue';
import { Button, Input, message, Modal, Select } from 'ant-design-vue';

import { UserService, userService } from '../../api/user-service';
import { useAssignmentAccess } from '../../assignment-access';
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import { createDataPermissionSnapshot } from '../role/permission-snapshot';
import { createDataPermissionCallbacks, scopeFields } from '../../data-permission-adapter';
import CrudPage from '../crud-page.vue';
import { roleSources } from './role-sources';
import { usePageRolePermissionRecords } from '../load-role-permission-records';
import { getUserDataPermissionBadgeItems } from '../permission-action-counts';
import { useProfileAuthorizationEdit, userAuthorizationFields } from '../../profile-authorization-edit';
import { canInputResetPassword } from './password-reset-field-access';
import { canShowPasswordResetAction } from './password-reset-visibility';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

// 成员页切换组织时重建实例，复用用户操作但保留独立的查询与表单。
const props = defineProps<{ config: CrudPageConfig; simple?: boolean }>();
const selectViewport = useSelectViewport();

const emit = defineEmits<{ scopeChange: [] }>();
const pageKey = ref(0);
const currentUser = useUserStore();
const {
  records: permissionRoleRecords,
  refresh: refreshRolePermissionRecords,
} = usePageRolePermissionRecords(() => currentUser.userInfo);
const selectedOrg = ref<UserOrgSelectorRecord>();
const initialQuery = shallowRef<Record<string, unknown>>();
let observedQuery: Record<string, unknown> | undefined;
let stopQueryScopeWatch: (() => void) | undefined;
const selectedScope = computed(() =>
  selectedOrg.value?.tenantId
    ? { orgId: selectedOrg.value.id, tenantId: selectedOrg.value.tenantId }
    : undefined,
);
const scopedUserService = (props.simple ? props.config.apiService as UserService : undefined)
  ?? new UserService(() => selectedScope.value);
const profileEdit = useProfileAuthorizationEdit(scopedUserService, userAuthorizationFields);
const scopeKey = computed(() =>
  JSON.stringify([
    currentUser.userInfo?.id,
    selectedScope.value,
    pageKey.value,
  ]),
);
let scopeGeneration = 0;
const assignments = useAssignmentAccess(userService, ['roles', 'scope']);
const dialogOpen = ref(false);
const dataReadOnly = ref(false);
const roleReadOnly = ref(false);
const dataSnapshot = computed(() => {
  if (!dataReadOnly.value || !selectedRecord.value) return undefined;
  return {
    ...createDataPermissionSnapshot(selectedRecord.value, { tenant: {}, domain: {}, org: {} }),
    canInherit: true,
  };
});
const selectedRecord = ref<null | Record<string, any>>(null);
function dataPermissionCallbacks() {
  if (!selectedRecord.value) throw new Error('未选择用户');
  return createDataPermissionCallbacks(
    selectedRecord.value,
    'user',
    () => permissionRoleRecords.value,
    props.simple ? scopedUserService : undefined,
  );
}
const loadDataPermissionTarget = () => dataPermissionCallbacks().loadTarget();
const saveDataPermissionTarget = async (changes: Record<string, any>) => {
  if (dataReadOnly.value) throw new Error('当前数据权限仅可查看');
  await assignments.require('scope');
  if (!selectedRecord.value?.id || String(selectedRecord.value.id) !== changes.id)
    throw new Error('用户已变化，请重新选择');
  return dataPermissionCallbacks().saveTarget(changes);
};
const roleModalOpen = ref(false);
const roleSubmitting = ref(false);
const roleOptionsLoading = ref(false);
const roleRefreshLoading = ref(false);
const roleSearchKeyword = ref('');
const roleOptions = ref<Array<{ label: string; value: string }>>([]);
let loadPageRoleOptions = createPageRoleOptionsLoader();
let roleOptionsRequest = 0;
const roleFormState = reactive({
  id: '',
  roleList: [] as string[],
});
const roleTenant = ref<null | string>();
const sourcesOpen = ref(false);
const sources = computed(() => sourcesOpen.value
  ? roleSources(roleFormState.roleList, roleTenant.value, permissionRoleRecords.value)
  : []);
const passwordModalOpen = ref(false);
const passwordSubmitting = ref(false);
const passwordTarget = ref<null | { id: string; name: string }>(null);
const passwordFormState = reactive({
  newPassword: '',
  confirmPassword: '',
});

function hasRoleSnapshot(row: Record<string, any>) {
  return Array.isArray(row.roleList) || (Object.hasOwn(row, 'roleList') && row.roleList === null);
}

const userListConfig = computed(() => {
  const roleRecords = permissionRoleRecords.value;
  const member = props.simple;
  const listPermission = buildApiMethodPermissions(userService, 'list');
  const profile = props.config;
  const decorated = profileEdit.decorate(profile);
  return {
    ...decorated,
    // 编辑授权提示只用于已有目标，避免新增时将可填写字段误标成只读。
    fields: member ? decorated.fields.map((field) =>
      field.omitOnEdit && field.disabledOnEdit ? { ...field, help: undefined } : field,
    ) : decorated.fields,
    apiService: scopedUserService,
    initialQuery: member ? profile.initialQuery : initialQuery.value,
    rowActions: [
      ...(profile.rowActions || []),
      {
        handler: async (record: Record<string, any>) => {
          await openPasswordModal(record);
        },
        label: '重置密码',
        permission: buildApiMethodPermissions(userService, 'resetPassword'),
        reloadAfterAction: false,
        successMessage: false as const,
        visible: (record: Record<string, any>) =>
          canShowPasswordResetAction(currentUser.userInfo, record.id),
      },
      {
        handler: async (record: Record<string, any>) => {
          await openRoleModal(record);
        },
        label: '分配角色',
        rowLabel: member ? () => assignments.canOpen('roles') ? '角色分配' : '角色查看' : undefined,
        visible: (record: Record<string, any>) => member
          ? hasRoleSnapshot(record)
          : assignments.canOpen('roles'),
        permission: member ? listPermission : buildApiMethodPermissions(userService, 'assignRoles'),
        reloadAfterAction: false,
        successMessage: false as const,
      },
      {
        badgeItems: (record: Record<string, any>) =>
          getUserDataPermissionBadgeItems(record, roleRecords),
        handler: async (record: Record<string, any>) => {
          const readOnly = !!member && !assignments.canOpen('scope');
          if (readOnly && !scopeFields.some((key) => Array.isArray(record[key])))
            throw new Error('没有可查看的数据权限');
          if (!readOnly) await assignments.require('scope');
          dataReadOnly.value = readOnly;
          selectedRecord.value = record;
          dialogOpen.value = true;
        },
        label: '数据权限分配',
        rowLabel: member ? () => assignments.canOpen('scope') ? '数据权限分配' : '数据权限查看' : undefined,
        visible: (record: Record<string, any>) => assignments.canOpen('scope') ||
          (!!member && scopeFields.some((key) => Array.isArray(record[key]))),
        permission: member ? listPermission :
          profile.editPermission ||
          buildCrudOperationPermissions(profile, 'update'),
        reloadAfterAction: false,
        successMessage: false as const,
      },
    ],
  };
});

async function loadRoleOptions(keyword = '') {
  const generation = scopeGeneration;
  const request = ++roleOptionsRequest;
  roleOptionsLoading.value = true;

  try {
    const options = await loadPageRoleOptions(keyword);
    if (
      generation !== scopeGeneration ||
      request !== roleOptionsRequest ||
      !roleModalOpen.value
    )
      return;
    roleOptions.value = options.map((option) => ({
      label: String(option.label),
      value: String(option.value),
    }));
  } finally {
    if (generation === scopeGeneration && request === roleOptionsRequest)
      roleOptionsLoading.value = false;
  }
}

async function openRoleModal(record: Record<string, any>) {
  const generation = scopeGeneration;
  const readOnly = !!props.simple && !assignments.canOpen('roles');
  if (!readOnly) await assignments.require('roles');
  if (generation !== scopeGeneration) return;
  if (props.simple && !hasRoleSnapshot(record)) throw new Error('原角色列表不可见');
  roleReadOnly.value = readOnly;
  if (!Object.hasOwn(record, 'roleList')) throw new Error('原角色列表不可见，无法分配角色');
  loadPageRoleOptions = createPageRoleOptionsLoader();
  roleSearchKeyword.value = '';
  roleOptions.value = [];
  roleTenant.value = record.tenantId;
  sourcesOpen.value = false;
  roleFormState.id = String(record.id || '');
  roleFormState.roleList = Array.isArray(record.roleList)
    ? record.roleList.map(String)
    : [];
  roleModalOpen.value = true;
  if (!readOnly) await loadRoleOptions();
}

function searchRoleOptions(keyword: string) {
  roleSearchKeyword.value = keyword;
  void loadRoleOptions(keyword);
}

async function refreshRoleOptions() {
  if (roleRefreshLoading.value) return;
  roleRefreshLoading.value = true;
  loadPageRoleOptions = createPageRoleOptionsLoader();
  try {
    await loadRoleOptions(roleSearchKeyword.value);
  } finally {
    roleRefreshLoading.value = false;
  }
}

async function submitRoleForm() {
  if (roleReadOnly.value) return;
  const target = roleFormState.id;
  try {
    await assignments.require('roles');
  } catch {
    message.warning('分配权限已变化，请重新打开角色分配');
    return;
  }
  if (!roleModalOpen.value || target !== roleFormState.id || roleSubmitting.value) return;
  if (!roleFormState.id) {
    message.warning('用户ID不能为空');
    return;
  }

  roleSubmitting.value = true;
  const generation = scopeGeneration;

  try {
    await scopedUserService.assignRoles({
      id: roleFormState.id,
      roleList: roleFormState.roleList,
    });
    if (generation !== scopeGeneration) return;
    message.success('角色已分配');
    roleModalOpen.value = false;
    pageKey.value += 1;
  } finally {
    if (generation === scopeGeneration) roleSubmitting.value = false;
  }
}

let passwordOpenGeneration = 0;

function clearPasswordForm() {
  passwordOpenGeneration++;
  passwordModalOpen.value = false;
  passwordTarget.value = null;
  passwordFormState.newPassword = '';
  passwordFormState.confirmPassword = '';
}

async function openPasswordModal(record: Record<string, any>) {
  // 等待字段策略时范围或身份变化，不得使用过期结果打开弹窗。
  clearPasswordForm();
  const generation = scopeGeneration;
  const openGeneration = passwordOpenGeneration;
  try {
    const allowed = await canInputResetPassword(scopedUserService);
    if (
      generation !== scopeGeneration ||
      openGeneration !== passwordOpenGeneration
    )
      return;
    if (!allowed) {
      message.warning('没有重置密码字段权限');
      return;
    }
    passwordTarget.value = {
      id: String(record.id),
      name: String(record.name || record.loginName || record.id),
    };
    passwordModalOpen.value = true;
  } catch {
    if (
      generation === scopeGeneration &&
      openGeneration === passwordOpenGeneration
    )
      message.error('无法验证重置密码字段权限，请稍后重试');
  }
}

function cancelPasswordModal() {
  if (passwordSubmitting.value) return;
  if (passwordFormState.newPassword || passwordFormState.confirmPassword) {
    Modal.confirm({
      width: '26rem',
      title: '放弃未保存的密码？',
      onOk: clearPasswordForm,
    });
    return;
  }
  clearPasswordForm();
}

async function submitPasswordForm() {
  const target = passwordTarget.value;
  if (!target) return;
  if (
    passwordFormState.newPassword.length > 128 ||
    !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/.test(passwordFormState.newPassword)
  ) {
    message.warning('密码须为6至128位，并包含数字和大小写字母');
    return;
  }
  if (passwordFormState.newPassword !== passwordFormState.confirmPassword) {
    message.warning('两次输入的密码不一致');
    return;
  }

  // 只向专用接口发送目标 ID 和新密码；失败时保留草稿供用户修正。
  passwordSubmitting.value = true;
  const generation = scopeGeneration;
  try {
    let allowed: boolean;
    try {
      allowed = await canInputResetPassword(scopedUserService);
    } catch {
      if (generation === scopeGeneration)
        message.error('无法验证重置密码字段权限，请稍后重试');
      return;
    }
    if (generation !== scopeGeneration || passwordTarget.value !== target)
      return;
    if (!allowed) {
      message.warning('没有重置密码字段权限');
      return;
    }
    await scopedUserService.resetPassword({
      id: target.id,
      newPassword: passwordFormState.newPassword,
    });
    if (generation !== scopeGeneration) return;
    clearPasswordForm();
    message.success('密码已重置，目标用户须重新登录');
    pageKey.value += 1;
  } finally {
    if (generation === scopeGeneration) passwordSubmitting.value = false;
  }
}

function handleSaved() {
  void refreshRolePermissionRecords(true);
  pageKey.value += 1;
}

// 切换授权范围时关闭旧记录动作，保留当前查询条件供重新挂载的 CRUD 使用。
function changeOrganization(
  value: undefined | UserOrgSelectorRecord | UserOrgSelectorRecord[],
  query?: Record<string, unknown>,
) {
  const record = Array.isArray(value) ? value[0] : value;
  const tenantId = queryTenantId(query);
  if (
    record &&
    (record.kind !== 'org' ||
      !record.tenantId ||
      (tenantId && record.tenantId !== tenantId))
  ) {
    message.error('请选择当前查询租户下的已授权组织。');
    return;
  }
  if (
    query &&
    record?.id === selectedOrg.value?.id &&
    record?.tenantId === selectedOrg.value?.tenantId
  )
    return;

  scopeGeneration++;
  emit('scopeChange');
  selectedRecord.value = null;
  dialogOpen.value = false;
  roleModalOpen.value = false;
  roleSubmitting.value = false;
  roleOptionsLoading.value = false;
  roleOptions.value = [];
  clearPasswordForm();
  passwordSubmitting.value = false;

  stopQueryScopeWatch?.();
  observedQuery = undefined;
  initialQuery.value = query ? { ...query, orgId: record?.id } : undefined;
  selectedOrg.value = record;
  if (!query) pageKey.value += 1;
}

// 查询租户由公共查询表单管理；即使组织选择器折叠，仍监听该查询模型。
function queryTenantId(query?: Record<string, unknown>) {
  return typeof query?.tenantId === 'string' ? query.tenantId : undefined;
}

function observeQueryScope(query: Record<string, unknown>) {
  if (observedQuery !== query) {
    stopQueryScopeWatch?.();
    observedQuery = query;
    stopQueryScopeWatch = watch(
      () => queryTenantId(query),
      (tenantId) => {
        if (
          selectedOrg.value &&
          (tenantId !== selectedOrg.value.tenantId ||
            query.orgId !== selectedOrg.value.id)
        )
          changeOrganization(undefined, query);
      },
    );
  }
  return selectedOrg.value;
}

// 从授权接口获取候选，并用查询租户重建选择器以丢弃旧候选。
function loadAuthorizedOrganizations(query: Record<string, unknown>) {
  const tenantId = queryTenantId(query);
  return tenantId
    ? rbacService.fetchAuthorizedOrgTreeByTenant(tenantId)
    : rbacService.fetchAuthorizedOrgTree({ assembleTree: true });
}

watch(
  () => props.simple ? undefined : JSON.stringify(currentUser.userInfo),
  () => changeOrganization(undefined),
  { flush: 'sync' },
);
onBeforeUnmount(() => {
  scopeGeneration++;
  stopQueryScopeWatch?.();
  clearPasswordForm();
  roleModalOpen.value = false;
  selectedRecord.value = null;
});

watch(dialogOpen, (open) => {
  if (!open) {
    selectedRecord.value = null;
  }
});
</script>

<template>
  <CrudPage :key="scopeKey" :config="userListConfig">
    <template #search-field-orgId="{ disabled, searchState }">
      <slot v-if="simple" name="search-field-orgId" :disabled="disabled" :search-state="searchState" />
      <UserOrgSelector
        v-else
        :key="queryTenantId(searchState)"
        :model-value="observeQueryScope(searchState)"
        :disabled="disabled"
        :selectable-types="['org']"
        :multiple="false"
        value-mode="record"
        :load-org-tree="() => loadAuthorizedOrganizations(searchState)"
        all-label="全部组织"
        placeholder="请选择组织"
        class="w-full"
        @update:selected-records="
          !disabled && changeOrganization($event, searchState)
        "
      />
    </template>
  </CrudPage>

  <DataPermissionDialog
    v-if="selectedRecord"
    :key="selectedRecord.id"
    v-model:open="dialogOpen"
    :read-only="dataReadOnly"
    :preview-payload="dataSnapshot"
    read-only-message="当前数据权限仅可查看"
    :load-target="loadDataPermissionTarget"
    :reload-key="permissionRoleRecords"
    :save-target="saveDataPermissionTarget"
    @saved="handleSaved"
  />

  <Modal
    v-model:open="roleModalOpen"
    :confirm-loading="roleSubmitting"
    :mask-closable="false"
    :title="roleReadOnly ? '角色查看' : '分配角色'"
    :footer="roleReadOnly ? null : undefined"
    :width="designModalWidth('45rem')"
    @ok="submitRoleForm"
  >
    <div v-if="roleReadOnly">
      <div v-if="!roleFormState.roleList.length">未分配角色</div>
      <div v-for="role in roleSources(roleFormState.roleList, roleTenant, permissionRoleRecords)" :key="role.code">
        {{ role.name }}
      </div>
    </div>
    <div v-else class="flex items-start gap-2">
      <Select
        v-bind="selectViewport.select"
        v-model:value="roleFormState.roleList"
        allow-clear
        class="min-w-0 flex-1"
        :filter-option="false"
        mode="multiple"
        :not-found-content="roleOptionsLoading ? '加载中...' : undefined"
        :options="roleOptions"
        placeholder="请选择角色"
        :search-value="roleSearchKeyword"
        show-search
        @search="searchRoleOptions"
      />
      <Button
        aria-label="刷新角色"
        class="!w-8 shrink-0 !px-0"
        title="刷新角色"
        :loading="roleRefreshLoading"
        @click="refreshRoleOptions"
      >
        <IconifyIcon
          v-if="!roleRefreshLoading"
          class="size-4"
          icon="lucide:refresh-cw"
        />
      </Button>
    </div>
    <details v-if="roleReadOnly && roleModalOpen && roleFormState.roleList.length" class="mt-3 text-sm"
      @toggle="sourcesOpen = ($event.target as HTMLDetailsElement).open">
      <summary class="cursor-pointer">查看已选角色的权限来源</summary>
      <p class="text-muted-foreground">仅列出当前可见的角色声明，实际使用还受数据范围和机密等级限制。</p>
      <div class="max-h-56 overflow-auto">
        <details v-for="source in sources" :key="source.code">
          <summary class="cursor-pointer">{{ source.name }} · {{ source.scope }} · {{ source.permissions ? source.permissions.length + ' 项' : '权限未知' }}</summary>
          <div v-for="item in source.permissions" :key="item" class="break-all pl-4">{{ item }}</div>
        </details>
      </div>
    </details>
  </Modal>

  <Modal
    :open="passwordModalOpen"
    :confirm-loading="passwordSubmitting"
    :mask-closable="false"
    :title="`重置密码：${passwordTarget?.name || ''}`"
    :width="designModalWidth('30rem')"
    ok-text="重置密码"
    @cancel="cancelPasswordModal"
    @ok="submitPasswordForm"
  >
    <!-- 密码只保存在当前弹窗草稿中，关闭或成功后立即清空。 -->
    <div class="space-y-4">
      <div>
        <label class="mb-1 block" for="managed-user-new-password">新密码</label>
        <Input.Password
          id="managed-user-new-password"
          v-model:value="passwordFormState.newPassword"
          :maxlength="128"
          autocomplete="new-password"
          placeholder="至少6位，包含数字和大小写字母"
        />
      </div>
      <div>
        <label class="mb-1 block" for="confirm-password">确认密码</label>
        <Input.Password
          id="confirm-password"
          v-model:value="passwordFormState.confirmPassword"
          :maxlength="128"
          autocomplete="new-password"
        />
      </div>
    </div>
  </Modal>
</template>
