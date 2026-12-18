<script setup lang="ts">
import type { Relation, Row } from './relations';
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { Select, Button } from 'ant-design-vue';
import { useUserStore } from '@vben/runtime/stores';
import UserOrgSelector from '@levin/admin-framework/framework-commons/shared/user-org-selector.vue';
import {
  getCrudUserLoadApi,
  getCrudUserSearchApi,
} from '@levin/admin-framework/framework-commons/shared/crud-user-selector';
import { OAK_BASE_API_MODULE } from '../../api-module';
import {
  actorValues,
  candidateFilter,
  dependencies,
  ids,
  isPeople,
} from './relations';
import {
  flatten,
  organizations,
  labelOf,
  pageOf,
  personField,
  readLabels,
} from './relation-data';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
const props = defineProps<{
  link: Relation;
  state: Row;
  value: unknown;
  disabled?: boolean;
  query?: boolean;
  refreshVersion?: number;
}>();
const emit = defineEmits<{ select: [value: string | null] }>();
const store = useUserStore();
const emptyTypes: string[] = [];
const user = computed(() => (store.userInfo || {}) as Row);
const tenant = computed(() => String(props.state.tenantId || '') || undefined);
const people = computed(() => isPeople(props.link.target));
const mixed = computed(() => props.link.target === 'BOTH');
const multiple = computed(() => !props.query && !!props.link.multiple);
const selected = computed(() => ids(props.value));
const value = computed(() =>
  multiple.value ? selected.value : selected.value[0],
);
const org = ref<Row>({});
const actor = computed(() => actorValues(user.value, org.value));
const filter = computed(() =>
  candidateFilter(props.link.rule, props.state, actor.value),
);
const context = computed(() =>
  JSON.stringify([
    tenant.value,
    props.link,
    actor.value.id,
    user.value.orgId,
    user.value.tenantId,
    dependencies(props.link.rule).map((k) => props.state[k]),
  ]),
);
const revision = ref(0);
const orgChoices = computed<Array<'user' | 'org'>>(() =>
  mixed.value
    ? ['user', 'org']
    : [props.link.target === 'USER' ? 'user' : 'org'],
);
const candidates = ref<{ label: string; value: string }[]>([]);
const labels = ref(new Map<string, string>());
const keyword = ref('');
const error = ref('');
const busy = ref(false);
const more = ref(false);
let generation = 0,
  page = 1;
const options = computed(() => [
  ...candidates.value,
  ...selected.value
    .filter((id) => !candidates.value.some((o) => o.value === id))
    .map((id) => ({
      label: labels.value.get(id) || '原选项暂不可见',
      value: id,
      disabled: true,
    })),
]);
let timer: ReturnType<typeof setTimeout> | undefined;
async function load() {
  if (busy.value || people.value || props.disabled || filter.value.missing)
    return;
  const stamp = generation;
  busy.value = true;
  error.value = '';
  try {
    for (let i = 0; i < 5; i++) {
      const result = await pageOf(props.link, page, keyword.value);
      if (stamp !== generation) return;
      page++;
      more.value = result.more;
      const rows = result.items.filter(
        (row) =>
          row.id != null &&
          row.enable !== false &&
          filter.value.match(row) &&
          labelOf(row, props.link)
            .toLowerCase()
            .includes(keyword.value.toLowerCase()) &&
          labelOf(row, props.link),
      );
      candidates.value.push(
        ...rows.map((row) => ({
          label: labelOf(row, props.link),
          value: String(row.id),
        })),
      );
      if (!result.more || rows.length) break;
    }
  } catch {
    if (stamp === generation)
      error.value = '关联数据加载失败，请检查查看权限或重试';
  } finally {
    if (stamp === generation) busy.value = false;
  }
}
function reset() {
  generation++;
  clearTimeout(timer);
  busy.value = false;
  page = 1;
  more.value = false;
  candidates.value = [];
  error.value = '';
}
function scrollMore(event: Event) {
  const el = event.target as HTMLElement;
  if (more.value && el.scrollTop + el.clientHeight >= el.scrollHeight - 16)
    void load();
}
function search(text: string) {
  reset();
  keyword.value = text.trim();
  timer = setTimeout(load, 250);
}
watch(
  () => [user.value.id, user.value.orgId, user.value.tenantId],
  async (_, __, onCleanup) => {
    let stale = false;
    onCleanup(() => {
      stale = true;
    });
    org.value = (user.value.org || {}) as Row;
    if (
      user.value.orgId &&
      /orgType|orgCategory/.test(JSON.stringify(props.link.rule) || '')
    ) {
      try {
        const rows = await organizations();
        if (!stale)
          org.value =
            flatten(rows).find(
              (row) => String(row.id) === String(user.value.orgId),
            ) || {};
      } catch {
        if (!stale) org.value = {};
      }
    }
  },
  { immediate: true },
);
// 保存失败仅使候选失效。已选值仍保留在草稿中，未返回的选项保持禁用。
watch(() => props.refreshVersion, () => {
  const wasLoaded = busy.value || page > 1;
  reset();
  revision.value++;
  keyword.value = '';
  if (wasLoaded || selected.value.length) void load();
}, { flush: 'post' });
watch(context, (next, prior) => {
  revision.value++;
  reset();
  keyword.value = '';
  if (prior && next !== prior && !props.disabled && props.value != null)
    emit('select', null);
});
watch(
  [context, selected],
  async (_, __, cleanup) => {
    let stale = false;
    cleanup(() => {
      stale = true;
    });
    labels.value = new Map();
    if (!selected.value.length) return;
    try {
      const result = await readLabels(props.link, selected.value, tenant.value);
      if (!stale) labels.value = result;
    } catch {
      if (!stale) error.value = '原选项暂不可见';
    }
  },
  { immediate: true },
);
onBeforeUnmount(reset);
const settings = computed(() => ({
  ...(props.link.userTypes?.length ? { inType: props.link.userTypes } : {}),
  ...(props.link.userCategories?.length
    ? { inCategory: props.link.userCategories }
    : {}),
}));
function filterUsers(rows: Row[], orgId: string) {
  return rows.filter(
    (row) =>
      row.enable !== false &&
      (!props.link.userCategories?.length ||
        tenant.value ||
        props.link.userCategories.includes(String(row.category))) &&
      (!row.orgId || String(row.orgId) === orgId) &&
      filter.value.match({ ...row, orgId }),
  );
}
async function loadOrgs() {
  function visit(rows: Row[]): Row[] {
    return rows.map((row) => ({
      ...row,
      disabled:
        row.disabled === true ||
        row.enable === false ||
        !filter.value.match(row),
      children: Array.isArray(row.children) ? visit(row.children) : [],
    }));
  }
  return visit(await organizations(tenant.value));
}
const loadUsers = computed(() => {
  const fetch = getCrudUserLoadApi(
    personField,
    OAK_BASE_API_MODULE,
    tenant.value,
    settings.value,
  );
  return async (ctx: Parameters<typeof fetch>[0]) =>
    filterUsers(await fetch(ctx), ctx.orgId);
});
const searchUsers = computed(() => {
  const fetch = getCrudUserSearchApi(
    personField,
    OAK_BASE_API_MODULE,
    tenant.value,
    settings.value,
  );
  return async (ctx: { keyword: string; orgId: string }) =>
    filterUsers(await fetch!(ctx), ctx.orgId);
});
const records = computed(() =>
  selected.value.map((key) => ({
    id: mixed.value ? key.slice(key.indexOf(':') + 1) : key,
    kind: (mixed.value
      ? key.split(':')[0]
      : props.link.target.toLowerCase()) as 'org' | 'user',
    name: labels.value.get(key) || '原选项暂不可见',
  })),
);
function update(raw: unknown) {
  if (props.disabled || filter.value.missing) return;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (list.length > 100) {
    error.value = '最多选择100项';
    return;
  }
  emit(
    'select',
    list
      .map((item) =>
        typeof item === 'object'
          ? (mixed.value ? item.kind + ':' : '') + item.id
          : String(item),
      )
      .join(',') || null,
  );
}
</script>
<template>
  <div class="w-full min-w-0">
    <UserOrgSelector
      v-if="people"
      :key="revision"
      :model-value="multiple ? records : records[0]"
      value-mode="record"
      :selectable-types="orgChoices"
      :multiple="multiple"
      :max-select-count="multiple ? 100 : 1"
      :disabled="disabled || !!filter.missing"
      :load-org-tree="loadOrgs"
      :load-users="loadUsers"
      :user-search-api="searchUsers"
      :org-types="link.orgTypes || emptyTypes"
      :org-categories="link.orgCategories || emptyTypes"
      :user-types="tenant ? emptyTypes : link.userTypes || emptyTypes"
      :only-show-type-match-node="true"
      @update:model-value="update"
    />
    <Select
      v-bind="selectViewport.select"
      v-else
      :key="revision"
      class="w-full"
      show-search
      allow-clear
      :mode="multiple ? 'multiple' : undefined"
      :disabled="disabled || !!filter.missing"
      :loading="busy"
      :options="options"
      :value="value"
      :filter-option="false"
      placeholder="搜索并选择"
      @search="search"
      @dropdown-visible-change="
        (open) => {
          if (open && page === 1) load();
        }
      "
      @change="update"
      @popup-scroll="scrollMore"
    />
    <Button
      v-if="more || (!people && error)"
      type="link"
      :loading="busy"
      @click="load"
      >{{ error ? '重试' : '加载更多' }}</Button
    >
    <div v-if="filter.missing || error" class="text-sm">
      {{ filter.missing || error }}
    </div>
  </div>
</template>
