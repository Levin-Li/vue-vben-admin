<script lang="ts" setup>
import type {
  PermissionTreeNode,
  RbacMenuNode,
  RbacModuleNode,
} from './data-permission-types';
import type {
  ResourcePermissionLoadedTarget,
  ResourcePermissionLoadTarget,
  ResourcePermissionSaveTarget,
} from './resource-permission-types';

import { computed, ref, shallowRef, watch } from 'vue';

import { Alert, Button, message, Modal, Spin } from 'ant-design-vue';

import { rbacService } from '../app/api/rbac-service';
import { parseApiScopedGrant } from './api-scoped-grant';
import {
  collectKnownPermissionTreeValues,
  collectKnownPermissionValues,
  collectPermissionValues,
  mergeUnmappedPermissions,
  splitMappedAndUnmappedPermissions,
} from './data-permission-transform';
import { staleMenuLabels } from './menu-dependency-audit';
import ResourcePermissionTreeEditor from './resource-permission-tree-editor.vue';

const props = withDefaults(
  defineProps<{
    loadTarget: ResourcePermissionLoadTarget;
    loadImpact?: (code: string) => Promise<number>;
    open: boolean;
    saveTarget: ResourcePermissionSaveTarget;
    autoIncludeMenuAncestors?: (menuPath: string) => boolean;
    readOnly?: boolean;
    readOnlyMessage?: string;
    localSnapshot?: {
      code?: string;
      id: string;
      name: string;
      permissions?: string[];
    };
    subjectLabel?: string;
    title?: string;
  }>(),
  {
    subjectLabel: '主体',
    title: '资源权限分配',
  },
);

const emit = defineEmits<{
  saved: [];
  'update:open': [boolean];
}>();

const detail = ref<null | ResourcePermissionLoadedTarget>(null);
const errorMessage = ref('');
const loading = ref(false);
const modules = shallowRef<RbacModuleNode[]>([]);
const menuTree = shallowRef<RbacMenuNode[]>([]);
const permissionTree = shallowRef<PermissionTreeNode[]>([]);
const staleMenus = computed(() => staleMenuLabels(permissionTree.value));
const saving = ref(false);
const selectedPermissions = ref<string[]>([]);
const unmappedPermissions = ref<string[]>([]);

let generation = 0;
const impact = ref('');
const counting = ref(false);
const baseline = shallowRef(new Set<string>());
const changes = computed(() => {
  const before = baseline.value;
  const after = new Set(mergeUnmappedPermissions(
    collectPermissionValues(selectedPermissions.value), unmappedPermissions.value,
  ));
  return {
    added: [...after].filter(item => !before.has(item)),
    removed: [...before].filter(item => !after.has(item)),
  };
});

async function previewImpact() {
  const code = detail.value?.code;
  if (!code || !props.loadImpact || counting.value) return;
  const current = generation;
  counting.value = true;
  try {
    const count = await props.loadImpact(code);
    if (current === generation) impact.value = Number.isSafeInteger(count) && count >= 0
      ? `当前可见范围内直接关联 ${count} 人` : '关联人数未知';
  } catch {
    if (current === generation) impact.value = '关联人数未知';
  } finally {
    if (current === generation) counting.value = false;
  }
}

const summaryText = computed(() => {
  if (!detail.value) {
    return '';
  }

  return [detail.value.name, detail.value.code].filter(Boolean).join(' / ');
});

const dialogTitle = computed(() => props.readOnly && detail.value?.name ? `${props.title}（${detail.value.name}）` : props.title);

const saveDisabled = computed(
  () => loading.value || saving.value || !detail.value?.id,
);

const knownPermissionValues = computed(() => {
  const treeValues = collectKnownPermissionTreeValues(permissionTree.value);
  return treeValues.size > 0
    ? treeValues
    : collectKnownPermissionValues(modules.value);
});

function closeDialog() {
  emit('update:open', false);
}

async function loadData() {
  if (!props.open) {
    return;
  }

  const current = ++generation;
  detail.value = null;
  baseline.value = new Set();
  impact.value = '';
  counting.value = false;
  selectedPermissions.value = [];
  unmappedPermissions.value = [];
  permissionTree.value = [];
  modules.value = [];
  menuTree.value = [];
  loading.value = true;
  errorMessage.value = '';

  try {
    const snapshot = props.readOnly ? props.localSnapshot : undefined;
    if (snapshot && snapshot.permissions === undefined)
      errorMessage.value = '列表未返回资源权限数据，无法判断该角色的权限。';
    const [detailResp, permissionTreeResp, menuTreeResp] =
      await Promise.all([
        snapshot
          ? Promise.resolve({ ...snapshot, permissions: snapshot.permissions || [] })
          : props.loadTarget(),
        rbacService.fetchAuthorizedPermissionTree(),
        rbacService.getAuthorizedMenuList(),
      ]);

    if (current !== generation) return;
    // 现行权限树已携带操作及元数据。旧服务返回空树时才需要模块目录。
    const modulesResp = permissionTreeResp?.length ? [] : await rbacService.fetchAuthorizedResourceModules();
    if (current !== generation) return;
    detail.value = detailResp;
    permissionTree.value = (permissionTreeResp || []) as PermissionTreeNode[];
    modules.value = (modulesResp || []) as RbacModuleNode[];
    menuTree.value = (menuTreeResp || []) as RbacMenuNode[];

    const permissionState = splitMappedAndUnmappedPermissions(
      detailResp.permissions || [],
      modules.value,
      permissionTree.value,
    );
    // 同时存在普通和复合条款时，按相同的保存语义比较，避免误报移除。
    baseline.value = new Set(mergeUnmappedPermissions(
      collectPermissionValues(permissionState.mapped), permissionState.unmapped,
    ));
    selectedPermissions.value = permissionState.mapped;
    unmappedPermissions.value = permissionState.unmapped;
  } catch (error) {
    if (current !== generation) return;
    console.error(error);
    errorMessage.value = '加载资源权限信息失败，请稍后重试。';
  } finally {
    if (current === generation) loading.value = false;
  }
}

async function handleSave() {
  if (props.readOnly || saveDisabled.value || !detail.value?.id) {
    return;
  }

  const selected = collectPermissionValues(selectedPermissions.value);
  const invalidPermissions = selected.filter((permission) => {
    if (!permission) return true;
    if (knownPermissionValues.value.has(permission)) return false;
    try {
      const grant = parseApiScopedGrant(permission);
      return !grant || !knownPermissionValues.value.has(grant.operation);
    } catch {
      return true;
    }
  });

  if (invalidPermissions.length > 0) {
    errorMessage.value = `存在无效权限表达式，未提交保存：${invalidPermissions.join('、')}`;
    return;
  }

  saving.value = true;

  try {
    // 历史未知许可只原样保留，当前界面不得在加载和保存之间静默抹除。
    const permissions = mergeUnmappedPermissions(
      selected,
      unmappedPermissions.value,
    );
    const changes = {
      id: detail.value.id,
      permissions,
      ...(detail.value.optimisticLock === undefined
        ? {}
        : { optimisticLock: detail.value.optimisticLock }),
    };
    await props.saveTarget(changes);
    message.success('资源权限保存成功');
    emit('saved');
    closeDialog();
  } finally {
    saving.value = false;
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      void loadData();
    } else {
      generation++;
    }
  },
  {
    immediate: true,
  },
);
</script>

<template>
  <Modal
    :confirm-loading="saving"
    :mask-closable="false"
    :ok-button-props="{ disabled: saveDisabled }"
    :open="open"
    :title="dialogTitle"
    :style="{ maxWidth: 'none', paddingBottom: 0 }"
    width="min(calc(var(--admin-interface-viewport-width, 100vw) - 2rem), max(67.5rem, calc(var(--admin-interface-viewport-width, 100vw) * 0.85)))"
    destroy-on-close
    @cancel="closeDialog"
    @ok="handleSave"
  >
    <template v-if="readOnly" #footer>
      <Button @click="closeDialog">取消</Button>
    </template>
    <Alert v-if="staleMenus.length" class="mb-4" type="warning" show-icon
      :message="'以下菜单的读取依赖未同步或当前账号无法转授，请先核对页面路由：' + staleMenus.slice(0, 8).join('、') + (staleMenus.length > 8 ? '等' : '')" />
    <Alert v-if="readOnly" class="mb-4" :message="readOnlyMessage || '平台公共角色，不可编辑'" show-icon type="info" />
    <div
      class="space-y-4 overflow-y-auto pr-2"
      style="max-height: calc(var(--admin-interface-viewport-height, 100vh) - 13.75rem)"
    >
      <div class="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
        {{ summaryText || `正在加载${subjectLabel}信息...` }}
      </div>

      <div v-if="detail && !readOnly" class="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <span>权限来源为当前{{ subjectLabel }}的直接授权</span>
        <Button v-if="loadImpact && detail.code" data-test="impact" size="small"
          :loading="counting" @click="previewImpact">查看关联人数</Button>
        <span aria-live="polite">{{ impact }}</span>
        <details v-if="changes.added.length || changes.removed.length" class="w-full">
          <summary class="cursor-pointer">本次变更 · 新增 {{ changes.added.length }} · 移除 {{ changes.removed.length }}</summary>
          <div class="max-h-32 overflow-auto break-all">
            <div v-for="item in changes.added" :key="item">新增 {{ item }}</div>
            <div v-for="item in changes.removed" :key="item">移除 {{ item }}</div>
          </div>
        </details>
      </div>
      <Alert
        v-if="errorMessage"
        :message="errorMessage"
        show-icon
        type="error"
      />
      <Alert
        v-if="readOnly && localSnapshot && unmappedPermissions.length"
        message="部分已有权限不在当前可用目录中，无法按树形展示。"
        show-icon
        type="warning"
      >
        <template #description>
          <ul>
            <li v-for="permission in unmappedPermissions" :key="permission" class="break-all">
              {{ permission }}
            </li>
          </ul>
        </template>
      </Alert>

      <Spin :spinning="loading">
        <ResourcePermissionTreeEditor
          :value="selectedPermissions"
          @update:value="!readOnly && (selectedPermissions = $event)"
          :menu-tree="menuTree"
          :modules="modules"
          :permission-tree="permissionTree"
          :auto-include-menu-ancestors="autoIncludeMenuAncestors"
          :read-only="readOnly"
        />
      </Spin>
    </div>
  </Modal>
</template>
