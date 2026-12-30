<script setup lang="ts">
import type { PropType } from 'vue';

import type {
  UserOrgSelectorKind,
  UserOrgSelectorLoadOrgTree,
  UserOrgSelectorLoadUsers,
  UserOrgSelectorModelValue,
  UserOrgSelectorOrgLoadMode,
  UserOrgSelectorRecord,
  UserOrgSelectorResolveRecords,
  UserOrgSelectorValueMode,
  UserOrgTreeSelectNode,
} from './user-org-selector-types';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { interfaceZoom, viewportToLayout } from './design-scale';
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import {
  message,
  Tree,
  TreeSelect,
  type TreeSelectProps,
} from 'ant-design-vue';

import { fetchCrudList, fetchDictOptions, fetchEnumOptions } from '../api';
import type { SelectorLabels } from './user-org-selector-utils';
import { notifyApiErrorOnce } from '../app/api/api-error-message';
import { rbacService } from '../app/api/rbac-service';
import { matchesPinyinFuzzySearch } from './pinyin-fuzzy-search';
import {
  compressSelectorPaths,
  matchesSelectorUser,
  selectorFilters,
  selectorMatchHint,
  selectorScope,
  intersectFilters,
  buildSelectedRecordGroupNode,
  buildUserOrgSelectorOrgTree,
  decodeUserOrgSelectorKey,
  encodeUserOrgSelectorKey,
  flattenUserOrgTreeNodes,
  getUserOrgSelectorNodeIcon,
  limitUserOrgSelectorRecords,
  normalizeUserSelectorRecord,
  pruneSelectorPaths,
  toUserOrgTreeSelectNode,
} from './user-org-selector-utils';
import { useSelectViewport } from './select-viewport';

const selectViewport = useSelectViewport();

defineOptions({
  name: 'UserOrgSelector',
});

const props = defineProps({
  /** 仅在内嵌树显示节点操作，由调用方通过 org-action 插槽维护选择状态。 */
  actionOnly: { default: false, type: Boolean },
  autoExpandOrgIds: {
    default: () => [],
    type: Array as PropType<string[]>,
  },
  allowClear: {
    default: true,
    type: Boolean,
  },
  selectableTypes: {
    default: () => ['org', 'user'],
    type: Array as PropType<UserOrgSelectorKind[]>,
  },
  disabled: {
    default: false,
    type: Boolean,
  },
  inline: {
    default: false,
    type: Boolean,
  },
  maxLoadDeep: {
    default: 0,
    type: Number,
  },
  maxSelectCount: {
    default: 0,
    type: Number,
  },
  loadUsers: {
    type: Function as PropType<UserOrgSelectorLoadUsers>,
  },
  userLoadApi: {
    type: Function as PropType<UserOrgSelectorLoadUsers>,
  },
  userSearchApi: {
    default: undefined,
    type: Function as PropType<
      (context: {
        userTypes?: string[];
        userCategories?: string[];
        keyword: string;
        orgId: string;
      }) => Promise<Record<string, any>[]>
    >,
  },
  loadOrgTree: {
    type: Function as PropType<UserOrgSelectorLoadOrgTree>,
  },
  loadOnInitialValue: {
    default: false,
    type: Boolean,
  },
  orgLoadApi: {
    type: Function as PropType<UserOrgSelectorLoadOrgTree>,
  },
  orgLoadMode: {
    default: 'all',
    type: String as PropType<UserOrgSelectorOrgLoadMode>,
  },
  modelValue: {
    type: [Array, Object, String] as PropType<UserOrgSelectorModelValue>,
  },
  multiple: {
    default: false,
    type: Boolean,
  },
  orgCheckStrictly: Boolean,
  onlyLeafNode: {
    default: false,
    type: Boolean,
  },
  onlyNotLeafNode: {
    default: false,
    type: Boolean,
  },
  compressUnmatchedNodes: { default: true, type: Boolean },
  /** @deprecated 指定筛选条件时始终剪枝。 */
  onlyShowTypeMatchNode: {
    default: false,
    type: Boolean,
  },
  rootOrgIdList: {
    default: () => [],
    type: Array as PropType<string[]>,
  },
  orgTypes: {
    default: () => [],
    type: Array as PropType<string[]>,
  },
  orgCategories: {
    default: () => [],
    type: Array as PropType<string[]>,
  },
  allLabel: String,
  placeholder: {
    default: '请选择用户或组织',
    type: String,
  },
  resolveRecords: {
    type: Function as PropType<UserOrgSelectorResolveRecords>,
  },
  selectedRecords: {
    default: () => [],
    type: Array as PropType<UserOrgSelectorRecord[]>,
  },
  showTenantNodes: { default: false, type: Boolean },
  tenantOptions: {
    default: () => [],
    type: Array as PropType<Array<{ label: string; value: string }>>,
  },
  showSearch: {
    default: true,
    type: Boolean,
  },
  showNodeIcons: {
    default: true,
    type: Boolean,
  },
  userApiModuleBase: {
    default: '',
    type: String,
  },
  userListPath: {
    default: '/User/list',
    type: String,
  },
  userPageSize: {
    default: 500,
    type: Number,
  },
  showMatchHint: Boolean,
  userCategories: {
    default: () => [],
    type: Array as PropType<string[]>,
  },
  userTypes: {
    default: () => [],
    type: Array as PropType<string[]>,
  },
  valueMode: {
    default: 'id',
    type: String as PropType<UserOrgSelectorValueMode>,
  },
});

const emit = defineEmits<{
  change: [
    selected: null | UserOrgSelectorRecord | UserOrgSelectorRecord[],
    value: UserOrgSelectorModelValue,
  ];
  'dropdown-visible-change': [visible: boolean];
  loaded: [records: UserOrgSelectorRecord[]];
  'update:modelValue': [value: UserOrgSelectorModelValue];
  'update:selectedRecords': [records: UserOrgSelectorRecord[]];
}>();

const selectorRoot = ref<HTMLElement>();
const dropdownClass = `user-org-selector-popup-${Math.random().toString(36).slice(2)}`;
let popupObserver: MutationObserver | undefined;
let popupResizeObserver: ResizeObserver | undefined;
let popupFrame = 0;
let popupOpen = false;
const rootSize = useEffectiveRootFontSize();
watch(
  rootSize,
  () => {
    if (popupOpen) updatePopupPosition();
  },
  { flush: 'post' },
);

function updatePopupPosition() {
  cancelAnimationFrame(popupFrame);
  popupFrame = requestAnimationFrame(() => {
    const root = selectorRoot.value;
    const trigger = (
      root?.querySelector('.ant-select-selector') || root
    )?.getBoundingClientRect();
    const popup = document.querySelector<HTMLElement>(`.${dropdownClass}`);
    if (!popupOpen || !trigger || !popup) return;
    popupObserver?.disconnect();
    if (!popupResizeObserver && typeof ResizeObserver !== 'undefined') {
      popupResizeObserver = new ResizeObserver(updatePopupPosition);
      popupResizeObserver.observe(popup);
      if (selectorRoot.value) popupResizeObserver.observe(selectorRoot.value);
    }
    // 触发框和可见视口均为视觉坐标；仅在写入弹层尺寸时换回布局长度。
    const viewport = window.visualViewport;
    const width = viewport?.width || window.innerWidth;
    const height = viewport?.height || window.innerHeight;
    const x = viewport?.offsetLeft || 0;
    const y = viewport?.offsetTop || 0;
    const unit = rootSize.value * interfaceZoom();
    const margin = Math.min(3.75 * unit, width * 0.1, height * 0.15);
    const gap = Math.min(unit / 4, height * 0.02);
    const above = Math.max(
      0,
      Math.min(trigger.top - gap, y + height - margin) - y - margin,
    );
    const below = Math.max(
      0,
      y + height - margin - Math.max(y + margin, trigger.bottom + gap),
    );
    const up = below < 22.5 * unit && above > below;
    const available = up ? above : below;
    // 公共 Ant 浮层已抵消根 zoom，再用 transform 放大。定位保留视口坐标，
    // 尺寸上限使用变换前的布局长度，固定变换原点以免向上翻转时二次偏移。
    popup.style.setProperty('transform-origin', 'top left', 'important');
    popup.style.setProperty('position', 'fixed', 'important');
    const widthLimit = Math.max(0, width - margin * 2);
    popup.style.setProperty(
      'max-width',
      `${viewportToLayout(widthLimit)}px`,
      'important',
    );
    popup.style.setProperty(
      'min-width',
      `${viewportToLayout(Math.min(trigger.width, widthLimit))}px`,
      'important',
    );
    popup.style.setProperty(
      'max-height',
      `${viewportToLayout(available)}px`,
      'important',
    );
    popup.style.setProperty('overflow', 'auto');
    const rect = popup.getBoundingClientRect();
    const left = Math.max(
      x + margin,
      Math.min(trigger.left, x + width - margin - rect.width),
    );
    const top = up
      ? Math.min(trigger.top - gap, y + height - margin) - rect.height
      : Math.max(y + margin, trigger.bottom + gap);
    popup.style.setProperty('left', `${left}px`, 'important');
    popup.style.setProperty('top', `${top}px`, 'important');
    popup.style.setProperty('right', 'auto', 'important');
    popup.style.setProperty('bottom', 'auto', 'important');
  });
}

function setPopupTracking(visible: boolean) {
  popupOpen = visible;
  popupObserver?.disconnect();
  popupResizeObserver?.disconnect();
  popupResizeObserver = undefined;
  window.removeEventListener('resize', updatePopupPosition);
  window.visualViewport?.removeEventListener('resize', updatePopupPosition);
  window.visualViewport?.removeEventListener('scroll', updatePopupPosition);
  window.removeEventListener(
    'admin-interface-scale-change',
    updatePopupPosition,
  );
  window.removeEventListener('scroll', updatePopupPosition, true);
  cancelAnimationFrame(popupFrame);
  if (!visible) return;
  popupObserver = new MutationObserver(updatePopupPosition);
  popupObserver.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', updatePopupPosition);
  window.visualViewport?.addEventListener('resize', updatePopupPosition);
  window.visualViewport?.addEventListener('scroll', updatePopupPosition);
  window.addEventListener('admin-interface-scale-change', updatePopupPosition);
  window.addEventListener('scroll', updatePopupPosition, true);
  updatePopupPosition();
}

const loading = ref(false);
const orgTreeData = ref<UserOrgTreeSelectNode[]>([]);
const treeExpandedKeys = ref<string[]>([]);
const searchValue = ref('');
const expandedKeysBeforeSearch = ref<string[]>();
const selectedRecordMap = ref(new Map<string, UserOrgSelectorRecord>());
const loadedOrgNodeKeys = ref(new Set<string>());
const loadingOrgNodeKeys = ref(new Set<string>());
const hasLoadedOrgTree = ref(false);
const searchUsersByOrg = ref(new Map<string, UserOrgTreeSelectNode[]>());
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let searchGeneration = 0;
let orgTreeLoadPromise: Promise<void> | undefined;
let orgTreeGeneration = 0;
let resolveGeneration = 0;

const activeOrgLoadApi = computed(() => props.orgLoadApi || props.loadOrgTree);
const activeUserLoadApi = computed(() => props.userLoadApi || props.loadUsers);
const userFilters = computed(() => {
  const fixed = [
    selectorScope(activeUserLoadApi.value).filters,
    selectorScope(props.userSearchApi).filters,
  ];
  if (fixed.includes(null)) return null;
  return intersectFilters(
    ...fixed.map((item) => item ?? undefined),
    selectorFilters(props.userTypes, props.userCategories),
  );
});
const normalizedUserTypes = computed(() => userFilters.value?.inType || []);
const normalizedUserCategories = computed(
  () => userFilters.value?.inCategory || [],
);
const orgFilters = computed(() =>
  intersectFilters(
    selectorScope(activeOrgLoadApi.value).filters ?? undefined,
    selectorFilters(props.orgTypes, props.orgCategories),
  ),
);
const normalizedOrgTypes = computed(() => orgFilters.value?.inType || []);
const normalizedOrgCategories = computed(
  () => orgFilters.value?.inCategory || [],
);
const hasOrgFilters = computed(
  () =>
    !orgFilters.value ||
    !!(orgFilters.value.inType || orgFilters.value.inCategory),
);
const hasUserFilters = computed(
  () =>
    allowSelectUserByMode.value &&
    (!userFilters.value ||
      !!(
        normalizedUserTypes.value.length ||
        normalizedUserCategories.value.length
      )),
);
const hasFilters = computed(() => hasOrgFilters.value || hasUserFilters.value);
const compressed = ref(props.compressUnmatchedNodes);
watch(
  () => props.compressUnmatchedNodes,
  (value) => {
    compressed.value = value;
  },
);
const loadFailed = ref(false);
const searching = ref(false);
const searchFailed = ref(false);
const labels = ref<SelectorLabels>({});
const conditionsHint = computed(() => {
  const hint = selectorMatchHint(
    normalizedOrgTypes.value,
    normalizedOrgCategories.value,
    allowSelectUserByMode.value ? normalizedUserTypes.value : undefined,
    normalizedUserCategories.value,
    labels.value,
  );
  if (!orgFilters.value)
    return [hint, '组织筛选条件无交集'].filter(Boolean).join('\n');
  return allowSelectUserByMode.value && !userFilters.value
    ? [hint, '用户筛选条件无交集'].filter(Boolean).join('\n')
    : hint || undefined;
});
function matchesUser(record: UserOrgSelectorRecord) {
  return (
    !!userFilters.value &&
    matchesSelectorUser(
      record,
      normalizedUserTypes.value,
      normalizedUserCategories.value,
    )
  );
}
const matchHint = computed(() =>
  props.showMatchHint && !emptyText.value ? conditionsHint.value : undefined,
);
const normalizedRootOrgIds = computed(() => props.rootOrgIdList);
const allowSelectUserByMode = computed(() =>
  props.selectableTypes.includes('user'),
);
const effectiveMultiple = computed(() =>
  props.maxSelectCount === 1 ? false : props.multiple,
);
const independentOrgChecks = computed(
  () =>
    props.orgCheckStrictly &&
    effectiveMultiple.value &&
    !allowSelectUserByMode.value,
);
const noMatches = computed(
  () => hasFilters.value && hasLoadedOrgTree.value && !orgTreeData.value.length,
);
const needLabels = computed(() => props.showMatchHint || noMatches.value);
const emptyText = computed(() => {
  if (loading.value || searching.value) return '正在加载…';
  if (loadFailed.value || searchFailed.value) return '加载失败，请重试';
  if (searchValue.value.trim()) return '无搜索结果';
  return noMatches.value ? '无匹配的数据' : undefined;
});
const emptyHint = computed(() =>
  emptyText.value === '无匹配的数据'
    ? conditionsHint.value.replaceAll('\n', '；')
    : undefined,
);
// 空状态直接展示原因，避免原生悬停提示隐藏筛选条件。
function renderEmpty() {
  return h('span', { role: 'status', class: 'user-org-selector__empty' }, [
    h('span', { class: 'user-org-selector__empty-text' }, emptyText.value),
    emptyHint.value
      ? h(
          'span',
          { class: 'user-org-selector__empty-conditions' },
          `匹配条件：${emptyHint.value}`,
        )
      : undefined,
  ]);
}
// 类型取自枚举，类别取自字典（用户侧相反）。只加载当前需要展示的选项。
watch(
  () =>
    JSON.stringify([
      needLabels.value,
      normalizedOrgTypes.value,
      normalizedOrgCategories.value,
      normalizedUserTypes.value,
      normalizedUserCategories.value,
      allowSelectUserByMode.value,
      selectorScope(activeOrgLoadApi.value).tenantId,
    ]),
  (_, __, cleanup) => {
    let valid = true;
    cleanup(() => {
      valid = false;
    });
    labels.value = {};
    if (!needLabels.value) return;
    const base = '/com.levin.oak.base/V1/api';
    const load = async (
      field: keyof SelectorLabels,
      values: string[],
      code: string,
      isEnum: boolean,
    ) => {
      if (!values.length) return;
      try {
        const rows = await (isEnum ? fetchEnumOptions : fetchDictOptions)(
          'com.levin.oak.base.entities.' + code,
          base,
        );
        if (valid)
          labels.value[field] = Object.fromEntries(
            rows.map((row) => [String(row.value), String(row.label)]),
          );
      } catch {
        // 字典服务暂不可用不阻断候选请求，保留真实编码。
      }
    };
    void load('orgTypes', normalizedOrgTypes.value, 'Org$Type', true);
    void load(
      'orgCategories',
      normalizedOrgCategories.value,
      'Org.category',
      false,
    );
    if (allowSelectUserByMode.value) {
      void load('userTypes', normalizedUserTypes.value, 'User.type', false);
      void load(
        'userCategories',
        normalizedUserCategories.value,
        'User$Category',
        true,
      );
    }
  },
  { immediate: true },
);

const nodeMap = computed(() => {
  const map = new Map<string, UserOrgTreeSelectNode>();

  for (const node of flattenUserOrgTreeNodes(orgTreeData.value)) {
    map.set(node.key, node);
  }

  return map;
});

const selectedKeys = computed(() => {
  const values = toModelValueList(props.modelValue);

  return values
    .map((value) => getKeyFromModelValueItem(value))
    .filter(Boolean) as string[];
});

const treeValue = computed(() => {
  if (effectiveMultiple.value) {
    return selectedKeys.value;
  }

  return selectedKeys.value[0];
});

const validTreeData = computed(() => {
  const existingKeys = new Set(nodeMap.value.keys());
  const selectedGroup = buildSelectedRecordGroupNode(
    [...selectedRecordMap.value.values()],
    existingKeys,
  );

  function addSearchUsers(
    nodes: UserOrgTreeSelectNode[],
  ): UserOrgTreeSelectNode[] {
    return nodes.map((node) => ({
      ...node,
      children: mergeChildrenByKey(
        addSearchUsers(node.children || []),
        searchUsersByOrg.value.get(node.key) || [],
      ),
    }));
  }
  const nodes = addSearchUsers(orgTreeData.value);
  return selectedGroup ? [selectedGroup, ...nodes] : nodes;
});

const displayTreeData = computed(() =>
  compressed.value && hasOrgFilters.value
    ? compressSelectorPaths(validTreeData.value)
    : validTreeData.value,
);

function toggleCompression() {
  // 展开压缩段后恢复其内部层级，不改变真实树或触发加载器。
  if (compressed.value) {
    const expanded = new Set(treeExpandedKeys.value);
    for (const node of flattenUserOrgTreeNodes(displayTreeData.value)) {
      if (expanded.has(node.key))
        node.collapsedKeys?.forEach((key) => expanded.add(key));
    }
    treeExpandedKeys.value = [...expanded];
  }
  compressed.value = !compressed.value;
}
const renderDropdown: NonNullable<TreeSelectProps['dropdownRender']> = ({
  menuNode,
} = {}) => {
  return h('div', [
    showCompression.value &&
      h('div', { class: 'user-org-selector__tools' }, [
        h(
          'button',
          {
            type: 'button',
            'aria-label': '压缩层级',
            'aria-pressed': compressed.value,
            class: 'user-org-selector__compress',
            onMousedown: (e: MouseEvent) => {
              e.preventDefault();
              e.stopPropagation();
            },
            onClick: (e: MouseEvent) => {
              e.stopPropagation();
              toggleCompression();
            },
          },
          [h('span', { 'aria-hidden': true }), '压缩层级'],
        ),
      ]),
    // “全部”和已选回显可能让树组件跳过空状态。
    noMatches.value &&
      dropdownTreeData.value.length > 0 &&
      !searchValue.value &&
      renderEmpty(),
    menuNode,
  ]);
};

// 仅下拉查询使用。清空节点不加入业务节点索引或已选记录。
const clearKey = 'query:clear';
const dropdownTreeData = computed(() => {
  const title = props.allLabel;
  if (!title) return displayTreeData.value;
  return [
    { title, label: title, key: clearKey, value: clearKey, isLeaf: true },
    ...displayTreeData.value,
  ];
});

const inlineTreeData = computed(() => {
  const keyword = searchValue.value.trim().toLocaleLowerCase();
  if (!keyword) return displayTreeData.value;

  // 手机候选树只保留命中节点及其祖先，避免搜索时出现无关长列表。
  function filterNodes(
    nodes: UserOrgTreeSelectNode[],
  ): UserOrgTreeSelectNode[] {
    return nodes.flatMap((node) => {
      const children = filterNodes(node.children || []);
      const matches = matchesPinyinFuzzySearch(
        keyword,
        String(node.pathTitle || node.title || ''),
      );
      return matches || children.length > 0
        ? [{ ...node, children: matches ? node.children : children }]
        : [];
    });
  }

  return filterNodes(displayTreeData.value);
});

// 只有当前候选可见且加载成功时才提供压缩层级，空状态不保留工具栏。
const showCompression = computed(
  () =>
    hasOrgFilters.value &&
    hasLoadedOrgTree.value &&
    !loading.value &&
    !searching.value &&
    !loadFailed.value &&
    !searchFailed.value &&
    !noMatches.value &&
    orgTreeData.value.length > 0 &&
    inlineTreeData.value.length > 0,
);

onMounted(() => {
  // 内嵌树随手机抽屉挂载，打开后才读取授权候选，不再依赖第二层下拉事件。
  if (props.inline)
    void handleDropdownVisibleChange(true).catch(() => undefined);
});

onBeforeUnmount(() => {
  setPopupTracking(false);
  orgTreeGeneration++;
  resolveGeneration++;
  searchGeneration++;
  clearTimeout(searchTimer);
});

watch(
  () => props.selectedRecords,
  (records) => {
    mergeSelectedRecords(records || []);
  },
  {
    deep: true,
    immediate: true,
  },
);

watch(
  () => props.autoExpandOrgIds,
  () => {
    if (hasLoadedOrgTree.value) expandConfiguredOrgPaths();
  },
  { deep: true },
);

watch(
  () => [props.modelValue, props.loadOnInitialValue] as const,
  async () => {
    if (
      props.loadOnInitialValue &&
      toModelValueList(props.modelValue).length > 0 &&
      !hasLoadedOrgTree.value &&
      !loading.value
    ) {
      try {
        await loadOrgTree();
      } catch {
        // 加载器已提示错误；下次展开仍允许重试，原始 ID 保留。
      }
      return;
    }
    await resolveMissingSelectedRecords();
  },
  {
    deep: true,
    immediate: true,
  },
);

watch(
  // 只比较序列化后的条件值。深度监听会在父组件重新创建同值数组时循环请求。
  () =>
    JSON.stringify([
      props.maxLoadDeep,
      props.onlyLeafNode,
      props.onlyNotLeafNode,
      props.orgLoadMode,
      orgFilters.value,
      userFilters.value,
      selectorScope(activeOrgLoadApi.value).tenantId,
      selectorScope(activeUserLoadApi.value).tenantId,
      props.userApiModuleBase,
      props.userListPath,
      props.rootOrgIdList,
      props.selectableTypes,
      props.tenantOptions,
      props.showTenantNodes,
    ]),
  () => {
    orgTreeGeneration++;
    resolveGeneration++;
    selectedRecordMap.value = new Map();
    mergeSelectedRecords(props.selectedRecords);
    loadedOrgNodeKeys.value = new Set();
    treeExpandedKeys.value = [];
    expandedKeysBeforeSearch.value = undefined;
    loadingOrgNodeKeys.value = new Set();
    searchGeneration++;
    searching.value = false;
    searchFailed.value = false;
    clearTimeout(searchTimer);
    searchUsersByOrg.value = new Map();
    // 首次进入保持空候选，只有已打开过选择器时才随配置变化刷新。
    if (hasLoadedOrgTree.value || orgTreeLoadPromise) {
      hasLoadedOrgTree.value = false;
      orgTreeData.value = [];
      orgTreeLoadPromise = undefined;
      void loadOrgTree().catch(() => undefined);
      if (searchValue.value.trim()) handleSearch(searchValue.value);
    }
  },
);

warnInvalidSelectorOptions();

async function handleDropdownVisibleChange(visible: boolean) {
  if (!props.inline) setPopupTracking(visible);
  // 候选树只在用户首次展开时请求，避免页面切换产生无效组织请求。
  if (visible && !hasLoadedOrgTree.value && !loading.value) {
    await loadOrgTree();
  }

  emit('dropdown-visible-change', visible);
}

function loadOrgTree() {
  if (orgTreeLoadPromise) return orgTreeLoadPromise;
  const pending = performLoadOrgTree(orgTreeGeneration).finally(() => {
    if (orgTreeLoadPromise === pending) orgTreeLoadPromise = undefined;
  });
  orgTreeLoadPromise = pending;
  return pending;
}

async function performLoadOrgTree(generation: number) {
  loading.value = true;
  loadFailed.value = false;

  try {
    const noCandidates =
      !orgFilters.value ||
      (!userFilters.value &&
        props.selectableTypes.every((kind) => kind === 'user'));
    const data = noCandidates
      ? []
      : activeOrgLoadApi.value
        ? await activeOrgLoadApi.value(buildOrgLoadContext())
        : await rbacService.fetchAuthorizedOrgTree({
            ...orgFilters.value,
            assembleTree: true,
            rootOrgIdList: normalizedRootOrgIds.value,
          });

    if (generation !== orgTreeGeneration) return;

    const orgNodes = buildUserOrgSelectorOrgTree(data || [], {
      maxLoadDeep: props.maxLoadDeep,
      onlyLeafNode: props.onlyLeafNode,
      onlyNotLeafNode: props.onlyNotLeafNode,
      onlyShowTypeMatchNode: hasOrgFilters.value,
      orgLoadMode: props.orgLoadMode,
      orgTypes: normalizedOrgTypes.value,
      orgCategories: normalizedOrgCategories.value,
      selectableTypes: props.selectableTypes,
    });
    // 平台用户才按租户包装组织根；租户名称优先取组织返回值，缺失时使用授权租户候选补齐。
    if (props.showTenantNodes) {
      const names = new Map(
        props.tenantOptions.map((item) => [String(item.value), item.label]),
      );
      const groups = new Map<string, UserOrgTreeSelectNode[]>();
      for (const node of orgNodes) {
        const tenantId = node.tenantId || '__platform__';
        groups.set(tenantId, [...(groups.get(tenantId) || []), node]);
      }
      orgTreeData.value = [...groups.entries()].map(([tenantId, children]) =>
        toUserOrgTreeSelectNode(
          {
            id: tenantId,
            kind: 'tenant',
            name:
              tenantId === '__platform__'
                ? '平台组织'
                : children.find((node) => node.tenantName)?.tenantName ||
                  names.get(tenantId) ||
                  `租户 ${tenantId}`,
            tenantId: tenantId === '__platform__' ? undefined : tenantId,
          },
          { children, selectable: props.selectableTypes.includes('tenant') },
        ),
      );
    } else {
      orgTreeData.value = orgNodes;
    }
    hasLoadedOrgTree.value = true;
    emit(
      'loaded',
      flattenUserOrgTreeNodes(orgTreeData.value).filter(
        (node) => node.kind === 'org' && node.selectable === true,
      ),
    );
    const keyword = searchValue.value.trim().toLocaleLowerCase();
    treeExpandedKeys.value = keyword
      ? getSearchExpandedKeys(orgTreeData.value, keyword)
      : [];
    if (!keyword) expandConfiguredOrgPaths();
    loadedOrgNodeKeys.value = new Set();
  } catch (error) {
    if (generation !== orgTreeGeneration) return;
    orgTreeData.value = [];
    loadFailed.value = true;
    notifyApiErrorOnce(error);
    throw error;
  } finally {
    if (generation === orgTreeGeneration) {
      loading.value = false;
      await resolveMissingSelectedRecords();
    }
  }
}

async function handleLoadData(treeNode: Record<string, any>) {
  const key = String(treeNode.key || treeNode.value || '');
  const node = nodeMap.value.get(key);

  if (!node || node.kind !== 'org') {
    return;
  }

  if (loadedOrgNodeKeys.value.has(key) || loadingOrgNodeKeys.value.has(key)) {
    return;
  }

  const generation = orgTreeGeneration;
  const nextLoadingKeys = new Set(loadingOrgNodeKeys.value);
  nextLoadingKeys.add(key);
  loadingOrgNodeKeys.value = nextLoadingKeys;

  try {
    const orgChildren =
      props.orgLoadMode === 'lazy' && !node.loadAttempted && !node.isLeaf
        ? await loadOrgChildren(node)
        : [];
    if (generation !== orgTreeGeneration) return;
    const users =
      node.canLoadUsers && userFilters.value ? await loadUsersForOrg(node) : [];
    if (generation !== orgTreeGeneration) return;
    const userNodes = users
      .filter((item) => !item.orgId || String(item.orgId) === node.id)
      .map((item) => normalizeUserSelectorRecord(item, node))
      .filter((record) => record.id)
      .filter(matchesUser)
      .map((record) =>
        toUserOrgTreeSelectNode(record, {
          isLeaf: true,
          selectable: allowSelectUserByMode.value,
        }),
      );

    node.children = mergeChildrenByKey(node.children || [], [
      ...orgChildren,
      ...userNodes,
    ]);
    node.loadAttempted = true;
    node.pendingChildren = false;
    node.hasChildren = node.children.length > 0;
    node.isLeaf = node.children.length === 0;
    orgTreeData.value = hasFilters.value
      ? pruneSelectorPaths(
          orgTreeData.value,
          hasUserFilters.value && !props.selectableTypes.includes('org'),
        )
      : [...orgTreeData.value];
    mergeSelectedRecords(userNodes);
    loadedOrgNodeKeys.value = new Set([key, ...loadedOrgNodeKeys.value]);
  } catch (error) {
    if (generation !== orgTreeGeneration) return;
    notifyApiErrorOnce(error);
    throw error;
  } finally {
    const nextLoadingKeys = new Set(loadingOrgNodeKeys.value);
    nextLoadingKeys.delete(key);
    if (generation === orgTreeGeneration)
      loadingOrgNodeKeys.value = nextLoadingKeys;
  }
}

async function loadUsersForOrg(org: UserOrgSelectorRecord) {
  if (activeUserLoadApi.value) {
    return activeUserLoadApi.value({
      org,
      orgId: org.id,
      userTypes: normalizedUserTypes.value,
      userCategories: normalizedUserCategories.value,
    });
  }

  const result = await fetchCrudList<Record<string, any>>(
    props.userListPath,
    {
      enable: true,
      ...selectorFilters(
        normalizedUserTypes.value,
        normalizedUserCategories.value,
      ),
      loadOrg: true,
      orgId: org.id,
      pageIndex: 1,
      pageSize: props.userPageSize,
    },
    props.userApiModuleBase,
    {
      // 候选用户必须按当前展开组织查询，不能被全局选择状态反向覆盖。
      globalUserOrgContext: { orgIds: [org.id] },
    },
  );

  return result.items || [];
}

async function loadOrgChildren(org: UserOrgTreeSelectNode) {
  const data = activeOrgLoadApi.value
    ? await activeOrgLoadApi.value(
        buildOrgLoadContext({
          depth: (org.depth || 1) + 1,
          parentOrg: org,
          parentOrgId: org.id,
        }),
      )
    : await rbacService.fetchAuthorizedOrgTree({
        ...orgFilters.value,
        assembleTree: true,
        rootOrgIdList: [org.id],
      });

  const childData = extractLazyOrgChildren(data || [], org.id);

  return buildUserOrgSelectorOrgTree(childData, {
    depth: (org.depth || 1) + 1,
    maxLoadDeep: props.maxLoadDeep,
    onlyLeafNode: props.onlyLeafNode,
    onlyNotLeafNode: props.onlyNotLeafNode,
    onlyShowTypeMatchNode: hasOrgFilters.value,
    orgLoadMode: props.orgLoadMode,
    orgTypes: normalizedOrgTypes.value,
    orgCategories: normalizedOrgCategories.value,
    selectableTypes: props.selectableTypes,
  });
}

function extractLazyOrgChildren(
  data: Record<string, any>[],
  parentOrgId: string,
) {
  if (data.length === 1 && String(data[0]?.id ?? '') === parentOrgId) {
    const children =
      data[0]?.children ||
      data[0]?.childList ||
      data[0]?.subList ||
      data[0]?.orgList ||
      [];

    return Array.isArray(children) ? children : [];
  }

  return data;
}

function buildOrgLoadContext(
  extra: Partial<{
    depth: number;
    parentOrg: UserOrgSelectorRecord;
    parentOrgId: string;
  }> = {},
) {
  const rootOrgIdList = normalizedRootOrgIds.value;

  return {
    depth: extra.depth || 1,
    maxLoadDeep: props.maxLoadDeep,
    selectableTypes: props.selectableTypes,
    onlyLeafNode: props.onlyLeafNode,
    onlyNotLeafNode: props.onlyNotLeafNode,
    onlyShowTypeMatchNode: hasOrgFilters.value,
    orgLoadMode: props.orgLoadMode,
    orgTypes: normalizedOrgTypes.value,
    orgCategories: normalizedOrgCategories.value,
    parentOrg: extra.parentOrg,
    parentOrgId: extra.parentOrgId,
    rootOrgIdList,
  };
}

// TreeSelect 独立勾选时返回带标签的对象；对外仍只按受信节点键解析记录。
function handleChange(value?: string | Array<string | { value: string }>) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  const clear =
    props.allLabel &&
    values.some(
      (item) => (typeof item === 'string' ? item : item.value) === clearKey,
    );
  const records = enforceSelectionLimit(
    (clear ? [] : values)
      .map((item) =>
        getRecordByKey(typeof item === 'string' ? item : item.value),
      )
      .filter(Boolean) as UserOrgSelectorRecord[],
  );

  mergeSelectedRecords(records);

  const nextValue =
    props.valueMode === 'record'
      ? getRecordModelValue(records)
      : getIdModelValue(records);

  emit('update:modelValue', nextValue);
  emit('update:selectedRecords', records);
  emit(
    'change',
    effectiveMultiple.value ? records : records[0] || null,
    nextValue,
  );
}

function getRecordModelValue(records: UserOrgSelectorRecord[]) {
  if (effectiveMultiple.value) {
    return records;
  }

  return records[0] || null;
}

function getIdModelValue(records: UserOrgSelectorRecord[]) {
  if (effectiveMultiple.value) {
    return records.map((record) => record.id);
  }

  return records[0]?.id;
}

function warnInvalidSelectorOptions() {
  if (props.onlyLeafNode && props.onlyNotLeafNode) {
    console.warn(
      '[UserOrgSelector] onlyLeafNode and onlyNotLeafNode cannot both be true.',
    );
  }
}

function enforceSelectionLimit(records: UserOrgSelectorRecord[]) {
  const result = limitUserOrgSelectorRecords(records, props.maxSelectCount);

  if (result.limited && props.maxSelectCount > 1) {
    message.warning(`最多只能选择 ${props.maxSelectCount} 项`);
  }

  return result.records;
}

function toModelValueList(value: UserOrgSelectorModelValue) {
  if (Array.isArray(value)) {
    return value;
  }

  return value === undefined || value === null || value === '' ? [] : [value];
}

function getKeyFromModelValueItem(
  value: string | UserOrgSelectorRecord,
): string | undefined {
  if (typeof value === 'object') {
    rememberSelectedRecord(value);
    return encodeUserOrgSelectorKey(value.kind, value.id);
  }

  const normalizedValue = String(value || '');

  if (decodeUserOrgSelectorKey(normalizedValue)) {
    return normalizedValue;
  }

  const record = getKnownRecordById(normalizedValue);

  if (record) {
    return encodeUserOrgSelectorKey(record.kind, record.id);
  }

  if (props.selectableTypes.length === 1) {
    return encodeUserOrgSelectorKey(props.selectableTypes[0]!, normalizedValue);
  }

  return undefined;
}

function getRecordByKey(key: string) {
  const node = nodeMap.value.get(key);

  if (node) {
    if (node.disabled || node.selectable === false) return;
    return toRecord(node);
  }

  for (const users of searchUsersByOrg.value.values()) {
    const match = users.find((user) => user.key === key);
    if (match) return toRecord(match);
  }

  const decoded = decodeUserOrgSelectorKey(key);

  if (!decoded) {
    return undefined;
  }

  return selectedRecordMap.value.get(
    encodeUserOrgSelectorKey(decoded.kind, decoded.id),
  );
}

function getKnownRecordById(id: string) {
  for (const record of selectedRecordMap.value.values()) {
    if (record.id === id) {
      return record;
    }
  }

  for (const node of nodeMap.value.values()) {
    if (node.id === id) {
      return toRecord(node);
    }
  }
}

function toRecord(
  node: UserOrgSelectorRecord | UserOrgTreeSelectNode,
): UserOrgSelectorRecord {
  return {
    id: node.id,
    kind: node.kind,
    name: node.name,
    orgId: node.orgId,
    orgName: node.orgName,
    raw: node.raw,
    tenantId: node.tenantId,
    type: node.type,
  };
}

function rememberSelectedRecord(record: UserOrgSelectorRecord) {
  if (!record?.id || !record.kind) {
    return;
  }

  const key = encodeUserOrgSelectorKey(record.kind, record.id);
  const nextMap = new Map(selectedRecordMap.value);
  nextMap.set(key, toRecord(record));
  selectedRecordMap.value = nextMap;
}

function mergeSelectedRecords(records: UserOrgSelectorRecord[]) {
  if (records.length === 0) {
    return;
  }

  const nextMap = new Map(selectedRecordMap.value);

  for (const record of records) {
    if (!record?.id || !record.kind) {
      continue;
    }

    nextMap.set(
      encodeUserOrgSelectorKey(record.kind, record.id),
      toRecord(record),
    );
  }

  selectedRecordMap.value = nextMap;
}

async function resolveMissingSelectedRecords() {
  const generation = ++resolveGeneration;
  if (!props.resolveRecords) {
    return;
  }

  const unresolvedIds = toModelValueList(props.modelValue)
    .filter((value): value is string => typeof value === 'string')
    .filter((value) => !decodeUserOrgSelectorKey(value))
    .filter((value) => !getKnownRecordById(value));

  if (unresolvedIds.length === 0) {
    return;
  }

  const records = await props.resolveRecords([...new Set(unresolvedIds)]);
  if (generation === resolveGeneration) mergeSelectedRecords(records || []);
}

function mergeChildrenByKey(
  oldChildren: UserOrgTreeSelectNode[],
  newChildren: UserOrgTreeSelectNode[],
) {
  const map = new Map<string, UserOrgTreeSelectNode>();

  for (const child of oldChildren) {
    map.set(child.key, child);
  }

  for (const child of newChildren) {
    map.set(child.key, child);
  }

  return [...map.values()];
}

function getSearchExpandedKeys(
  nodes: UserOrgTreeSelectNode[],
  keyword: string,
  ancestorKeys: string[] = [],
) {
  const expandedKeys = new Set<string>();

  for (const node of nodes) {
    const isMatched = matchesPinyinFuzzySearch(
      keyword,
      String(node.title || ''),
    );
    const nextAncestorKeys = [...ancestorKeys, node.key];

    if (isMatched) {
      ancestorKeys.forEach((key) => expandedKeys.add(key));
      if (node.children?.length) {
        expandedKeys.add(node.key);
      }
    }

    getSearchExpandedKeys(
      node.children || [],
      keyword,
      nextAncestorKeys,
    ).forEach((key) => expandedKeys.add(key));
  }

  return [...expandedKeys];
}

function expandConfiguredOrgPaths() {
  if (searchValue.value || props.autoExpandOrgIds.length === 0) return;
  const ids = new Set(props.autoExpandOrgIds.map(String));
  const expanded = new Set(treeExpandedKeys.value);
  function visit(nodes: UserOrgTreeSelectNode[], ancestors: string[]) {
    for (const node of nodes) {
      if (node.kind === 'org' && ids.has(String(node.id))) {
        ancestors.forEach((key) => expanded.add(key));
        if (node.children?.length) expanded.add(node.key);
      }
      visit(node.children || [], [...ancestors, node.key]);
    }
  }
  visit(orgTreeData.value, []);
  treeExpandedKeys.value = [...expanded];
}

function getNodeTitleParts(title: string) {
  const keyword = searchValue.value.trim();

  if (!keyword) {
    return [{ highlighted: false, text: title }];
  }

  const normalizedTitle = title.toLocaleLowerCase();
  const normalizedKeyword = keyword.toLocaleLowerCase();
  const parts: Array<{ highlighted: boolean; text: string }> = [];
  let offset = 0;
  let matchIndex = normalizedTitle.indexOf(normalizedKeyword, offset);

  while (matchIndex >= 0) {
    if (matchIndex > offset) {
      parts.push({ highlighted: false, text: title.slice(offset, matchIndex) });
    }
    parts.push({
      highlighted: true,
      text: title.slice(matchIndex, matchIndex + keyword.length),
    });
    offset = matchIndex + keyword.length;
    matchIndex = normalizedTitle.indexOf(normalizedKeyword, offset);
  }

  if (offset < title.length) {
    parts.push({ highlighted: false, text: title.slice(offset) });
  }

  return parts.length > 0 ? parts : [{ highlighted: false, text: title }];
}

const activeUserSearchApi = computed(() => {
  if (props.userSearchApi) return props.userSearchApi;
  // 自定义人员加载器可能另有限制，不能切换到不带范围的默认搜索。
  if (
    activeUserLoadApi.value ||
    !(
      normalizedUserTypes.value.length ||
      normalizedUserCategories.value.length ||
      normalizedOrgTypes.value.length ||
      normalizedOrgCategories.value.length
    )
  )
    return;
  return async ({ orgId, keyword }: { orgId: string; keyword: string }) => {
    const result = await fetchCrudList<Record<string, any>>(
      props.userListPath,
      {
        enable: true,
        orgId,
        containsName: keyword,
        ...userFilters.value,
        pageIndex: 1,
        pageSize: props.userPageSize,
      },
      props.userApiModuleBase,
      { globalUserOrgContext: { orgIds: [orgId] } },
    );
    return result.items || [];
  };
});

function handleSearch(value: string) {
  const query = value.trim();
  const keyword = query.toLocaleLowerCase();
  const generation = ++searchGeneration;
  searching.value = false;
  searchFailed.value = false;
  clearTimeout(searchTimer);
  searchUsersByOrg.value = new Map();

  if (!keyword) {
    searchValue.value = '';
    treeExpandedKeys.value = expandedKeysBeforeSearch.value || [];
    expandedKeysBeforeSearch.value = undefined;
    return;
  }

  if (!searchValue.value) {
    expandedKeysBeforeSearch.value = [...treeExpandedKeys.value];
  }

  searchValue.value = value;
  treeExpandedKeys.value = getSearchExpandedKeys(orgTreeData.value, keyword);
  if (
    activeUserSearchApi.value &&
    userFilters.value &&
    allowSelectUserByMode.value &&
    keyword.length <= 128
  ) {
    searching.value = true;
    searchTimer = setTimeout(() => void searchUsers(query, generation), 300);
  }
}

async function searchUsers(
  keyword: string,
  generation: number,
  guard?: () => void,
) {
  try {
    if (!hasLoadedOrgTree.value) await loadOrgTree();
    if (generation !== searchGeneration) return;
    const results = new Map<string, UserOrgTreeSelectNode[]>();
    const orgs = flattenUserOrgTreeNodes(orgTreeData.value).filter(
      (node) => node.kind === 'org' && node.canLoadUsers,
    );
    if (guard && orgs.length > 30)
      throw new Error('组织过多，请先缩小范围或手动选择');
    for (const org of orgs) {
      guard?.();
      const users = await activeUserSearchApi.value!({
        orgId: org.id,
        keyword,
        ...(normalizedUserTypes.value.length
          ? { userTypes: normalizedUserTypes.value }
          : {}),
        ...(normalizedUserCategories.value.length
          ? { userCategories: normalizedUserCategories.value }
          : {}),
      });
      if (generation !== searchGeneration) return;
      results.set(
        org.key,
        users
          .filter((item) => !item.orgId || String(item.orgId) === org.id)
          .map((item) => normalizeUserSelectorRecord(item, org))
          .filter((item) => item.id)
          .filter(matchesUser)
          .map((item) =>
            toUserOrgTreeSelectNode(item, { isLeaf: true, selectable: true }),
          ),
      );
    }
    guard?.();
    if (generation !== searchGeneration) return;
    searchUsersByOrg.value = results;
    treeExpandedKeys.value = getSearchExpandedKeys(
      validTreeData.value,
      keyword,
    );
  } catch (error) {
    if (guard) throw new Error('候选加载未完成，请手动选择');
    if (generation === searchGeneration) {
      searchFailed.value = true;
      notifyApiErrorOnce(error);
    }
  } finally {
    if (generation === searchGeneration) searching.value = false;
  }
}

// 仅在当前选择器的授权候选中按名称解析。禁止把用户输入当作 ID。
async function resolveVisibleNames(names: string[], check: () => void) {
  if (props.disabled || (!effectiveMultiple.value && names.length !== 1))
    throw new Error('选择器当前不可用');
  const generation = ++searchGeneration;
  searching.value = false;
  searchFailed.value = false;
  clearTimeout(searchTimer);
  if (!hasLoadedOrgTree.value) await loadOrgTree();
  const ids = [];
  for (const name of names) {
    check();
    if (
      allowSelectUserByMode.value &&
      activeUserSearchApi.value &&
      userFilters.value
    )
      await searchUsers(name, generation, check);
    check();
    if (props.disabled || generation !== searchGeneration)
      throw new Error('候选已变化');
    const candidates = [
      ...flattenUserOrgTreeNodes(orgTreeData.value),
      ...[...searchUsersByOrg.value.values()].flat(),
    ];
    const matches = new Map(
      candidates
        .filter(
          (node) =>
            node.selectable &&
            !node.disabled &&
            props.selectableTypes.includes(node.kind) &&
            (node.name === name || node.title === name),
        )
        .map((node) => [node.key, node]),
    );
    if (matches.size !== 1) throw new Error('候选缺失或重名，请在选择器中核对');
    const node = [...matches.values()][0]!;
    rememberSelectedRecord(toRecord(node));
    ids.push(node.id);
  }
  return effectiveMultiple.value ? ids : ids[0];
}
defineExpose({ resolveVisibleNames });
function filterTreeNode(input: string, node: Record<string, any>) {
  return matchesPinyinFuzzySearch(
    input,
    String(node.pathTitle || node.title || ''),
  );
}

function handleInlineSelect(keys: Array<number | string>) {
  handleChange(keys.map(String));
}

function handleInlineCheck(
  keys: Array<number | string> | { checked: Array<number | string> },
) {
  handleChange((Array.isArray(keys) ? keys : keys.checked).map(String));
}

function handleInlineExpand(keys: Array<number | string>) {
  treeExpandedKeys.value = keys.map(String);
}
</script>

<template>
  <!-- 手机抽屉直接展示搜索和候选树，避免键盘出现时第二层浮动列表盖住输入框。 -->
  <div
    v-if="inline"
    :title="matchHint"
    class="user-org-selector__inline"
    :class="{ 'user-org-selector__action-only': actionOnly }"
  >
    <input
      v-if="showSearch"
      :value="searchValue"
      aria-label="搜索用户或组织"
      class="user-org-selector__inline-search"
      placeholder="搜索用户或组织"
      type="search"
      @input="handleSearch(($event.target as HTMLInputElement).value)"
    />
    <button
      v-if="showCompression"
      type="button"
      aria-label="压缩层级"
      :aria-pressed="compressed"
      class="user-org-selector__compress"
      @click="toggleCompression"
    >
      <span aria-hidden="true"></span>压缩层级
    </button>
    <div
      class="user-org-selector__inline-tree"
      data-testid="user-org-selector-inline-tree"
    >
      <component
        :is="renderEmpty"
        v-if="emptyText && (!inlineTreeData.length || noMatches)"
      />
      <Tree
        :checkable="effectiveMultiple && !actionOnly"
        :check-strictly="independentOrgChecks"
        :checked-keys="effectiveMultiple ? selectedKeys : []"
        :disabled="disabled"
        :expanded-keys="treeExpandedKeys"
        :load-data="handleLoadData"
        :selectable="!effectiveMultiple && !actionOnly"
        :selected-keys="effectiveMultiple ? [] : selectedKeys"
        :tree-data="inlineTreeData"
        @check="handleInlineCheck"
        @expand="handleInlineExpand"
        @select="handleInlineSelect"
      >
        <template #title="node">
          <span
            class="user-org-selector__node-title"
            :title="node.pathTitle"
            :class="[
              {
                'user-org-selector__disabled-org-title':
                  node.kind === 'org' && node.disabled,
              },
            ]"
          >
            <IconifyIcon
              v-if="showNodeIcons"
              :icon="getUserOrgSelectorNodeIcon(node)"
              class="user-org-selector__node-icon"
            />
            <span class="user-org-selector__node-label">
              <template
                v-for="(part, index) in getNodeTitleParts(
                  String(node.title || ''),
                )"
                :key="`${node.key}-${index}`"
              >
                <mark
                  v-if="part.highlighted"
                  class="user-org-selector__node-highlight"
                >
                  {{ part.text }}
                </mark>
                <template v-else>{{ part.text }}</template>
              </template>
            </span>
            <span
              v-if="actionOnly && node.kind === 'org'"
              class="user-org-selector__node-action"
              @click.stop
              @mousedown.stop
            >
              <slot name="org-action" :node="node"></slot>
            </span>
          </span>
        </template>
      </Tree>
    </div>
  </div>
  <div v-else ref="selectorRoot" :title="matchHint" class="w-full">
    <TreeSelect
      v-bind="selectViewport.tree"
      :allow-clear="allowClear"
      :disabled="disabled"
      :filter-tree-node="filterTreeNode"
      :load-data="handleLoadData"
      :loading="loading"
      :multiple="effectiveMultiple"
      :dropdown-match-select-width="false"
      :dropdown-render="hasFilters ? renderDropdown : undefined"
      :not-found-content="emptyText ? renderEmpty() : undefined"
      :data-query-all="allLabel ? true : undefined"
      :placeholder="placeholder"
      :popup-class-name="`user-org-selector__dropdown ${dropdownClass}`"
      :show-search="showSearch"
      :tree-checkable="effectiveMultiple"
      :tree-check-strictly="independentOrgChecks"
      :tree-data="dropdownTreeData"
      :value="treeValue"
      :virtual="false"
      class="w-full"
      tree-node-filter-prop="title"
      v-model:tree-expanded-keys="treeExpandedKeys"
      @change="handleChange"
      @dropdown-visible-change="handleDropdownVisibleChange"
      @search="handleSearch"
    >
      <template #title="node">
        <span
          class="user-org-selector__node-title"
          :title="node.pathTitle"
          :class="[
            {
              'user-org-selector__disabled-org-title':
                node.kind === 'org' && node.disabled,
            },
          ]"
        >
          <IconifyIcon
            v-if="showNodeIcons && node.key !== clearKey"
            :icon="getUserOrgSelectorNodeIcon(node)"
            class="user-org-selector__node-icon"
          />
          <span>
            <template
              v-for="(part, index) in getNodeTitleParts(
                String(node.title || ''),
              )"
              :key="`${node.key}-${index}`"
            >
              <mark
                v-if="part.highlighted"
                class="user-org-selector__node-highlight"
              >
                {{ part.text }}
              </mark>
              <template v-else>{{ part.text }}</template>
            </template>
          </span>
        </span>
      </template>
    </TreeSelect>
  </div>
</template>

<style>
.user-org-selector__tools {
  display: flex;
  justify-content: flex-end;
  border-bottom: 1px solid hsl(var(--border));
  padding: 0.25rem 0.5rem;
}
.user-org-selector__compress {
  display: inline-flex;
  align-self: flex-end;
  align-items: center;
  gap: 0.375rem;
  color: hsl(var(--foreground));
  cursor: pointer;
  background: transparent;
  border: none;
  padding: 0.25rem;
  font-size: 0.8125rem;
}
.user-org-selector__compress span {
  display: flex;
  align-items: center;
  padding: 0.125rem;
  width: 1.75rem;
  height: 1rem;
  background: hsl(var(--muted-foreground));
  border-radius: 1rem;
}
.user-org-selector__compress span::before {
  content: '';
  background: hsl(var(--background));
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
}
.user-org-selector__compress[aria-pressed='true'] span {
  justify-content: flex-end;
  background: hsl(var(--primary));
}
.user-org-selector__empty {
  display: block;
  padding: 0.75rem;
  text-align: center;
  color: hsl(var(--muted-foreground));
}

/* 空状态分成结果与原因两行，长条件在窄面板内自然换行。 */
.user-org-selector__empty-text,
.user-org-selector__empty-conditions {
  display: block;
}
.user-org-selector__empty-conditions {
  margin-top: 0.375rem;
  font-size: 0.8125rem;
  white-space: normal;
  overflow-wrap: anywhere;
}

.user-org-selector__inline {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 0;
  width: 100%;
}

.user-org-selector__inline-search {
  flex: 0 0 auto;
  min-height: 2.75rem;
  width: 100%;
  padding: 0 0.75rem;
  color: hsl(var(--foreground));
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  outline: none;
}

.user-org-selector__inline-search:focus {
  border-color: hsl(var(--primary));
}

.user-org-selector__inline-tree {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

/* 权限分配节点占满整行，节点操作始终贴齐树的右边界。 */
.user-org-selector__action-only .ant-tree,
.user-org-selector__action-only .ant-tree-list-holder-inner,
.user-org-selector__action-only .ant-tree-treenode {
  width: 100%;
}

.user-org-selector__action-only .ant-tree-node-content-wrapper {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
}

.user-org-selector__action-only .ant-tree-treenode-motion {
  width: 100%;
}

.user-org-selector__action-only .ant-tree-title {
  flex: 1 1 0%;
  min-width: 0;
}

.user-org-selector__action-only .user-org-selector__node-title {
  display: flex;
  width: 100%;
  min-width: 0;
}

.user-org-selector__action-only .user-org-selector__node-label {
  overflow: hidden;
  text-overflow: ellipsis;
}

.user-org-selector__node-action {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 0 0 auto;
  margin-left: auto;
}

.user-org-selector__inline .ant-tree-treenode {
  min-height: 2.75rem;
  align-items: center;
}

.user-org-selector__node-title {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
}

.user-org-selector__node-icon {
  flex: 0 0 auto;
  font-size: 1em;
}

.user-org-selector__disabled-org-title {
  color: hsl(var(--foreground) / 0.6667);
}

.user-org-selector__node-highlight {
  padding: 0;
  color: inherit;
  background: hsl(var(--primary) / 0.16);
  border-radius: 0.125rem;
}

/* 公共组织与用户树：候选区自行滚动，避免深层节点挤压中文标题。 */
.user-org-selector__dropdown {
  width: max-content !important;
  max-width: min(40rem, calc(100vw - 2rem));
}

.user-org-selector__dropdown .ant-select-tree-list-holder {
  max-height: inherit !important;
  overflow: auto !important;
}

.user-org-selector__dropdown .ant-select-tree-list-holder-inner {
  display: inline-block;
  min-width: 100%;
  width: max-content;
}

.user-org-selector__dropdown .ant-select-tree-node-content-wrapper {
  white-space: nowrap;
}
</style>

<style scoped>
:deep(
  [data-query-all]:not(.ant-select-disabled) .ant-select-selection-placeholder
) {
  color: hsl(var(--foreground));
  opacity: 1;
}
</style>
