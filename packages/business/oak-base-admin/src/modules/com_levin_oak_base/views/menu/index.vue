<script lang="ts" setup>
import {useUserStore} from '@vben/runtime/stores';
import {isSuperAdminUser} from '@levin/admin-framework/framework-commons/shared/user-identity';
import CrudActionStrip from '@levin/admin-framework/framework-commons/shared/crud-action-strip';
import CrudActionSettings from '@levin/admin-framework/framework-commons/shared/crud-action-settings.vue';
import {resolvePageDisplayContextKey} from '@levin/admin-framework/framework-commons/shared/crud-page-display';
import {resolveUiSettingRuntimeWithScope} from '@levin/admin-framework/framework-commons/app/api/ui-setting-runtime';
import {resolveUiSettingRecordScope} from '@levin/admin-framework/framework-commons/app/api/ui-setting-record-scope';
import {saveUiSettingWithCandidates} from '@levin/admin-framework/framework-commons/app/api/ui-setting-candidate-save';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type { VxeTableGridOptions } from '@levin/admin-framework/framework-commons/app/adapter/vxe-table';
import type { PermissionTreeNode } from '@levin/admin-framework/framework-commons/shared/data-permission-types';

import type { MenuOpButton, MenuRecord, SelectOption } from './types';

import { computed, h, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { Page } from '@vben/common-ui';
import { IconifyIcon, Plus } from '@vben/runtime/icons';

import { useVbenVxeGrid } from '@levin/admin-framework/framework-commons/app/adapter/vxe-table';
import { useSyncGridSize } from '@levin/admin-framework/framework-commons/app/layouts/use-sync-grid-size';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';
import { getEnabledFrontendModules } from '@levin/admin-framework/framework-commons/app/options';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { PermissionTreeNodeType } from '@levin/admin-framework/framework-commons/shared/data-permission-types';
import ResourcePermissionTreeEditor from '@levin/admin-framework/framework-commons/shared/resource-permission-tree-editor.vue';
import { moduleFetchEnumOptions } from '@levin/oak-base-admin/modules/com_levin_oak_base/views/api-module';
import {
  Button,
  Input,
  message,
  Modal,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import { menuService } from '../../api/menu-service';
import {
  getOpButtonCount,
  getRequireAuthorizationCount,
} from './action-counts';
import {
  fallbackActionTypeOptions,
  fallbackPageTypeOptions,
  useColumns,
} from './data';
import MenuFormDrawer from './menu-form-drawer.vue';
import {
  buildMenuTree,
  collectMenuSubtreeIds,
  collectMenuSubtreeIdsFromRows,
  copyMenuFormRecord,
  filterMenuRows,
  flattenMenuRows,
  indexMenuTree,
  normalizeMenuTree,
  toMenuFormRecord,
} from './menu-tree-utils';
import OpButtonEditor from './op-button-editor.vue';

type MenuMoveDirection = 'down' | 'up';

const pageTypeOptions = ref<SelectOption[]>(fallbackPageTypeOptions);
const actionTypeOptions = ref<SelectOption[]>(fallbackActionTypeOptions);
const menuTree = ref<MenuRecord[]>([]);
const menuNameKeyword = ref('');
const menuIndex = computed(() => indexMenuTree(menuTree.value));
const currentRecord = ref<MenuRecord | null>(null);
const formOpen = ref(false);
const opButtonOpen = ref(false);
const opButtonRecord = ref<MenuRecord | null>(null);
const opButtonRows = ref<MenuOpButton[]>([]);
const opButtonSubmitting = ref(false);
const permissionTree = ref<PermissionTreeNode[]>([]);
const permissionLoading = ref(false);
const permissionOpen = ref(false);
const permissionRecord = ref<MenuRecord | null>(null);
const permissionSelection = ref<string[]>([]);
const permissionSubmitting = ref(false);
const selectedMenuRows = ref<MenuRecord[]>([]);
const enableSwitchLoadingId = ref('');
const menuOrderLoadingKey = ref('');
const publicAccessSwitchLoadingId = ref('');
const route = useRoute();
const { hasPermission } = useRbacAccess();
const MENU_ORDER_MAX = 2_147_483_647;
const MENU_ORDER_MIN = -2_147_483_648;
const MENU_ORDER_STEP = 100;
const MENU_VISIBILITY_PERMISSION_HINT =
  '进入页面需要菜单展示权限和全部基本权限。仅某个操作需要的接口，请在“页面操作”中补充。';

const batchDeleteMenuPermission = buildApiMethodPermissions(
  menuService,
  'batchDelete',
);
const createMenuPermission = buildApiMethodPermissions(menuService, 'create');
const updateMenuPermission = buildApiMethodPermissions(menuService, 'update');
const canBatchDeleteMenu = computed(() =>
  hasPermission(batchDeleteMenuPermission),
);
const canCreateMenu = computed(() => hasPermission(createMenuPermission));
const canUpdateMenu = computed(() => hasPermission(updateMenuPermission));
const opButtonModalTitle = computed(() =>
  opButtonRecord.value?.name
    ? `页面操作 - ${opButtonRecord.value.name}`
    : '页面操作',
);
const permissionModalTitle = computed(() =>
  permissionRecord.value?.name
    ? `基本权限 - ${permissionRecord.value.name}`
    : '基本权限',
);

const { bindGridBox, pinColumns, tablePx } = useSyncGridSize(920);
const userStore=useUserStore();
const code=route.path;
const contextKey=computed(()=>resolvePageDisplayContextKey(userStore.userInfo ?? undefined,window.location.hostname));
const superAdmin=computed(()=>isSuperAdminUser(userStore.userInfo));
type Policy={actionDisplay?:'fixed'|'auto';visibleActionCount?:number};
const policy=ref<Policy>({});
const draft=ref<Policy>({});
const policyOpen=ref(false);
const saving=ref(false);
async function loadPolicy(refresh=false) {
  const context=contextKey.value;
  const result=await resolveUiSettingRuntimeWithScope(code,context,{refresh});
  if(context!==contextKey.value)return;
  const list=result.setting?.valueContent?.pageDisplay?.list;
  policy.value={actionDisplay:list?.actionDisplay??'auto',visibleActionCount:list?.visibleActionCount??2};
  return result;
}
watch(contextKey,()=>{
  policyOpen.value=false;
  policy.value={};
  void loadPolicy().catch(notifyApiErrorOnce);
},{immediate:true});
async function savePolicy(){
  if(!superAdmin.value || saving.value)return;
  saving.value=true;
  try{
    const result=await loadPolicy(true);
    if(!result || !policyOpen.value || !superAdmin.value)return;
    const value=result.setting?.valueContent??{};
    const display=value.pageDisplay??{};
    await saveUiSettingWithCandidates({
      code,name:'菜单管理页面展示设置',type:'PageDisplay',...resolveUiSettingRecordScope(result),
      valueContent:{...value,pageDisplay:{...display,list:{...display.list,...draft.value}}},
    },async()=>{throw new Error('存在多条配置，请先在界面设置中核对适用范围')});
    await loadPolicy(true);
    policyOpen.value=false;
    message.success('已更新操作列');
  }catch(error){notifyApiErrorOnce(error)}finally{saving.value=false}
}
const menuColumns = computed(() => useColumns(tablePx, pinColumns.value,
  policy.value.actionDisplay==='fixed'?440:Math.min(440,80+(policy.value.visibleActionCount??2)*76)));

const [Grid, gridApi] = useVbenVxeGrid({
  gridEvents: {
    checkboxAll: updateSelectedMenuRows,
    checkboxChange: updateSelectedMenuRows,
  },
  gridOptions: {
    checkboxConfig: {
      checkMethod: ({ row }) => !!row.id,
      highlight: true,
    },
    columns: menuColumns.value,
    customConfig: {
      storage: {
        fixed: true,
        visible: true,
      },
    },
    height: 'auto',
    id: route.path,
    keepSource: true,
    pagerConfig: {
      enabled: false,
    },
    proxyConfig: {
      ajax: {
        query: async () => {
          const tree = await loadMenuTree();
          menuTree.value = tree;
          return filterMenuRows(flattenMenuRows(tree), menuNameKeyword.value);
        },
      },
    },
    rowConfig: {
      keyField: 'id',
    },
    scrollY: {
      enabled: true,
      gt: 20,
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      zoom: true,
    },
    treeConfig: {
      parentField: 'parentId',
      rowField: 'id',
      transform: true,
    },
  } as VxeTableGridOptions<MenuRecord>,
});

// 只更新列定义，缩放时不重拉菜单或重置树的勾选与展开状态。
watch(menuColumns, (columns) => gridApi.setGridOptions({ columns }));

onMounted(() => {
  loadEnumOptions();
});

function normalizeOptions(options: any[], fallback: SelectOption[]) {
  if (!Array.isArray(options) || options.length === 0) {
    return fallback;
  }

  return options.map((item) => ({
    label: item.label || item.name || item.value || String(item),
    value: item.value ?? item.name ?? item.label,
  }));
}

async function loadEnumOptions() {
  const [pageTypes, actionTypes] = await Promise.allSettled([
    moduleFetchEnumOptions('com.levin.oak.base.entities.Menu$PageType'),
    moduleFetchEnumOptions('com.levin.commons.rbac.MenuItem$ActionType'),
  ]);

  if (pageTypes.status === 'fulfilled') {
    pageTypeOptions.value = normalizeOptions(
      pageTypes.value,
      fallbackPageTypeOptions,
    );
  }
  if (actionTypes.status === 'fulfilled') {
    actionTypeOptions.value = normalizeOptions(
      actionTypes.value,
      fallbackActionTypeOptions,
    );
  }
}

function normalizeAuthorizedMenuList(data: any): MenuRecord[] {
  if (Array.isArray(data)) {
    return data;
  }

  return data?.items || data?.records || data?.list || [];
}

async function loadMenuTree() {
  const data = await rbacService.getAuthorizedMenuList({ loadAll: true });
  const items = normalizeAuthorizedMenuList(data);

  if (
    items.some(
      (item) => Array.isArray(item.children) && item.children.length > 0,
    )
  ) {
    return normalizeMenuTree(items);
  }

  return buildMenuTree(items);
}

async function clearMenuCacheSilently() {
  try {
    await menuService.clearCache();
  } catch (error) {
    console.warn('清除菜单缓存失败，列表将继续从维护接口刷新', error);
  }
}

// 菜单树由维护接口一次返回。VXE 会改写行的层次关系，每轮只交给它新副本。
let filterRevision=0;
async function filterLoadedMenus(value:string) {
  menuNameKeyword.value=value;
  const grid=gridApi.grid;
  if(!grid)return;
  const revision=++filterRevision;
  selectedMenuRows.value=[];
  await grid.clearCheckboxRow?.();
  if(revision!==filterRevision)return;
  const rows=filterMenuRows(flattenMenuRows(menuTree.value),value);
  await grid.reloadData(rows);
  if(revision===filterRevision && value.trim())await grid.setAllTreeExpand?.(true);
}

async function refresh() {
  filterRevision++;
  gridApi.grid?.clearCheckboxRow?.();
  selectedMenuRows.value = [];
  await gridApi.query();
  if (menuNameKeyword.value.trim()) {
    await new Promise<void>((resolve) => setTimeout(resolve));
    await gridApi.grid?.setAllTreeExpand?.(true);
  }
}

function getMoveTargetIndex(row: MenuRecord, direction: MenuMoveDirection) {
  const position = menuIndex.value.positions.get(row.id || '');
  const siblings = position?.siblings || [];
  const currentIndex = position?.index ?? -1;
  const targetIndex =
    currentIndex < 0 ? -1 : currentIndex + (direction === 'up' ? -1 : 1);
  return { currentIndex, siblings, targetIndex };
}

function getCanonicalMenu(row: MenuRecord) {
  return menuIndex.value.byId.get(row.id || '') || row;
}

function canMoveMenu(row: MenuRecord, direction: MenuMoveDirection) {
  if (!canUpdateMenu.value || !row.id || menuOrderLoadingKey.value) {
    return false;
  }

  const { siblings, targetIndex } = getMoveTargetIndex(row, direction);

  return targetIndex >= 0 && targetIndex < siblings.length;
}

function getMoveLoadingKey(row: MenuRecord, direction: MenuMoveDirection) {
  return `${row.id || ''}:${direction}`;
}

function getMenuOrderCode(row?: MenuRecord) {
  return row?.orderCode ?? 0;
}

function getMenuOrderBetween(
  previousOrderCode: number | undefined,
  nextOrderCode: number | undefined,
) {
  if (previousOrderCode === undefined && nextOrderCode === undefined) {
    return MENU_ORDER_STEP;
  }

  if (previousOrderCode === undefined) {
    const candidate = (nextOrderCode || 0) - MENU_ORDER_STEP;
    return candidate >= MENU_ORDER_MIN ? candidate : undefined;
  }

  if (nextOrderCode === undefined) {
    const candidate = previousOrderCode + MENU_ORDER_STEP;
    return candidate <= MENU_ORDER_MAX ? candidate : undefined;
  }

  const gap = nextOrderCode - previousOrderCode;
  if (gap > 1) {
    return previousOrderCode + Math.floor(gap / 2);
  }

  return undefined;
}

function buildSingleMenuOrderUpdate(
  row: MenuRecord,
  direction: MenuMoveDirection,
) {
  const { currentIndex, siblings, targetIndex } = getMoveTargetIndex(
    row,
    direction,
  );

  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= siblings.length) {
    return undefined;
  }

  const previousBoundIndex = direction === 'up' ? targetIndex - 1 : targetIndex;
  const nextBoundIndex = direction === 'up' ? targetIndex : targetIndex + 1;
  const nextOrderCode = getMenuOrderBetween(
    previousBoundIndex >= 0
      ? getMenuOrderCode(siblings[previousBoundIndex])
      : undefined,
    nextBoundIndex < siblings.length
      ? getMenuOrderCode(siblings[nextBoundIndex])
      : undefined,
  );

  if (nextOrderCode === undefined || nextOrderCode === getMenuOrderCode(row)) {
    return undefined;
  }

  return {
    id: row.id,
    nextOrderCode,
    optimisticLock: row.optimisticLock,
    row,
  };
}

function buildMenuOrderUpdates(row: MenuRecord, direction: MenuMoveDirection) {
  const singleUpdate = buildSingleMenuOrderUpdate(row, direction);
  if (singleUpdate) {
    return [singleUpdate];
  }

  const { currentIndex, siblings, targetIndex } = getMoveTargetIndex(
    row,
    direction,
  );

  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= siblings.length) {
    return [];
  }

  const nextSiblings = [...siblings];
  const current = nextSiblings[currentIndex];
  const target = nextSiblings[targetIndex];
  if (!current || !target) return [];
  nextSiblings[currentIndex] = target;
  nextSiblings[targetIndex] = current;

  const startIndex = Math.min(currentIndex, targetIndex);
  const previousOrderCode = Math.max(
    0,
    getMenuOrderCode(nextSiblings[startIndex - 1]),
  );

  return nextSiblings
    .slice(startIndex)
    .map((item, index) => ({
      id: item.id,
      nextOrderCode: previousOrderCode + (index + 1) * MENU_ORDER_STEP,
      optimisticLock: item.optimisticLock,
      row: item,
    }))
    .filter((item) => item.id && item.row.orderCode !== item.nextOrderCode);
}

async function moveMenu(row: MenuRecord, direction: MenuMoveDirection) {
  if (!canUpdateMenu.value) {
    message.warning('当前账号没有编辑菜单权限');
    return;
  }

  const updates = buildMenuOrderUpdates(row, direction);

  if (updates.length === 0) {
    message.info(
      direction === 'up' ? '已经是第一个菜单' : '已经是最后一个菜单',
    );
    return;
  }

  const loadingKey = getMoveLoadingKey(row, direction);
  menuOrderLoadingKey.value = loadingKey;

  try {
    for (const item of updates) {
      await menuService.update({
        autoForceUpdateField: false,
        forceUpdateFields: ['orderCode'],
        id: item.id,
        optimisticLock: item.optimisticLock,
        orderCode: item.nextOrderCode,
      });
    }
    await clearMenuCacheSilently();
    message.success(direction === 'up' ? '菜单已上移' : '菜单已下移');
    refresh();
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    menuOrderLoadingKey.value = '';
  }
}

function openCreate(parentId = '') {
  if (!canCreateMenu.value) {
    message.warning('当前账号没有新增菜单权限');
    return;
  }

  currentRecord.value = {
    actionType: 'Default',
    alwaysShow: false,
    editable: true,
    enable: true,
    opButtonList: [],
    orderCode: 100,
    pageType: 'LocalPage',
    parentId,
    requireAuthorizations: [],
  };
  formOpen.value = true;
}

function openCopy(row: MenuRecord) {
  if (!canCreateMenu.value) return;
  const page = getEnabledFrontendModules()
    .flatMap((module) => module.backendRouteMappings || [])
    .find(
      (mapping) =>
        mapping.viewPath === row.viewPath || mapping.path === row.path,
    );
  currentRecord.value = copyMenuFormRecord({
    ...row,
    viewPath: row.viewPath || page?.viewPath,
    sourceFilePath: row.sourceFilePath || page?.sourceFilePath,
  });
  formOpen.value = true;
}

function openEdit(row: MenuRecord) {
  if (!canUpdateMenu.value) {
    message.warning('当前账号没有编辑菜单权限');
    return;
  }

  currentRecord.value = toMenuFormRecord(row);
  formOpen.value = true;
}

function openOpButtonEditor(row: MenuRecord) {
  if (!canUpdateMenu.value) {
    message.warning('当前账号没有编辑菜单权限');
    return;
  }

  opButtonRecord.value = row;
  opButtonRows.value = Array.isArray(row.opButtonList)
    ? row.opButtonList.map((item) => ({ ...item }))
    : [];
  opButtonOpen.value = true;
}

async function ensurePermissionTreeLoaded() {
  if (permissionTree.value.length > 0) {
    return;
  }

  permissionLoading.value = true;
  try {
    permissionTree.value = ((await rbacService.fetchAuthorizedPermissionTree({
      excludeRootNodeTypes: [PermissionTreeNodeType.Menu],
    })) || []) as PermissionTreeNode[];
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    permissionLoading.value = false;
  }
}

async function openPermissionEditor(row: MenuRecord) {
  if (!canUpdateMenu.value) {
    message.warning('当前账号没有编辑菜单权限');
    return;
  }

  if (row.publicAccess) {
    message.info('公开访问菜单不需要配置基本权限');
    return;
  }

  permissionRecord.value = row;
  permissionSelection.value = [...(row.requireAuthorizations || [])];
  permissionOpen.value = true;
  await ensurePermissionTreeLoaded();
}

function closePermissionEditor() {
  permissionOpen.value = false;
  permissionRecord.value = null;
  permissionSelection.value = [];
}

function closeOpButtonEditor() {
  opButtonOpen.value = false;
  opButtonRecord.value = null;
  opButtonRows.value = [];
}

function cleanOpButtonList(value: MenuOpButton[]) {
  return (value || [])
    .map((item) => ({
      opName: item.opName?.trim() || undefined,
      disabled: Boolean(item.disabled),
      label: item.label?.trim() || undefined,
      remark: item.remark?.trim() || undefined,
      requireAuthorizations: [
        ...new Set(
          (item.requireAuthorizations || [])
            .map((permission) => permission.trim())
            .filter(Boolean),
        ),
      ],
    }))
    .filter(
      (item) =>
        item.label ||
        item.opName ||
        item.requireAuthorizations.length > 0 ||
        item.remark ||
        item.disabled,
    );
}

function findInvalidOpButtonIndex(value: MenuOpButton[]) {
  return (value || []).findIndex((item) => !String(item.opName || '').trim());
}

function getOpButtonLabel(button: MenuOpButton) {
  return button.label?.trim() || button.opName?.trim() || '未命名操作';
}

async function submitOpButtonList() {
  const record = opButtonRecord.value;

  if (!record?.id) {
    message.warning('未找到可更新的菜单 ID');
    return;
  }

  const names = opButtonRows.value
    .map((item) => item.opName?.trim())
    .filter(Boolean);
  if (new Set(names).size !== names.length) {
    message.warning('同一页面的操作名称不能重复');
    return;
  }
  const invalidIndex = findInvalidOpButtonIndex(opButtonRows.value);
  if (invalidIndex >= 0) {
    message.warning(`第 ${invalidIndex + 1} 行页面操作的操作名称不能为空`);
    return;
  }

  opButtonSubmitting.value = true;

  try {
    await menuService.update({
      autoForceUpdateField: false,
      forceUpdateFields: ['opButtonList'],
      id: record.id,
      opButtonList: cleanOpButtonList(opButtonRows.value),
      optimisticLock: record.optimisticLock,
    });
    await clearMenuCacheSilently();
    message.success('页面操作已更新');
    closeOpButtonEditor();
    refresh();
  } finally {
    opButtonSubmitting.value = false;
  }
}

async function submitRequireAuthorizations() {
  const record = permissionRecord.value;

  if (!record?.id) {
    message.warning('未找到可更新的菜单 ID');
    return;
  }

  permissionSubmitting.value = true;

  try {
    await menuService.update({
      autoForceUpdateField: false,
      forceUpdateFields: ['requireAuthorizations'],
      id: record.id,
      optimisticLock: record.optimisticLock,
      requireAuthorizations: [
        ...new Set(
          permissionSelection.value.map((item) => item.trim()).filter(Boolean),
        ),
      ],
    });
    await clearMenuCacheSilently();
    message.success('基本权限已更新');
    closePermissionEditor();
    refresh();
  } finally {
    permissionSubmitting.value = false;
  }
}

async function updateMenuPublicAccess(row: MenuRecord, checked: boolean) {
  if (!canUpdateMenu.value) {
    message.warning('当前账号没有编辑菜单权限');
    return;
  }

  const id = row.id;
  if (!id) {
    message.warning('未找到可更新的菜单 ID');
    return;
  }

  const previousValue = Boolean(row.publicAccess);
  publicAccessSwitchLoadingId.value = id;
  row.publicAccess = checked;

  try {
    await menuService.update({
      autoForceUpdateField: false,
      forceUpdateFields: ['publicAccess'],
      id,
      optimisticLock: row.optimisticLock,
      publicAccess: checked,
    });
    await clearMenuCacheSilently();
    message.success('公开访问状态已更新');
    refresh();
  } catch (error) {
    row.publicAccess = previousValue;
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    publicAccessSwitchLoadingId.value = '';
  }
}

async function updateMenuEnable(row: MenuRecord, checked: boolean) {
  if (!canUpdateMenu.value) {
    message.warning('当前账号没有编辑菜单权限');
    return;
  }

  const id = row.id;
  if (!id) {
    message.warning('未找到可更新的菜单 ID');
    return;
  }

  const previousValue = row.enable ?? true;
  enableSwitchLoadingId.value = id;
  row.enable = checked;

  try {
    await menuService.update({
      autoForceUpdateField: false,
      enable: checked,
      forceUpdateFields: ['enable'],
      id,
      optimisticLock: row.optimisticLock,
    });
    await clearMenuCacheSilently();
    message.success('菜单状态已更新');
    refresh();
  } catch (error) {
    row.enable = previousValue;
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    enableSwitchLoadingId.value = '';
  }
}

function deleteRow(row: MenuRecord) {
  if (!canBatchDeleteMenu.value) {
    message.warning('当前账号没有批量删除菜单权限');
    return;
  }

  const idList = collectMenuSubtreeIds(getCanonicalMenu(row));
  const childCount = Math.max(idList.length - 1, 0);

  if (idList.length === 0) {
    message.warning('未找到可删除的菜单 ID');
    return;
  }

  Modal.confirm({
    width: '26rem',
    content: childCount
      ? `确定删除菜单「${row.name || row.id}」及其 ${childCount} 个子菜单吗？`
      : `确定删除菜单「${row.name || row.id}」吗？`,
    okButtonProps: { danger: true },
    okText: '删除',
    title: '删除菜单',
    async onOk() {
      await menuService.batchDelete({ idList });
      await clearMenuCacheSilently();
      message.success('菜单删除成功');
      refresh();
    },
  });
}

function getSelectedMenuRows() {
  const records = gridApi.grid?.getCheckboxRecords?.();
  if (Array.isArray(records)) {
    return records as MenuRecord[];
  }

  return selectedMenuRows.value;
}

function updateSelectedMenuRows(event?: { records?: MenuRecord[] }) {
  selectedMenuRows.value = Array.isArray(event?.records)
    ? event.records
    : getSelectedMenuRows();
}

function deleteSelectedRows() {
  if (!canBatchDeleteMenu.value) {
    message.warning('当前账号没有批量删除菜单权限');
    return;
  }

  const selectedRows = getSelectedMenuRows();
  const idList = collectMenuSubtreeIdsFromRows(
    selectedRows.map((row) => getCanonicalMenu(row)),
  );

  if (selectedRows.length === 0 || idList.length === 0) {
    message.warning('请先选择要删除的菜单');
    return;
  }

  Modal.confirm({
    width: '26rem',
    content:
      `确定删除选中的 ${selectedRows.length} 个菜单吗？` +
      `包含子菜单后共 ${idList.length} 个菜单将被删除。`,
    okButtonProps: { danger: true },
    okText: '删除',
    title: '批量删除菜单',
    async onOk() {
      await menuService.batchDelete({ idList });
      await clearMenuCacheSilently();
      message.success(`已删除 ${idList.length} 个菜单`);
      refresh();
    },
  });
}

function renderIcon(row: MenuRecord) {
  const icon = row.icon || 'lucide:menu';
  return h(IconifyIcon, { class: 'size-4', icon });
}
</script>

<template>
  <Page
    auto-content-height
    content-class="!bg-transparent !p-0 min-w-0 !overflow-hidden"
  >
    <Modal v-model:open="policyOpen" title="菜单管理 · 操作按钮" ok-text="保存" :confirm-loading="saving" @ok="savePolicy">
      <CrudActionSettings v-model:strategy="draft.actionDisplay" v-model:count="draft.visibleActionCount"/>
    </Modal>
    <MenuFormDrawer
      v-model:open="formOpen"
      :action-type-options="actionTypeOptions"
      :menu-tree="menuTree"
      :page-type-options="pageTypeOptions"
      :record="currentRecord"
      @success="refresh"
    />

    <Modal
      :confirm-loading="opButtonSubmitting"
      :mask-closable="false"
      :open="opButtonOpen"
      :title="opButtonModalTitle"
      width="min(76vw, 73.75rem)"
      @cancel="closeOpButtonEditor"
      @ok="submitOpButtonList"
    >
      <OpButtonEditor v-model:value="opButtonRows" />
    </Modal>

    <Modal
      :confirm-loading="permissionSubmitting"
      :mask-closable="false"
      :open="permissionOpen"
      :title="permissionModalTitle"
      :width="designModalWidth('67.5rem')"
      destroy-on-close
      @cancel="closePermissionEditor"
      @ok="submitRequireAuthorizations"
    >
      <div class="max-h-[calc(100vh-13.75rem)] overflow-y-auto pr-2">
        <Spin :spinning="permissionLoading">
          <ResourcePermissionTreeEditor
            v-model:value="permissionSelection"
            :permission-tree="permissionTree"
          />
        </Spin>
      </div>
    </Modal>

    <div class="vben-menu-page h-full min-w-0">
      <div :ref="bindGridBox" class="vben-menu-section flex h-full min-h-0 flex-col">
        <Grid>
          <template #toolbar-actions>
            <div aria-label="菜单可见性规则" class="text-primary px-1 text-sm">
              {{ MENU_VISIBILITY_PERMISSION_HINT }}
            </div>
            <Input.Search
              v-model:value="menuNameKeyword"
              allow-clear
              class="w-56 max-w-full"
              aria-label="菜单标签、内部标识、页面标题或 ID"
              placeholder="标签、内部标识、标题、拼音或 ID"
              @update:value="filterLoadedMenus"
            />
          </template>
          <template #toolbar-tools>
            <Space wrap>
              <Tooltip v-if="superAdmin" title="页面展示设置" :mouse-enter-delay="0.1">
                <Button shape="circle" aria-label="页面展示设置" @click="draft={...policy};policyOpen=true">
                  <IconifyIcon icon="lucide:panel-right" class="size-4"/>
                </Button>
              </Tooltip>
              <Button
                v-if="canBatchDeleteMenu"
                danger
                @click="deleteSelectedRows"
              >
                <IconifyIcon class="size-4" icon="lucide:trash-2" />
                批量删除
                <span v-if="selectedMenuRows.length > 0">
                  ({{ selectedMenuRows.length }})
                </span>
              </Button>
              <Button
                v-if="canCreateMenu"
                type="primary"
                @click="openCreate('')"
              >
                <Plus class="size-5" />
                新增菜单
              </Button>
            </Space>
          </template>

          <template #title="{ row }">
            <div class="menu-title-cell">
              <div class="menu-title-content">
                <component :is="renderIcon(row)" />
                <Tooltip :title="row.name || undefined">
                  <span class="truncate font-medium">
                    {{ row.label || row.name || row.path || row.id || '-' }}
                  </span>
                </Tooltip>
              </div>
              <div v-if="canUpdateMenu" class="menu-title-order-actions">
                <Tooltip title="上移">
                  <Button
                    :disabled="!canMoveMenu(row, 'up')"
                    :loading="
                      menuOrderLoadingKey === getMoveLoadingKey(row, 'up')
                    "
                    class="menu-order-icon-button"
                    size="small"
                    type="text"
                    @click.stop="moveMenu(row, 'up')"
                  >
                    <template #icon>
                      <IconifyIcon class="size-4" icon="lucide:arrow-up" />
                    </template>
                  </Button>
                </Tooltip>
                <Tooltip title="下移">
                  <Button
                    :disabled="!canMoveMenu(row, 'down')"
                    :loading="
                      menuOrderLoadingKey === getMoveLoadingKey(row, 'down')
                    "
                    class="menu-order-icon-button"
                    size="small"
                    type="text"
                    @click.stop="moveMenu(row, 'down')"
                  >
                    <template #icon>
                      <IconifyIcon class="size-4" icon="lucide:arrow-down" />
                    </template>
                  </Button>
                </Tooltip>
              </div>
            </div>
          </template>

          <template #opButtons="{ row }">
            <div
              v-if="row.opButtonList?.length"
              class="flex max-w-[22.5rem] flex-wrap gap-1"
            >
              <Tag v-for="button in row.opButtonList" :key="button.opName">
                {{ getOpButtonLabel(button) }}
              </Tag>
            </div>
            <span v-else class="text-muted-foreground">-</span>
          </template>

          <template #delayedPath="{ row, column }">
            <Tooltip
              v-if="row[column.field]"
              :mouse-enter-delay="1.5"
              :title="row[column.field]"
            >
              <span class="menu-path-cell">
                {{ row[column.field] }}
              </span>
            </Tooltip>
            <span v-else class="text-muted-foreground">-</span>
          </template>

          <template #enableSwitch="{ row }">
            <Switch
              :checked="row.enable ?? true"
              :disabled="!canUpdateMenu"
              :loading="enableSwitchLoadingId === row.id"
              checked-children="启用"
              un-checked-children="禁用"
              @change="(checked) => updateMenuEnable(row, Boolean(checked))"
            />
          </template>

          <template #publicAccessSwitch="{ row }">
            <Switch
              :checked="Boolean(row.publicAccess)"
              :disabled="!canUpdateMenu"
              :loading="publicAccessSwitchLoadingId === row.id"
              checked-children="公开"
              un-checked-children="授权"
              @change="
                (checked) => updateMenuPublicAccess(row, Boolean(checked))
              "
            />
          </template>

          <template #operation="{ row }">
            <div class="flex flex-wrap items-center justify-end gap-1">
              <CrudActionStrip :fixed="policy.actionDisplay==='fixed'" :count="policy.visibleActionCount">
              <Button
                v-if="canCreateMenu"
                size="small"
                type="link"
                @click="openCreate(row.id || '')"
              >
                新增下级
              </Button>
              <Tooltip
                v-if="canUpdateMenu && !row.publicAccess"
                :title="MENU_VISIBILITY_PERMISSION_HINT"
              >
                <Button
                  class="menu-action-count-button"
                  :data-count="getRequireAuthorizationCount(row)"
                  size="small"
                  type="link"
                  @click="openPermissionEditor(row)"
                >
                  基本权限
                  <span
                    v-if="getRequireAuthorizationCount(row) > 0"
                    class="menu-action-count-badge"
                  >
                    {{ getRequireAuthorizationCount(row) }}
                  </span>
                </Button>
              </Tooltip>
              <Button
                v-if="canUpdateMenu"
                class="menu-action-count-button"
                :data-count="getOpButtonCount(row)"
                size="small"
                type="link"
                @click="openOpButtonEditor(row)"
              >
                页面操作
                <span
                  v-if="getOpButtonCount(row) > 0"
                  class="menu-action-count-badge"
                >
                  {{ getOpButtonCount(row) }}
                </span>
              </Button>
              <Button
                v-if="canCreateMenu"
                size="small"
                type="link"
                @click="openCopy(row)"
              >
                复制
              </Button>
              <Button
                v-if="canUpdateMenu"
                size="small"
                type="link"
                @click="openEdit(row)"
              >
                编辑
              </Button>
              <Button
                v-if="canBatchDeleteMenu"
                danger
                size="small"
                type="link"
                @click="deleteRow(row)"
              >
                删除
              </Button>
              </CrudActionStrip>
            </div>
          </template>
        </Grid>
      </div>
    </div>
  </Page>
</template>

<style scoped>
.vben-menu-section {
  /* 让宽表格在自身滚动，避免最小内容宽度撑开移动端页面。 */
  container-type: inline-size;
  min-width: 0;
  padding: 1rem;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
}

.vben-menu-section :deep(.vxe-grid) {
  height: 100% !important;
  min-height: 0;
  padding: 0;
}

.vben-menu-section :deep(.vxe-toolbar) {
  flex-wrap: wrap;
  gap: 0.5rem;
  height: auto;
  margin-bottom: 0.75rem;
}

.vben-menu-section :deep(.vxe-toolbar > *) {
  flex-wrap: wrap;
  gap: 0.5rem;
  min-width: 0;
  max-width: 100%;
}

.vben-menu-section :deep(.vxe-buttons--wrapper) {
  flex-basis: 25rem;
}

.menu-title-cell {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.375rem;
  width: 100%;
}

.menu-title-content {
  display: flex;
  flex: 0 1 auto;
  min-width: 0;
  align-items: center;
  gap: 0.5rem;
}

.menu-path-cell {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-title-order-actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 0.125rem;
  padding: 0.125rem;
  border-radius: 0.375rem;
  background: hsl(var(--card) / 96%);
  box-shadow:
    0 0.25rem 0.875rem hsl(var(--foreground) / 8%),
    0 0 0 1px hsl(var(--border) / 80%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.16s ease;
}

.menu-title-cell:hover .menu-title-order-actions,
.menu-title-cell:focus-within .menu-title-order-actions {
  opacity: 1;
  pointer-events: auto;
}

.menu-order-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  min-width: 1.5rem;
  color: hsl(var(--foreground));
  padding-inline: 0;
}

.menu-order-icon-button:hover,
.menu-order-icon-button:focus-visible {
  color: hsl(var(--primary));
}

.menu-order-icon-button :deep(svg) {
  color: currentColor;
}

.menu-action-count-button {
  position: relative;
  overflow: visible;
}

.menu-action-count-badge {
  position: absolute;
  top: -0.3125rem;
  right: -0.1875rem;
  display: inline-flex;
  min-width: 1rem;
  height: 1rem;
  align-items: center;
  justify-content: center;
  padding: 0 0.25rem;
  color: hsl(var(--primary-foreground));
  font-size: 0.625rem;
  font-weight: 600;
  line-height: 1rem;
  background: hsl(var(--primary));
  border: 1px solid hsl(var(--background));
  border-radius: 62.4375rem;
  box-shadow: 0 0.125rem 0.375rem hsl(var(--primary) / 28%);
}
</style>
