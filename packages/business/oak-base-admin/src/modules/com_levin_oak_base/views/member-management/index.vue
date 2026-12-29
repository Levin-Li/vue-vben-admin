<script setup lang="ts">
import type { UserOrgSelectorRecord } from '@levin/admin-framework/framework-commons/shared/user-org-selector-types';
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import {
  computed,
  onActivated,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { useUserStore } from '@vben/runtime/stores';
import { rbacService, UserOrgSelector } from '@levin/admin-framework';
import { message } from 'ant-design-vue';
import { UserService } from '../../api/user-service';
import UserPage from '../user/user-page.vue';
import { takeMemberFilter } from '../org-structure/member-navigation';
import { memberPageCrudConfig } from './config';

type Query = Record<string, any>;
const actor = useUserStore();
const selected = shallowRef<UserOrgSelectorRecord>();
const initialQuery = shallowRef<Query>();
const revision = ref(0);
let observed: Query | undefined;
let stop: undefined | (() => void);

// 每次切换都给新列表绑定不可变范围，旧请求和旧表单不能沿用新组织。
function selectOrg(org?: UserOrgSelectorRecord, query?: Query) {
  if (
    org &&
    (org.kind !== 'org' ||
      !org.id ||
      !org.tenantId ||
      (query?.tenantId && org.tenantId !== query.tenantId))
  ) {
    message.warning('请选择当前租户下的授权组织');
    return;
  }
  stop?.();
  observed = undefined;
  selected.value = org;
  initialQuery.value = org
    ? { ...query, tenantId: org.tenantId, orgId: org.id }
    : query
      ? { ...query, orgId: undefined }
      : undefined;
  revision.value++;
}
function receiveFilter() {
  const org = takeMemberFilter();
  if (org) selectOrg(org);
}
receiveFilter();
onActivated(receiveFilter);
onBeforeUnmount(() => stop?.());
watch(
  [() => actor.userInfo?.id, () => actor.userInfo?.tenantId],
  () => selectOrg(),
  { flush: 'sync' },
);

const config = computed<CrudPageConfig>(() => {
  const org = selected.value;
  const scope = org?.tenantId
    ? { tenantId: org.tenantId, orgId: org.id }
    : undefined;
  return {
    ...memberPageCrudConfig,
    apiService: new UserService(() => scope),
    initialQuery: initialQuery.value,

    prepareCreate: async () => scope,
  };
});

// 公共列表挂载时已复制初始条件，随后释放预填，避免点击重置又带回上次组织。
function consumeInitialQuery() {
  initialQuery.value = undefined;
}
function observe(query: Query) {
  if (observed !== query) {
    stop?.();
    observed = query;
    stop = watch([() => query.tenantId, () => query.orgId], ([tenant, id]) => {
      if (
        selected.value &&
        (tenant !== selected.value.tenantId || id !== selected.value.id)
      )
        selectOrg(undefined, query);
    });
  }
  return selected.value;
}
function change(records: UserOrgSelectorRecord[], query: Query) {
  const org = records[0];
  if (
    org?.id === selected.value?.id &&
    org?.tenantId === selected.value?.tenantId
  )
    return;
  selectOrg(org, query);
}
function loadOrgs(tenantId?: string) {
  return tenantId
    ? rbacService.fetchAuthorizedOrgTreeByTenant(tenantId)
    : rbacService.fetchAuthorizedOrgTree({ assembleTree: true });
}
</script>

<template>
  <UserPage :key="revision" simple :config="config" @vue:mounted="consumeInitialQuery">
    <template #search-field-orgId="{ disabled, searchState }">
      <UserOrgSelector
        :key="searchState.tenantId"
        :model-value="observe(searchState)"
        :disabled="disabled"
        :selectable-types="['org']"
        :multiple="false"
        value-mode="record"
        :load-org-tree="() => loadOrgs(searchState.tenantId)"
        placeholder="选择所属组织"
        class="w-full"
        @update:selected-records="!disabled && change($event, searchState)"
      />
    </template>
  </UserPage>
</template>
