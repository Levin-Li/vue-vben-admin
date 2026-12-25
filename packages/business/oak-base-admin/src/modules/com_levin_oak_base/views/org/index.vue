<script lang="ts" setup>
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import { ref } from 'vue';
import { useUserStore } from '@vben/runtime/stores';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import type { UserOrgSelectorRecord } from '@levin/admin-framework/framework-commons/shared/user-org-selector-types';
import { message } from 'ant-design-vue';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { resolvePageDisplaySettingCode } from '@levin/admin-framework/framework-commons/shared/crud-page-display';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { userService } from '../../api/user-service';
import { memberPageCrudConfig } from '../member-management/config';
import OrgActions from '../org-structure/org-actions.vue';
import { useStructure } from '../org-structure/use-structure';
import { memberScope, parentCandidates } from '../org-structure/structure';
import { UserOrgSelector } from '@levin/admin-framework';
import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';

import CrudPage from '../crud-page.vue';
import { orgPageCrudConfig } from './config';
import { disableParentSubtree } from './parent-options';

const props = defineProps<{ flat?: boolean }>();
const permission = usePermission();
const structure = useStructure(() => permission.canCall(userService, 'list'));
let parent: { parentId: string; tenantId: string } | undefined;
const config: CrudPageConfig = {
  ...(props.flat ? structure.config : orgPageCrudConfig),
  autoQuickFill: false,
  prepareCreate: async () => {
    const defaults = parent;
    parent = undefined;
    return defaults;
  },
};
function addChild(row: Record<string, any>, openCreate: () => void) {
  const scope = memberScope(row);
  if (!scope) return;
  parent = { parentId: scope.orgId, tenantId: scope.tenantId };
  openCreate();
}

const memberForm = ref<{
  openCreate: () => Promise<void>;
  isFormOpen: () => boolean;
}>();
let target: ReturnType<typeof memberScope>;
const memberConfig: CrudPageConfig = {
  ...memberPageCrudConfig,
  pageDisplaySettingCode: resolvePageDisplaySettingCode(
    '/clob/V1/MemberManagement',
  ),
  tenantObject: true,
  allowQuery: false,
  allowEdit: false,
  allowRetrieve: false,
  allowDelete: false,
  prepareCreate: async () => target,
  afterSave: async () => {
    structure.refresh();
    return undefined;
  },
};
let opening = false;
async function addMember(row: Record<string, any>) {
  const scope = memberScope(row);
  if (
    !scope ||
    opening ||
    !memberForm.value ||
    memberForm.value.isFormOpen() ||
    !permission.canCall(userService, 'create')
  )
    return;
  opening = true;
  try {
    await permission.forMethod(
      userService,
      'create',
      memberConfig.dataAttrTargets?.create,
    );
    if (!memberForm.value || !permission.canCall(userService, 'create')) return;
    target = scope;
    await memberForm.value.openCreate();
  } catch {
    message.error('无法加载成员新增权限，请刷新后重试');
  } finally {
    opening = false;
  }
}

const actor = useUserStore();
async function loadParentFilter(tenantId?: string) {
  const nodes = tenantId
    ? await rbacService.fetchAuthorizedOrgTreeByTenant(tenantId)
    : await rbacService.fetchAuthorizedOrgTree({ assembleTree: true });
  return parentCandidates(nodes, tenantId);
}
function chooseParent(
  query: Record<string, any>,
  records: UserOrgSelectorRecord[],
) {
  const org = records[0];
  if (!org) {
    query.parentId = undefined;
    return;
  }
  if (
    org.kind !== 'org' ||
    !org.tenantId ||
    (query.tenantId && query.tenantId !== org.tenantId)
  ) {
    message.warning('请选择当前租户下的授权组织');
    return;
  }
  if (isPlatformUser(actor.userInfo)) query.tenantId = org.tenantId;
  query.parentId = org.id;
}

// 授权树保留原有范围，编辑时仅禁选当前组织及其后代。
async function loadParentOptions(tenantId?: string, currentId?: string) {
  const tree = tenantId
    ? await rbacService.fetchAuthorizedOrgTreeByTenant(tenantId)
    : await rbacService.fetchAuthorizedOrgTree();
  return disableParentSubtree(tree, currentId);
}
</script>

<template>
  <CrudPage :config="config">
    <template v-if="flat" #search-field-parentId="{ disabled, searchState }">
      <UserOrgSelector
        :key="searchState.tenantId"
        :model-value="searchState.parentId"
        :disabled="disabled"
        :selectable-types="['org']"
        :multiple="false"
        value-mode="id"
        load-on-initial-value
        :load-org-tree="() => loadParentFilter(searchState.tenantId)"
        placeholder="请选择上级组织"
        @update:selected-records="
          !disabled && chooseParent(searchState, $event)
        "
      />
    </template>
    <template #row-actions="{ record, canCreate, openCreate }">
      <OrgActions
        :record="record"
        :can-create="canCreate"
        @add="addMember"
        @child="addChild($event, openCreate)"
      />
    </template>
    <template #modals>
      <div v-if="permission.canCall(userService, 'create')" hidden>
        <DynamicCrudPage ref="memberForm" embedded :config="memberConfig" />
      </div>
    </template>
    <template #form-field-parentId="{ formState, editingRecord, disabled }">
      <UserOrgSelector
        :key="`${formState.tenantId || ''}:${editingRecord?.id || ''}`"
        :disabled="disabled"
        :max-select-count="1"
        :model-value="formState.parentId"
        :org-load-api="
          () => loadParentOptions(formState.tenantId, editingRecord?.id)
        "
        :selectable-types="['org']"
        load-on-initial-value
        placeholder="请选择上级组织"
        value-mode="id"
        @update:model-value="
          (value: unknown) => {
            if (!disabled)
              formState.parentId =
                typeof value === 'string' ? value : undefined;
          }
        "
      />
    </template>
  </CrudPage>
</template>
