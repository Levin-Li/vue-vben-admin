<script lang="ts" setup>
import { designModalWidth } from './design-scale';
import { toDesignRem } from '@vben-core/foundation/shared/utils';
import type {
  DataAttrValuePermission,
  PermissionTreeNode,
  PermissionTreeNodeType,
  RbacDataAttrGroup,
  RbacMenuNode,
  RbacModuleNode,
  RbacResourceNode,
  RbacTypeNode,
} from './data-permission-types';

import { computed, h, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { Checkbox, message, Modal, Radio, Tooltip } from 'ant-design-vue';

import { RbacPermissionMatchUtils } from '../rbac-permission-match';
import ApiScopedDataPermissions from './api-scoped-data-permissions.vue';
import {
  mergedApiScopedGrant,
  projectOperationPermission,
  serializeApiScopedGrant,
  updateApiScopedGrant,
} from './api-scoped-grant';
import { PermissionTreeNodeType as PermissionTreeNodeTypeEnum } from './data-permission-types';
import { matchesPinyinFuzzySearch } from './pinyin-fuzzy-search';
import AttrGroupPermissions from './resource-attr-group-permissions.vue';
import DataAttrPermissions, {
  mergeDataAttrs,
} from './resource-data-attr-permissions.vue';

const props = withDefaults(
  defineProps<{
    menuTree?: RbacMenuNode[];
    modules?: RbacModuleNode[];
    permissionTree?: PermissionTreeNode[];
    autoIncludeMenuAncestors?: (menuPath: string) => boolean;
    readOnly?: boolean;
    selectionMode?: 'multiple' | 'single';
    value: string[];
  }>(),
  {
    menuTree: () => [],
    modules: () => [],
    permissionTree: () => [],
    selectionMode: 'multiple',
  },
);

const emit = defineEmits<{
  'update:value': [string[]];
}>();

const activeModuleId = ref('');
const activePermissionRootId = ref('');
const expandedPermissionNodeIds = ref<Set<string>>(new Set());
const expandedMenuNodeIds = ref<Set<string>>(new Set());
const keyword = ref('');
const selectedOnlyToggle = ref(false);
const onlySelected = computed(() => props.readOnly || selectedOnlyToggle.value);
const MENU_MODULE_ID = '__menus__';
const MENU_DISPLAY_ACTION = '展示';
const MENU_PERMISSION_TYPE = '系统数据-系统菜单';
const DEFAULT_MENU_MODULE_ID = 'default';
const DEFAULT_EXPANDED_MENU_DEPTH = 1;
const MENU_TREE_ROW_PADDING_LEFT = 12;
const MENU_TREE_INDENT_SIZE = 36;
const MENU_TREE_SWITCHER_SIZE = 20;
const MENU_TREE_NODE_GAP = 4;
const MENU_TREE_CHECKBOX_SIZE = 16;

interface MenuPermissionNode {
  children: MenuPermissionNode[];
  depth: number;
  id: string;
  moduleId: string;
  menuPath?: string;
  pathText: string;
  permissionExpr: string;
  permissions: string[];
  resourcePermissions?: LinkedResource[];
  selfPermission: string;
  title: string;
  type: 'menu' | 'operation';
}

interface VisibleMenuPermissionNode extends MenuPermissionNode {
  ancestorLineIndexes: number[];
  isLastSibling: boolean;
}

interface PermissionViewNode {
  attrGroups: RbacDataAttrGroup[];
  children: PermissionViewNode[];
  dataAttrs: DataAttrValuePermission[];
  depth: number;
  id: string;
  isOperation?: boolean;
  label: string;
  nodeType: `${PermissionTreeNodeType}`;
  pathText: string;
  permissionExpr: string;
  permissions: string[];
  remark: string;
  resourcePermissions?: LinkedResource[];
  title: string;
  wildcardOperation?: string;
}

interface VisiblePermissionViewNode extends PermissionViewNode {
  ancestorLineIndexes: number[];
  isLastSibling: boolean;
}

const hasPermissionTree = computed(() => props.permissionTree.length > 0);

const activeModule = computed(() => {
  if (hasPermissionTree.value) {
    return undefined;
  }

  return (
    props.modules.find((item) => item.id === activeModuleId.value) ||
    props.modules[0]
  );
});

const isMenuModuleActive = computed(
  () => activeModule.value?.id === MENU_MODULE_ID,
);
const isSingleSelection = computed(() => props.selectionMode === 'single');
const activeModuleTitle = computed(
  () => activeModule.value?.name || activeModule.value?.id || '',
);

function sortTypeList<T extends { id?: string; name?: string }>(items: T[]) {
  return items.toSorted((left, right) =>
    (left.name || left.id || '').localeCompare(
      right.name || right.id || '',
      'zh-CN',
    ),
  );
}

const filteredTypeList = computed(() => {
  if (!activeModule.value) {
    return [];
  }

  const normalizedKeyword = keyword.value.trim().toLowerCase();
  if (!normalizedKeyword && !props.readOnly) {
    return sortTypeList(activeModule.value.typeList || []);
  }

  const filtered = (activeModule.value.typeList || [])
    .map((typeItem) => {
      const filteredResources = (typeItem.resList || [])
        .map((resourceItem) => {
          const filteredActions = (resourceItem.actionList || []).filter(
            (actionItem) => {
              if (props.readOnly && !isActionSelected(actionItem.permissionExpr)) return false;
              const haystacks = [
                typeItem.name,
                resourceItem.name,
                actionItem.label,
                actionItem.name,
                actionItem.action,
                actionItem.permissionExpr,
              ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

              return matchesPinyinFuzzySearch(normalizedKeyword, haystacks);
            },
          );

          return {
            ...resourceItem,
            actionList: filteredActions,
          };
        })
        .filter((resourceItem) => (resourceItem.actionList || []).length > 0);

      return {
        ...typeItem,
        resList: filteredResources,
      };
    })
    .filter((typeItem) => (typeItem.resList || []).length > 0);

  return sortTypeList(filtered);
});

const activeModulePermissions = computed(() => {
  if (!activeModule.value) {
    return [];
  }

  if (isMenuModuleActive.value) {
    return menuPermissionTree.value.flatMap((node) => node.permissions);
  }

  return (activeModule.value.typeList || []).flatMap((typeItem) =>
    (typeItem.resList || []).flatMap((resourceItem) =>
      (resourceItem.actionList || [])
        .map((actionItem) => actionItem.permissionExpr)
        .filter(Boolean),
    ),
  );
});

const menuPermissionTree = computed(() =>
  buildMenuPermissionTree(props.menuTree || []),
);

const visibleMenuPermissionNodes = computed(() => {
  const normalizedKeyword = keyword.value.trim().toLowerCase();
  let nodes = normalizedKeyword
    ? filterMenuPermissionTree(menuPermissionTree.value, normalizedKeyword)
    : menuPermissionTree.value;

  if (onlySelected.value) {
    nodes = filterSelectedMenuPermissionTree(nodes);
  }

  return flattenMenuPermissionTree(
    nodes,
    Boolean(normalizedKeyword) || (onlySelected.value && !props.readOnly),
  );
});

const menuPermissionViewTree = computed(() =>
  convertMenuPermissionTreeToViewTree(menuPermissionTree.value),
);

const permissionViewTree = computed(() => {
  const viewTree = buildPermissionViewTree(props.permissionTree || []);

  if (menuPermissionViewTree.value.length === 0) {
    return viewTree;
  }

  return viewTree.map((node) =>
    node.id === MENU_MODULE_ID && shouldUseLegacyMenuPermissionTree(node)
      ? {
          ...node,
          children: menuPermissionViewTree.value,
          permissions: getPermissionNodePermissions(
            menuPermissionViewTree.value,
          ),
        }
      : node,
  );
});

interface LinkedResource {
  expression: string;
  name: string;
}

const operationResources = computed(() => {
  const operations = new Map<string, LinkedResource[]>();
  function visit(nodes: PermissionViewNode[]) {
    for (const node of nodes) {
      if (node.permissionExpr && (node.isOperation || (isManualMenuPermissionNode(node) && node.resourcePermissions?.length))) {
        const resources = new Map(
          (operations.get(node.permissionExpr) || []).map((resource) => [
            resource.expression,
            resource,
          ]),
        );
        for (const resource of node.resourcePermissions || []) {
          resources.set(resource.expression, resource);
        }
        operations.set(node.permissionExpr, [...resources.values()]);
      }
      visit(node.children);
    }
  }
  visit(
    hasPermissionTree.value
      ? permissionViewTree.value
      : menuPermissionViewTree.value,
  );
  return operations;
});

// 按操作表达式合并静态元数据，让权限树中的重复入口共享状态。
const operationAttrGroups = computed(() => {
  const operations = new Map<string, Map<string, RbacDataAttrGroup>>();
  function add(expression: string, groups: RbacDataAttrGroup[] = []) {
    if (!expression || groups.length === 0) return;
    const merged = operations.get(expression) || new Map();
    for (const group of groups) {
      if (group.permissionExpr) {
        const previous = merged.get(group.permissionExpr);
        merged.set(group.permissionExpr, {
          ...group,
          attributes: [
            ...new Set([...(previous?.attributes || []), ...group.attributes]),
          ],
        });
      }
    }
    operations.set(expression, merged);
  }
  function visit(nodes: PermissionTreeNode[]) {
    for (const node of nodes) {
      add(normalizePermissionExpr(node.permissionExpr || ''), node.attrGroups);
      visit([...(node.children || []), ...(node.resourcePermissions || [])]);
    }
  }
  visit(props.permissionTree);
  for (const module of props.modules) {
    for (const type of module.typeList || []) {
      for (const resource of type.resList || []) {
        for (const action of resource.actionList || [])
          add(action.permissionExpr, action.attrGroups);
      }
    }
  }
  return operations;
});

// 资源级范围由各操作共享；重复投影合并元数据，操作勾选不自动扩大枚举范围。
const resourceDataAttrs = computed(() => {
  const resources = new Map<string, DataAttrValuePermission[]>();
  function visit(nodes: PermissionTreeNode[]) {
    for (const node of nodes) {
      if (node.nodeType === PermissionTreeNodeTypeEnum.Resource) {
        const key = node.permissionExpr || node.id;
        resources.set(
          key,
          mergeDataAttrs([
            ...(resources.get(key) || []),
            ...(node.dataAttrs || []),
          ]),
        );
      }
      visit([...(node.children || []), ...(node.resourcePermissions || [])]);
    }
  }
  visit(props.permissionTree);
  return resources;
});

function toggleDataAttrs(
  node: PermissionViewNode,
  expressions: string[],
  checked: boolean,
) {
  if (isSingleSelection.value) return;
  const known = new Set(
    node.dataAttrs.flatMap((item) =>
      item.values.map((value) => value.permissionExpr),
    ),
  );
  const valid = expressions.filter((expression) => known.has(expression));
  emit(
    'update:value',
    checked
      ? [...new Set([...props.value, ...valid])]
      : removeSelectedPermissions(valid),
  );
}

function attrGroups(expression: string) {
  return [
    ...(operationAttrGroups.value
      .get(normalizePermissionExpr(expression))
      ?.values() || []),
  ].filter((group) => !group.entityScope);
}

// 静态信息组以接口操作为入口配置，动态模型组继续沿用原操作级控件。
function operationStaticGroups(expression: string) {
  const direct = [
    ...(operationAttrGroups.value
      .get(normalizePermissionExpr(expression))
      ?.values() || []),
  ].filter((group) => group.entityScope);
  return direct.length > 0
    ? direct
    : wildcardCatalogs.value.get(expression)?.groups || [];
}

// 字段值候选只来自服务端给当前操作登记的枚举或字典来源。
const operationValueAttrs = computed(() => {
  const byOperation = new Map<string, DataAttrValuePermission[]>();
  function visit(nodes: PermissionViewNode[]) {
    for (const node of nodes) {
      if (
        node.nodeType === PermissionTreeNodeTypeEnum.Action &&
        node.dataAttrs.length > 0
      )
        byOperation.set(
          node.permissionExpr,
          mergeDataAttrs([
            ...(byOperation.get(node.permissionExpr) || []),
            ...node.dataAttrs,
          ]),
        );
      visit(node.children);
    }
  }
  visit(permissionViewTree.value);
  return byOperation;
});

// 通配入口只采用服务端已登记操作的共同来源；同名不同来源一律不展示。
const wildcardCatalogs = computed(() => {
  const catalogs = new Map<
    string,
    { attributes: DataAttrValuePermission[]; groups: RbacDataAttrGroup[] }
  >();
  function actions(nodes: PermissionViewNode[]): PermissionViewNode[] {
    return nodes.flatMap((node) => [
      ...(node.nodeType === PermissionTreeNodeTypeEnum.Action ? [node] : []),
      ...actions(node.children),
    ]);
  }
  function visit(nodes: PermissionViewNode[]) {
    for (const node of nodes) {
      if (node.nodeType === PermissionTreeNodeTypeEnum.ResourceType) {
        const groupSources = new Map<string, Map<string, RbacDataAttrGroup>>();
        const fieldSources = new Map<
          string,
          Map<string, DataAttrValuePermission>
        >();
        for (const action of actions(node.children)) {
          for (const group of action.attrGroups.filter(
            (item) => item.entityScope && item.sourceKey,
          )) {
            const name = group.name.replaceAll(/\s+/gu, '');
            const sources = groupSources.get(name) || new Map();
            sources.set(group.sourceKey as string, group);
            groupSources.set(name, sources);
          }
          for (const attribute of action.dataAttrs.filter(
            (item) => item.sourceKind && item.sourceKey,
          )) {
            const source = `${attribute.sourceKind}#${attribute.sourceKey}`;
            const sources = fieldSources.get(attribute.attribute) || new Map();
            const previous = sources.get(source);
            const values = new Map(
              [...(previous?.values || []), ...attribute.values].map(
                (value) => [value.name, value],
              ),
            );
            sources.set(source, {
              ...attribute,
              values: [...values.values()],
            });
            fieldSources.set(attribute.attribute, sources);
          }
        }
        const catalog = {
          groups: [...groupSources.values()]
            .filter((sources) => sources.size === 1)
            .flatMap((sources) => [...sources.values()]),
          attributes: [...fieldSources.values()]
            .filter((sources) => sources.size === 1)
            .flatMap((sources) => [...sources.values()]),
        };
        catalogs.set(`entity:${node.id}`, catalog);
        if (node.wildcardOperation)
          catalogs.set(node.wildcardOperation, catalog);
      }
      visit(node.children);
    }
  }
  visit(permissionViewTree.value);
  return catalogs;
});

function scopedAttributes(operation: string) {
  return (
    operationValueAttrs.value.get(operation) ||
    wildcardCatalogs.value.get(operation)?.attributes ||
    []
  );
}

function hasScopedControls(operation: string) {
  return (
    operationStaticGroups(operation).length > 0 ||
    scopedAttributes(operation).some(
      (attribute) => attribute.sourceKind && attribute.sourceKey,
    )
  );
}

function entityScopedCatalog(node: PermissionViewNode) {
  return (
    wildcardCatalogs.value.get(`entity:${node.id}`) || {
      groups: [],
      attributes: [],
    }
  );
}

function inlineOperationKey(node: PermissionViewNode): string {
  const actions = (nodes: PermissionViewNode[]): string[] =>
    nodes.flatMap((child) => [
      ...(child.nodeType === PermissionTreeNodeTypeEnum.Action &&
      child.permissionExpr
        ? [child.permissionExpr]
        : []),
      ...actions(child.children),
    ]);
  return node.wildcardOperation || actions(node.children)[0] || '';
}

// 实体行只操作已经获得的接口；既有通配授权优先沿用，不新建通配操作。
function inlineOperations(node: PermissionViewNode): string[] {
  const wildcard = node.wildcardOperation;
  const hasWildcard = Boolean(wildcard && isActionSelected(wildcard));
  const explicit = new Set(
    props.value.map((value) => projectOperationPermission(value)),
  );
  const actions = (nodes: PermissionViewNode[]): string[] =>
    nodes.flatMap((child) => [
      ...(child.nodeType === PermissionTreeNodeTypeEnum.Action &&
      child.permissionExpr &&
      (hasWildcard
        ? explicit.has(child.permissionExpr)
        : isActionSelected(child.permissionExpr))
        ? [child.permissionExpr]
        : []),
      ...actions(child.children),
    ]);
  return [
    ...new Set([
      ...(hasWildcard && wildcard ? [wildcard] : []),
      ...actions(node.children),
    ]),
  ];
}

function inlineEligibleOperations(
  node: PermissionViewNode,
  key: string,
  field: boolean,
) {
  return inlineOperations(node).filter((operation) =>
    field
      ? scopedAttributes(operation).some(
          (item) =>
            `${item.sourceKind}#${item.sourceKey}#${item.attribute}` === key,
        )
      : operationStaticGroups(operation).some(
          (item) => item.name.replaceAll(/\s+/gu, '') === key,
        ),
  );
}

// 实体行汇总已有许可；部分接口配置时显示半选，保存仍按接口分别记录。
function inlineSelected(node: PermissionViewNode): string[] {
  const wildcard = inlineOperationKey(node);
  const groups = entityScopedCatalog(node)
    .groups.map((group) => group.name.replaceAll(/\s+/gu, ''))
    .filter((name) => {
      const operations = inlineEligibleOperations(node, name, false);
      return operations.some((operation) =>
        mergedApiScopedGrant(props.value, operation)?.groups.includes(name),
      );
    });
  const values: Record<string, string[]> = {};
  for (const attribute of entityScopedCatalog(node).attributes) {
    const key = `${attribute.sourceKind}#${attribute.sourceKey}#${attribute.attribute}`;
    const operations = inlineEligibleOperations(node, key, true);
    const selected = attribute.values
      .map((value) => value.name)
      .filter((value) =>
        operations.some((operation) =>
          mergedApiScopedGrant(props.value, operation)?.values[key]?.includes(
            value,
          ),
        ),
      );
    if (selected.length > 0) values[key] = selected;
  }
  return [serializeApiScopedGrant({ operation: wildcard, groups, values })];
}

function inlinePartialGroups(node: PermissionViewNode): string[] {
  return entityScopedCatalog(node)
    .groups.map((group) => group.name.replaceAll(/\s+/gu, ''))
    .filter((name) => {
      const operations = inlineEligibleOperations(node, name, false);
      const selected = operations.filter((operation) =>
        mergedApiScopedGrant(props.value, operation)?.groups.includes(name),
      );
      return selected.length > 0 && selected.length < operations.length;
    });
}

function inlinePartialValues(node: PermissionViewNode): string[] {
  return entityScopedCatalog(node).attributes.flatMap((attribute) => {
    const key = `${attribute.sourceKind}#${attribute.sourceKey}#${attribute.attribute}`;
    const operations = inlineEligibleOperations(node, key, true);
    return attribute.values
      .filter((value) => {
        const selected = operations.filter((operation) =>
          mergedApiScopedGrant(props.value, operation)?.values[key]?.includes(
            value.name,
          ),
        );
        return selected.length > 0 && selected.length < operations.length;
      })
      .map((value) => `${key}@${value.name}`);
  });
}

function toggleInlineGroup(
  node: PermissionViewNode,
  name: string,
  checked: boolean,
) {
  const operations = inlineEligibleOperations(node, name, false);
  if (operations.length === 0) return;
  let next = props.value;
  for (const operation of operations) {
    next = updateApiScopedGrant(next, operation, (grant) => ({
      ...grant,
      groups: checked
        ? [...new Set([name, ...grant.groups])]
        : grant.groups.filter((item) => item !== name),
    }));
  }
  emit('update:value', next);
}

function toggleInlineValues(
  node: PermissionViewNode,
  field: string,
  values: string[],
  checked: boolean,
) {
  const operations = inlineEligibleOperations(node, field, true);
  if (operations.length === 0) return;
  let next = props.value;
  for (const operation of operations) {
    next = updateApiScopedGrant(next, operation, (grant) => {
      const allowed = checked
        ? [...new Set([...(grant.values[field] || []), ...values])]
        : (grant.values[field] || []).filter(
            (value) => !values.includes(value),
          );
      const nextValues = { ...grant.values };
      if (allowed.length > 0) nextValues[field] = allowed;
      else delete nextValues[field];
      return { ...grant, values: nextValues };
    });
  }
  emit('update:value', next);
}

function toggleScopedGroup(operation: string, name: string, checked: boolean) {
  if (!isActionSelected(operation)) return;
  const next = updateApiScopedGrant(props.value, operation, (grant) => ({
    ...grant,
    groups: checked
      ? [...new Set([name, ...grant.groups])]
      : grant.groups.filter((item) => item !== name),
  }));
  emit('update:value', next);
}

function toggleScopedValues(
  operation: string,
  sourceField: string,
  values: string[],
  checked: boolean,
) {
  if (!isActionSelected(operation)) return;
  const next = updateApiScopedGrant(props.value, operation, (grant) => {
    const selected = grant.values[sourceField] || [];
    const allowed = checked
      ? [...new Set([...selected, ...values])]
      : selected.filter((value) => !values.includes(value));
    const allValues = { ...grant.values };
    if (allowed.length > 0) allValues[sourceField] = allowed;
    else delete allValues[sourceField];
    return { ...grant, values: allValues };
  });
  emit('update:value', next);
}

function entityAttrGroups(node: PermissionViewNode) {
  return node.nodeType === PermissionTreeNodeTypeEnum.ResourceType
    ? node.attrGroups.filter((group) => group.entityScope)
    : [];
}

function toggleEntityAttrGroup(
  node: PermissionViewNode,
  groupExpression: string,
  checked: boolean,
) {
  if (
    isSingleSelection.value ||
    !entityAttrGroups(node).some(
      (group) => group.permissionExpr === groupExpression,
    )
  )
    return;
  emit(
    'update:value',
    checked
      ? [...new Set([groupExpression, ...props.value])]
      : removeSelectedPermissions([groupExpression]),
  );
}

function toggleAttrGroup(
  expression: string,
  groupExpression: string,
  checked: boolean,
) {
  if (
    !isActionSelected(expression) ||
    !attrGroups(expression).some(
      (group) => group.permissionExpr === groupExpression,
    )
  )
    return;
  emit(
    'update:value',
    checked
      ? [...new Set(props.value).add(groupExpression)]
      : removeSelectedPermissions([groupExpression]),
  );
}

function linkedResources(expression: string) {
  return (
    operationResources.value.get(normalizePermissionExpr(expression)) || []
  );
}

const LinkedResourceBadge = (badgeProps: {
  id: string;
  permissionExpr: string;
}) => {
  const resources = linkedResources(badgeProps.permissionExpr);
  if (resources.length === 0) return null;
  return h(
    Tooltip,
    {},
    {
      title: () =>
        h('div', [
          h('div', { class: 'mb-1 font-medium' }, '关联的资源权限'),
          h(
            'ul',
            { class: 'max-h-64 space-y-1 overflow-y-auto' },
            resources.map((resource) =>
              h('li', { key: resource.expression }, resource.name),
            ),
          ),
        ]),
      default: () =>
        h(
          'span',
          {
            tabindex: 0,
            'data-test': `permission-linked-${badgeProps.id}`,
            'aria-label': `关联 ${resources.length} 个资源权限`,
            class:
              'bg-primary text-primary-foreground relative -top-1.5 ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.625rem] font-medium leading-none',
            onClick(event: MouseEvent) {
              event.preventDefault();
              event.stopPropagation();
            },
          },
          String(resources.length),
        ),
    },
  );
};
LinkedResourceBadge.props = ['id', 'permissionExpr'];

function isOperationSelected(expression: string) {
  const resources = linkedResources(expression);
  return resources.length > 0
    ? isActionSelected(expression) &&
        resources.every((resource) => isActionSelected(resource.expression))
    : isActionSelected(expression);
}

function isOperationIndeterminate(expression: string) {
  const resources = linkedResources(expression);
  return (
    !isOperationSelected(expression) &&
    resources.some((resource) => isActionSelected(resource.expression))
  );
}

function viewNodeIcon(node: PermissionViewNode) {
  return node.nodeType === PermissionTreeNodeTypeEnum.Action &&
    !node.isOperation
    ? 'lucide:cable'
    : getPermissionNodeTypeIcon(node.nodeType);
}

const pendingRemoval = ref<null | {
  permissions: string[];
  resources: LinkedResource[];
}>(null);
function requestRemoval(permissions: string[], operationExpressions: string[]) {
  if (pendingRemoval.value) return;
  const resources = new Map<string, LinkedResource>();
  for (const expression of operationExpressions) {
    for (const resource of linkedResources(expression))
      resources.set(resource.expression, resource);
  }
  // 仅撤销本次选择的依赖，不删除别的已选入口共享的资源，也不改写独立字段授权。
  const removing = new Set(permissions);
  for (const [owner, linked] of operationResources.value) {
    if (!removing.has(owner) && isActionSelected(owner))
      for (const item of linked) resources.delete(item.expression);
  }
  for (const grant of props.value) {
    if (grant.startsWith('@')) resources.delete(projectOperationPermission(grant));
  }
  for (const granted of preexistingDependencies) resources.delete(granted);
  const allPermissions = [...new Set([...permissions, ...resources.keys()])];
  if (resources.size > 0) {
    pendingRemoval.value = {
      permissions: allPermissions,
      resources: [...resources.values()],
    };
  } else {
    emit('update:value', removeSelectedPermissions(allPermissions));
  }
}
function confirmRemoval() {
  if (!pendingRemoval.value) return;
  const permissions = pendingRemoval.value.permissions;
  pendingRemoval.value = null;
  emit('update:value', removeSelectedPermissions(permissions));
}
watch(
  () => [props.value, props.permissionTree, props.menuTree, props.modules],
  () => {
    pendingRemoval.value = null;
  },
  { deep: true },
);

// 位置索引来自完整展示树，不能随搜索、折叠或当前 Tab 缩小。
const permissionLocations = computed(() => {
  const locations = new Map<string, string[]>();
  interface LocationNode {
    children?: LocationNode[];
    permissionExpr: string;
    title: string;
  }
  function visit(nodes: LocationNode[], parents: string[]) {
    for (const node of nodes) {
      const path = [...parents, node.title].filter(Boolean);
      const expression = normalizePermissionExpr(node.permissionExpr);
      if (expression && isValidPermissionExpr(expression)) {
        const entries = locations.get(expression) || [];
        entries.push(path.join(' / '));
        locations.set(expression, entries);
      }
      visit(node.children || [], path);
    }
  }
  if (hasPermissionTree.value) {
    for (const root of permissionViewTree.value) {
      visit(root.children, [root.title]);
    }
  } else {
    for (const module of props.modules) {
      if (module.id === MENU_MODULE_ID) {
        visit(menuPermissionTree.value, [module.name || module.id]);
      } else {
        for (const type of module.typeList || []) {
          for (const resource of type.resList || []) {
            visit(
              (resource.actionList || []).map((action) => ({
                permissionExpr: action.permissionExpr,
                title: getActionDisplayName(action),
              })),
              [
                module.name || module.id,
                type.name || type.id,
                getResourceName(resource),
              ],
            );
          }
        }
      }
    }
  }
  return locations;
});

interface SharedPermissionImpact {
  expression: string;
  locations: string[];
}
const cancelledSharedPermissions = ref<SharedPermissionImpact[]>([]);
const locationDetails = ref<SharedPermissionImpact[]>([]);
const locationDetailsOpen = ref(false);

function showPermissionLocations(items: SharedPermissionImpact[]) {
  locationDetails.value = items;
  locationDetailsOpen.value = true;
}

const SharedPermissionBadge = (badgeProps: { permissionExpr: string }) => {
  const expression = normalizePermissionExpr(badgeProps.permissionExpr);
  const locations = permissionLocations.value.get(expression) || [];
  if (locations.length < 2) return null;
  return h(
    'button',
    {
      type: 'button',
      class:
        'text-primary bg-primary/10 relative -top-1.5 ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.625rem] font-medium leading-none',
      'data-test': `permission-shared-${expression}`,
      'aria-label': `共享 ${locations.length} 处，查看同步位置`,
      title: `${locations.length}处共用权限`,
      onClick(event: MouseEvent) {
        event.preventDefault();
        event.stopPropagation();
        showPermissionLocations([{ expression, locations }]);
      },
    },
    String(locations.length),
  );
};

SharedPermissionBadge.props = ['permissionExpr'];

// 解除覆盖目标的通配授权，并保留当前可选范围内其余已选权限。
function removeSelectedPermissions(permissions: string[]) {
  // 取消完整资源或其父节点时清理范围；取消单个操作仍保留共享范围。
  function removedResourceRanges(nodes: PermissionTreeNode[]): string[] {
    return nodes.flatMap((node) => {
      function collectDescendantPermissions(
        children: PermissionTreeNode[],
      ): string[] {
        return children.flatMap((child) => [
          ...(child.permissionExpr ? [child.permissionExpr] : []),
          ...collectDescendantPermissions(child.children || []),
        ]);
      }
      const operations = collectDescendantPermissions(node.children || []);
      const allRemoved =
        operations.length > 0 &&
        operations.every((operation) =>
          permissions.some((permission) =>
            RbacPermissionMatchUtils.simpleMatchList(operation, [permission]),
          ),
        );
      return [
        ...(node.nodeType === PermissionTreeNodeTypeEnum.Resource && allRemoved
          ? (
              resourceDataAttrs.value.get(node.permissionExpr || node.id) || []
            ).flatMap((item) =>
              item.values.map((value) => value.permissionExpr),
            )
          : []),
        ...removedResourceRanges([
          ...(node.children || []),
          ...(node.resourcePermissions || []),
        ]),
      ];
    });
  }
  permissions = [
    ...new Set([
      ...[...operationAttrGroups.value.entries()].flatMap(
        ([expression, groups]) =>
          permissions.some((permission) =>
            RbacPermissionMatchUtils.simpleMatchList(expression, [permission]),
          )
            ? [...groups.values()].flatMap((group) => {
                if (!group.entityScope) return [group.permissionExpr];
                return group.legacyPermissionExpr
                  ? [group.legacyPermissionExpr]
                  : [];
              })
            : [],
      ),
      ...permissions,
      ...removedResourceRanges(props.permissionTree),
    ]),
  ];
  const current = [
    ...new Set(
      props.value
        .map((permission) => normalizePermissionExpr(permission))
        .filter(Boolean),
    ),
  ];
  const coversRemoved = (expression: string) =>
    permissions.some((permission) =>
      RbacPermissionMatchUtils.simpleMatchList(permission, [
        projectOperationPermission(expression),
      ]),
    );
  const covering = current.filter((permission) => coversRemoved(permission));
  const independentCovering = covering.filter(
    (permission) => !permission.startsWith('@'),
  );
  const remaining = current.filter((expression) => !coversRemoved(expression));
  for (const expression of new Set([
    ...[...operationAttrGroups.value.values()].flatMap((groups) => [
      ...groups.keys(),
    ]),
    ...[...operationResources.value.values()].flatMap((resources) =>
      resources.map((resource) => resource.expression),
    ),
    ...[...resourceDataAttrs.value.values()].flatMap((attributes) =>
      attributes.flatMap((item) =>
        item.values.map((value) => value.permissionExpr),
      ),
    ),
    ...permissionLocations.value.keys(),
  ])) {
    if (
      !coversRemoved(expression) &&
      RbacPermissionMatchUtils.simpleMatchList(expression, independentCovering)
    ) {
      remaining.push(expression);
    }
  }
  // 实体组授权独立于操作，移除操作时保留显式勾选的实体组。
  const entityGroups = new Set(
    [...operationAttrGroups.value.values()].flatMap((groups) =>
      [...groups.values()]
        .filter((group) => group.entityScope)
        .map((group) => group.permissionExpr),
    ),
  );
  for (const expression of entityGroups) {
    if (current.includes(expression) && !permissions.includes(expression)) {
      remaining.push(expression);
    }
  }
  const next = [...new Set(remaining)];
  cancelledSharedPermissions.value = [...permissionLocations.value.entries()]
    .filter(
      ([expression, locations]) =>
        locations.length > 1 &&
        RbacPermissionMatchUtils.simpleMatchList(expression, current) &&
        !RbacPermissionMatchUtils.simpleMatchList(expression, next),
    )
    .map(([expression, locations]) => ({ expression, locations }));
  return next;
}

watch(
  () => [props.permissionTree, props.modules],
  () => {
    cancelledSharedPermissions.value = [];
    locationDetailsOpen.value = false;
  },
);

const activePermissionRoot = computed(
  () =>
    visiblePermissionRoots.value.find(
      (node) => node.id === activePermissionRootId.value,
    ) || visiblePermissionRoots.value[0],
);

const visiblePermissionRoots = computed(() => props.readOnly
  ? permissionViewTree.value.filter((node) => filterSelectedPermissionViewTree([node]).length > 0)
  : permissionViewTree.value);

const activePermissionViewTree = computed(() => {
  const root = activePermissionRoot.value;

  if (!root) {
    return [];
  }

  return shiftPermissionViewTreeDepth(root.children, root.depth);
});

const visiblePermissionNodes = computed(() => {
  const normalizedKeyword = keyword.value.trim().toLowerCase();
  let nodes = normalizedKeyword
    ? filterPermissionViewTree(
        activePermissionViewTree.value,
        normalizedKeyword,
      )
    : activePermissionViewTree.value;

  if (onlySelected.value) {
    nodes = filterSelectedPermissionViewTree(nodes);
  }

  return flattenPermissionViewTree(
    nodes,
    Boolean(normalizedKeyword) || (onlySelected.value && !props.readOnly),
  );
});

const activeRootInlinePermissionNodes = computed(() => {
  const nodes = activePermissionViewTree.value.filter(
    (node) => isInlinePermissionNode(node) && Boolean(node.permissionExpr),
  );

  return onlySelected.value
    ? nodes.filter((node) => props.readOnly ? isActionSelected(node.permissionExpr) || isOperationIndeterminate(node.permissionExpr) : isSelectionComplete(node.permissionExpr))
    : nodes;
});

const activeTabPermissions = computed(() =>
  hasPermissionTree.value
    ? getPermissionNodePermissions(activePermissionViewTree.value)
    : activeModulePermissions.value,
);

const activeSelectedCount = computed(() => {
  return activeTabPermissions.value.filter((permission) =>
    isSelectionComplete(permission),
  ).length;
});

const activePermissionCount = computed(() => activeTabPermissions.value.length);

function selectedPermissionCount(nodes: PermissionViewNode[]) {
  return [...new Set(getPermissionNodePermissions(nodes))].filter(
    (permission) => isSelectionComplete(permission),
  ).length;
}

const activeUnselectedCount = computed(() =>
  Math.max(activePermissionCount.value - activeSelectedCount.value, 0),
);

watch(
  () => props.modules,
  (modules) => {
    if (!modules.some((item) => item.id === activeModuleId.value)) {
      activeModuleId.value = modules[0]?.id || '';
    }
  },
  {
    immediate: true,
  },
);

watch(activeModuleId, () => {
  keyword.value = '';
});

watch(
  permissionViewTree,
  (nodes) => {
    if (!nodes.some((node) => node.id === activePermissionRootId.value)) {
      activePermissionRootId.value = nodes[0]?.id || '';
    }

    expandedPermissionNodeIds.value = new Set(
      getDefaultExpandedPermissionNodeIds(nodes),
    );
  },
  {
    immediate: true,
  },
);

watch(
  menuPermissionTree,
  (nodes) => {
    expandedMenuNodeIds.value = new Set(getDefaultExpandedMenuNodeIds(nodes));
  },
  {
    immediate: true,
  },
);

watch(activePermissionRootId, () => {
  if (hasPermissionTree.value) {
    keyword.value = '';
  }
});

function normalizePermissionExpr(permissionExpr?: string) {
  return String(permissionExpr || '').trim();
}

function isValidPermissionExpr(permissionExpr?: string) {
  const normalized = normalizePermissionExpr(permissionExpr);
  if (!normalized) {
    return true;
  }

  const parts = normalized.split(':');
  return parts.length === 4 && Boolean(parts[0] && parts[1] && parts[3]);
}

// 对本次勾选前已由其他入口授予的权限保守保留。
const preexistingDependencies = new Set<string>();
const addedBySelection = new Set<string>();
watch(() => props.permissionTree, () => {
  preexistingDependencies.clear();
  addedBySelection.clear();
});
function dependenciesFor(owners: string[]) {
  return owners.flatMap((owner) => linkedResources(owner).flatMap(({ expression }) => {
    if (!expression || !isValidPermissionExpr(expression)) return [];
    if (!isActionSelected(expression)) {
      addedBySelection.add(expression);
      return [expression];
    }
    if (!isActionSelected(owner) && !addedBySelection.has(expression))
      preexistingDependencies.add(expression);
    return [];
  }));
}

function handleToggle(
  permissionExpr: string,
  checked: boolean,
  parentPermissionExpr = '',
  isOperation = false,
  keepParentSelectionIndependent = false,
  additionalPermissions: string[] = [],
) {
  const normalizedPermissionExpr = normalizePermissionExpr(permissionExpr);
  if (
    !normalizedPermissionExpr ||
    !isValidPermissionExpr(normalizedPermissionExpr)
  ) {
    if (checked) {
      emit(
        'update:value',
        props.value.filter((item) => item !== permissionExpr),
      );
    }
    return;
  }

  if (isSingleSelection.value) {
    emit('update:value', checked ? [normalizedPermissionExpr] : []);
    return;
  }

  if (!checked) {
    requestRemoval(
      [normalizedPermissionExpr],
      isOperation || (keepParentSelectionIndependent && linkedResources(normalizedPermissionExpr).length > 0) ? [normalizedPermissionExpr] : [],
    );
    return;
  }
  let next = [
    ...new Set([
      normalizedPermissionExpr,
      ...additionalPermissions.map(normalizePermissionExpr).filter(isValidPermissionExpr),
      ...(isOperation || keepParentSelectionIndependent ? dependenciesFor([normalizedPermissionExpr, ...additionalPermissions]) : []),
      ...props.value,
    ]),
  ];

  const normalizedParentPermissionExpr =
    normalizePermissionExpr(parentPermissionExpr);
  if (
    checked &&
    !keepParentSelectionIndependent &&
    normalizedParentPermissionExpr &&
    normalizedParentPermissionExpr !== normalizedPermissionExpr &&
    isValidPermissionExpr(normalizedParentPermissionExpr) &&
    !next.includes(normalizedParentPermissionExpr)
  ) {
    next = [normalizedParentPermissionExpr, ...next];
  }

  if (checked) cancelledSharedPermissions.value = [];
  emit('update:value', [
    ...new Set(next.map((permission) => normalizePermissionExpr(permission))),
  ]);
}

function isManualMenuPermissionNode(node: PermissionViewNode) {
  return (
    node.nodeType === PermissionTreeNodeTypeEnum.Menu &&
    Boolean(normalizePermissionExpr(node.permissionExpr))
  );
}

function handlePermissionNodeToggle(
  node: PermissionViewNode,
  checked: boolean,
) {
  if (isManualMenuPermissionNode(node)) {
    handleToggle(node.permissionExpr, checked, '', false, true, menuAncestors(node.id, node.remark, node.permissionExpr, checked));
    return;
  }

  const ranges =
    node.nodeType === PermissionTreeNodeTypeEnum.Resource
      ? node.dataAttrs.flatMap((item) =>
          item.values.map((value) => value.permissionExpr),
        )
      : [];
  handleTogglePermissions(
    checked ? node.permissions : [...node.permissions, ...ranges],
    checked,
  );
}

// 对声明基本依赖的菜单和显式指定的菜单补齐上级展示权限，不选择兄弟节点。
function menuAncestors(id: string, path: string, leafPermission: string, checked: boolean) {
  if (!checked || isSingleSelection.value || (!props.autoIncludeMenuAncestors?.(path) && !linkedResources(leafPermission).length)) return [];
  function find(nodes: PermissionViewNode[], ancestors: string[]): string[] | undefined {
    for (const node of nodes) {
      if (node.id === id && node.remark === path && node.nodeType === PermissionTreeNodeTypeEnum.Menu
          && normalizePermissionExpr(node.permissionExpr) === normalizePermissionExpr(leafPermission)) return ancestors;
      const permission = normalizePermissionExpr(node.permissionExpr);
      const parts = permission.split(':');
      const menuDisplay = parts.length === 4 && parts[1] === MENU_PERMISSION_TYPE && parts[3] === MENU_DISPLAY_ACTION;
      const next = [PermissionTreeNodeTypeEnum.Menu, PermissionTreeNodeTypeEnum.Group].includes(node.nodeType as PermissionTreeNodeTypeEnum)
        && permission && isValidPermissionExpr(permission) && menuDisplay ? [...ancestors, permission] : ancestors;
      const found = find(node.children, next);
      if (found) return found;
    }
    return undefined;
  }
  // 旧菜单树可能只能按显示名称合成权限，不能作为祖先权限的权威来源。
  const found = find(buildPermissionViewTree(props.permissionTree || []), []);
  if (!found) message.warning('未找到对应菜单的权限信息，请核对上级菜单权限');
  return found || [];
}

function handleTogglePermissions(permissions: string[], checked: boolean) {
  if (isSingleSelection.value) {
    return;
  }

  const validPermissions = permissions
    .map((permission) => normalizePermissionExpr(permission))
    .filter((permission) => permission && isValidPermissionExpr(permission));
  const operations = validPermissions.filter((permission) =>
    operationResources.value.has(permission),
  );
  if (!checked) {
    requestRemoval(validPermissions, operations);
    return;
  }
  const next = [
    ...new Set([
      ...dependenciesFor(operations),
      ...props.value,
      ...validPermissions,
    ]),
  ];

  if (checked) cancelledSharedPermissions.value = [];
  emit('update:value', [
    ...new Set(next.map((permission) => normalizePermissionExpr(permission))),
  ]);
}

function buildPermissionViewTree(
  nodes: PermissionTreeNode[],
  depth = 0,
  parentPath = '',
  menuSource = false,
): PermissionViewNode[] {
  return nodes.filter(Boolean).flatMap((node, index) => {
    const label = String(node.label || '').trim();
    const title = String(label || node.name || node.id || '').trim();
    const permissionExpr = String(node.permissionExpr || '').trim();
    const remark = String(node.remark || '').trim();
    const nodeType = node.nodeType;
    const fromMenu =
      menuSource ||
      (depth === 0 && nodeType === PermissionTreeNodeTypeEnum.Menu);
    const children = isInlinePermissionNodeType(nodeType)
      ? []
      : buildPermissionViewTree(
          node.children || [],
          depth + 1,
          [parentPath, title].filter(Boolean).join(' / '),
          fromMenu,
        );
    const repeatedResources =
      nodeType === PermissionTreeNodeTypeEnum.ResourceType
        ? children.filter(
            (child) =>
              child.nodeType === PermissionTreeNodeTypeEnum.Resource &&
              child.title === title &&
              !child.permissionExpr,
          )
        : [];
    const visibleChildren = children.flatMap((child) =>
      repeatedResources.includes(child) ? child.children : [child],
    );
    const permissions = [
      ...(permissionExpr ? [permissionExpr] : []),
      ...getPermissionNodePermissions(visibleChildren),
    ];

    if (!title && !permissionExpr && !isInlinePermissionNodeType(nodeType)) {
      return shiftPermissionViewTreeDepth(children, 1);
    }

    let dataAttrs = mergeDataAttrs(
      repeatedResources.flatMap((child) => child.dataAttrs),
    );
    if (nodeType === PermissionTreeNodeTypeEnum.Action)
      dataAttrs = mergeDataAttrs(node.dataAttrs || []);
    else if (nodeType === PermissionTreeNodeTypeEnum.Resource)
      dataAttrs = resourceDataAttrs.value.get(permissionExpr || node.id) || [];

    return [
      {
        attrGroups: node.attrGroups || [],
        children: visibleChildren,
        dataAttrs,
        depth,
        id: String(node.id || `${parentPath || 'permission'}-${index}`),
        label,
        resourcePermissions: [
          ...(node.resourcePermissions || [])
            .filter((resource) => resource.permissionExpr)
            .map((resource) => ({
              expression: normalizePermissionExpr(
                resource.permissionExpr || '',
              ),
              name:
                resource.label ||
                resource.name ||
                resource.permissionExpr ||
                '',
            })),
          ...repeatedResources.flatMap(
            (child) => child.resourcePermissions || [],
          ),
        ],
        isOperation: fromMenu && nodeType === PermissionTreeNodeTypeEnum.Action,
        nodeType,
        pathText: [
          parentPath,
          title,
          label,
          node.name,
          nodeType,
          permissionExpr,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
        permissionExpr,
        permissions,
        remark,
        title,
        wildcardOperation: node.wildcardOperation,
      },
    ];
  });
}

function shouldUseLegacyMenuPermissionTree(node: PermissionViewNode) {
  if (node.children.length === 0) {
    return true;
  }

  return node.children.some((child) =>
    [
      PermissionTreeNodeTypeEnum.Module,
      PermissionTreeNodeTypeEnum.Resource,
      PermissionTreeNodeTypeEnum.ResourceType,
    ].includes(child.nodeType as PermissionTreeNodeTypeEnum),
  );
}

function filterPermissionViewTree(
  nodes: PermissionViewNode[],
  normalizedKeyword: string,
): PermissionViewNode[] {
  return nodes
    .map((node) => {
      const children = filterPermissionViewTree(
        node.children,
        normalizedKeyword,
      );
      const matched = matchesPinyinFuzzySearch(normalizedKeyword, node.pathText);

      if (!matched && children.length === 0) {
        return null;
      }

      return {
        ...node,
        children,
        permissions: [
          ...(node.permissionExpr ? [node.permissionExpr] : []),
          ...getPermissionNodePermissions(children),
        ],
      };
    })
    .filter(Boolean) as PermissionViewNode[];
}

function filterSelectedPermissionViewTree(
  nodes: PermissionViewNode[],
): PermissionViewNode[] {
  return nodes.flatMap((node) => {
    const children = filterSelectedPermissionViewTree(node.children);
    const selfSelected = Boolean(
      node.permissionExpr && (props.readOnly ? isActionSelected(node.permissionExpr) || isOperationIndeterminate(node.permissionExpr) : isSelectionComplete(node.permissionExpr)),
    );

    if (!selfSelected && children.length === 0) {
      return [];
    }

    return [
      {
        ...node,
        children,
        permissions: [
          ...(selfSelected ? [node.permissionExpr] : []),
          ...getPermissionNodePermissions(children),
        ],
      },
    ];
  });
}

function shiftPermissionViewTreeDepth(
  nodes: PermissionViewNode[],
  depthOffset: number,
): PermissionViewNode[] {
  return nodes.map((node) => ({
    ...node,
    children: shiftPermissionViewTreeDepth(node.children, depthOffset),
    depth: Math.max(0, node.depth - depthOffset),
  }));
}

function flattenPermissionViewTree(
  nodes: PermissionViewNode[],
  forceExpanded = false,
) {
  return flattenVisiblePermissionViewTree(nodes, [], forceExpanded);
}

function flattenVisiblePermissionViewTree(
  nodes: PermissionViewNode[],
  ancestorLineIndexes: number[] = [],
  forceExpanded = false,
): VisiblePermissionViewNode[] {
  const treeNodes = nodes.filter((node) => !isInlinePermissionNode(node));

  return treeNodes.flatMap((node, index) => {
    const isLastSibling = index === treeNodes.length - 1;
    const expanded =
      forceExpanded ||
      expandedPermissionNodeIds.value.has(node.id) ||
      !hasPermissionChildren(node);
    const childAncestorLineIndexes = isLastSibling
      ? ancestorLineIndexes
      : [...ancestorLineIndexes, node.depth];

    return [
      {
        ...node,
        ancestorLineIndexes,
        isLastSibling,
      },
      ...(expanded
        ? flattenVisiblePermissionViewTree(
            getPermissionTreeChildren(node),
            childAncestorLineIndexes,
            forceExpanded,
          )
        : []),
    ];
  });
}

function getPermissionNodePermissions(nodes: PermissionViewNode[]) {
  return nodes.flatMap((node) => node.permissions).filter(Boolean);
}

function hasPermissionChildren(node: PermissionViewNode) {
  return getPermissionTreeChildren(node).length > 0;
}

function hasOwnPermissionMarker(node: PermissionViewNode) {
  const permissionExpr = normalizePermissionExpr(node.permissionExpr);
  return (
    (hasPermissionChildren(node) ||
      getPermissionInlineChildren(node).length > 0) &&
    Boolean(permissionExpr) &&
    isValidPermissionExpr(permissionExpr)
  );
}

function isPermissionNodeExpanded(node: PermissionViewNode) {
  return expandedPermissionNodeIds.value.has(node.id);
}

function togglePermissionNodeExpanded(node: PermissionViewNode) {
  const next = new Set(expandedPermissionNodeIds.value);

  if (next.has(node.id)) {
    next.delete(node.id);
  } else {
    next.add(node.id);
  }

  expandedPermissionNodeIds.value = next;
}

function getDefaultExpandedPermissionNodeIds(nodes: PermissionViewNode[]) {
  return nodes.flatMap((node): string[] => {
    const current =
      node.depth <= DEFAULT_EXPANDED_MENU_DEPTH && hasPermissionChildren(node)
        ? [node.id]
        : [];

    return [
      ...current,
      ...getDefaultExpandedPermissionNodeIds(getPermissionTreeChildren(node)),
    ];
  });
}

function isInlinePermissionNode(node: PermissionViewNode) {
  return isInlinePermissionNodeType(node.nodeType);
}

function isInlinePermissionNodeType(nodeType?: string) {
  return (
    nodeType === PermissionTreeNodeTypeEnum.Action ||
    nodeType === PermissionTreeNodeTypeEnum.Permission
  );
}

function getPermissionInlineChildren(node: PermissionViewNode) {
  return node.children.filter(
    (child) => isInlinePermissionNode(child) && Boolean(child.permissionExpr),
  );
}

function getPermissionTreeChildren(node: PermissionViewNode) {
  return node.children.filter((child) => !isInlinePermissionNode(child));
}

function getPermissionRowClass(node: VisiblePermissionViewNode) {
  if (node.depth === 0) {
    return 'bg-muted/20';
  }

  if (getPermissionInlineChildren(node).length > 0) {
    return 'bg-background';
  }

  return 'bg-transparent';
}

function getPermissionNodeTypeIcon(nodeType?: string) {
  const iconMap: Partial<Record<`${PermissionTreeNodeType}`, string>> = {
    [PermissionTreeNodeTypeEnum.Action]: 'lucide:mouse-pointer-click',
    [PermissionTreeNodeTypeEnum.Group]: 'lucide:folder-tree',
    [PermissionTreeNodeTypeEnum.Menu]: 'lucide:panel-right-open',
    [PermissionTreeNodeTypeEnum.Module]: 'lucide:box',
    [PermissionTreeNodeTypeEnum.Permission]: 'lucide:key-round',
    [PermissionTreeNodeTypeEnum.Resource]: 'lucide:file-text',
    [PermissionTreeNodeTypeEnum.ResourceType]: 'lucide:layers-3',
  };

  return (
    iconMap[nodeType as `${PermissionTreeNodeType}`] || 'lucide:circle-dot'
  );
}

function getMenuPermissionNodeIcon(node: MenuPermissionNode) {
  return node.type === 'operation'
    ? getPermissionNodeTypeIcon(PermissionTreeNodeTypeEnum.Action)
    : getPermissionNodeTypeIcon(PermissionTreeNodeTypeEnum.Menu);
}

function getMenuTitle(menuItem: RbacMenuNode) {
  return String(menuItem.label || menuItem.name || menuItem.id || '').trim();
}

function buildMenuPermissionExpr(moduleId: string, action: string) {
  return [moduleId, MENU_PERMISSION_TYPE, action, MENU_DISPLAY_ACTION].join(
    ':',
  );
}

function getPermissionActionName(permissionExpr?: null | string) {
  if (!permissionExpr) {
    return '';
  }

  const parts = String(permissionExpr).split(':');

  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const value = parts[index]?.trim();
    if (value) {
      return value;
    }
  }

  return String(permissionExpr).trim();
}

function getMenuOperationTitle(
  button: NonNullable<RbacMenuNode['opButtonList']>[number],
) {
  return String(button.label || button.name || button.opName || '').trim();
}

function buildMenuOperationNodes(
  menuItem: RbacMenuNode,
  depth: number,
  parentPath: string,
): MenuPermissionNode[] {
  return (menuItem.opButtonList || [])
    .map((button, index) => {
      const moduleId = menuItem.moduleId || DEFAULT_MENU_MODULE_ID;
      const permissionExpr =
        menuItem.id && button.opName
          ? [
              moduleId,
              '系统数据-页面操作',
              menuItem.id,
              button.opName.trim(),
            ].join(':')
          : '';
      const title = getMenuOperationTitle(button);

      if (!permissionExpr || button.disabled) {
        return null;
      }

      return {
        children: [],
        depth,
        id: [
          menuItem.id || parentPath || 'menu',
          'op',
          permissionExpr || index,
        ].join('-'),
        moduleId,
        pathText: [parentPath, title, permissionExpr]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
        permissionExpr,
        permissions: [permissionExpr],
        resourcePermissions: (button.requireAuthorizations || [])
          .map((permission) => normalizePermissionExpr(permission))
          .filter(Boolean)
          .map((expression) => ({ expression, name: expression })),
        selfPermission: permissionExpr,
        title,
        type: 'operation' as const,
      };
    })
    .filter(Boolean) as MenuPermissionNode[];
}

function buildMenuPermissionTree(
  menuItems: RbacMenuNode[],
  parentModuleId = DEFAULT_MENU_MODULE_ID,
  depth = 0,
  parentPath = '',
): MenuPermissionNode[] {
  return menuItems
    .map((menuItem, index) => {
      const title = getMenuTitle(menuItem);
      const moduleId = menuItem.moduleId || parentModuleId;
      const permissionExpr = title
        ? buildMenuPermissionExpr(moduleId, title)
        : '';
      const menuChildren = buildMenuPermissionTree(
        menuItem.children || [],
        moduleId,
        depth + 1,
        [parentPath, title].filter(Boolean).join(' / '),
      );
      const operationChildren = buildMenuOperationNodes(
        menuItem,
        depth + 1,
        [parentPath, title].filter(Boolean).join(' / '),
      );
      const children = [...operationChildren, ...menuChildren];
      const selfPermissions = permissionExpr ? [permissionExpr] : [];
      const childPermissions = children.flatMap((child) => child.permissions);

      return {
        children,
        depth,
        id: menuItem.id || `${parentPath || 'menu'}-${index}`,
        moduleId,
        menuPath: String(menuItem.path || ''),
        pathText: [parentPath, title, permissionExpr]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
        permissionExpr,
        permissions: [...selfPermissions, ...childPermissions],
        selfPermission: selfPermissions[0] || '',
        title,
        type: 'menu' as const,
      };
    })
    .filter((node) => node.title && node.permissions.length > 0);
}

function convertMenuPermissionTreeToViewTree(
  nodes: MenuPermissionNode[],
): PermissionViewNode[] {
  return nodes.map((node) => {
    const children = convertMenuPermissionTreeToViewTree(node.children);
    const nodeType =
      node.type === 'operation'
        ? PermissionTreeNodeTypeEnum.Action
        : PermissionTreeNodeTypeEnum.Menu;

    return {
      attrGroups: [],
      children,
      dataAttrs: [],
      depth: node.depth + 1,
      id: node.id,
      label: node.title,
      isOperation: node.type === 'operation',
      resourcePermissions: node.resourcePermissions,
      nodeType,
      pathText: [
        node.pathText,
        nodeType,
        node.selfPermission,
        node.permissionExpr,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      permissionExpr: node.selfPermission || node.permissionExpr,
      permissions: node.permissions,
      remark: node.menuPath || '',
      title: node.title,
    };
  });
}

function filterMenuPermissionTree(
  nodes: MenuPermissionNode[],
  normalizedKeyword: string,
): MenuPermissionNode[] {
  return nodes
    .map((node) => {
      const children = filterMenuPermissionTree(
        node.children,
        normalizedKeyword,
      );
      const matched = matchesPinyinFuzzySearch(normalizedKeyword, node.pathText);

      if (!matched && children.length === 0) {
        return null;
      }

      const selfPermissions = node.selfPermission ? [node.selfPermission] : [];
      const childPermissions = children.flatMap((child) => child.permissions);

      return {
        ...node,
        children,
        permissions: [...selfPermissions, ...childPermissions],
      };
    })
    .filter(Boolean) as MenuPermissionNode[];
}

function filterSelectedMenuPermissionTree(
  nodes: MenuPermissionNode[],
): MenuPermissionNode[] {
  return nodes.flatMap((node) => {
    const children = filterSelectedMenuPermissionTree(node.children);
    const selfSelected = Boolean(
      node.selfPermission && (props.readOnly ? isActionSelected(node.selfPermission) || isOperationIndeterminate(node.selfPermission) : isSelectionComplete(node.selfPermission)),
    );

    if (!selfSelected && children.length === 0) {
      return [];
    }

    return [
      {
        ...node,
        children,
        permissions: [
          ...(selfSelected ? [node.selfPermission] : []),
          ...children.flatMap((child) => child.permissions),
        ],
      },
    ];
  });
}

function flattenMenuPermissionTree(
  nodes: MenuPermissionNode[],
  forceExpanded = false,
) {
  return flattenVisibleMenuPermissionTree(nodes, [], forceExpanded);
}

function flattenVisibleMenuPermissionTree(
  nodes: MenuPermissionNode[],
  ancestorLineIndexes: number[] = [],
  forceExpanded = false,
): VisibleMenuPermissionNode[] {
  const menuNodes = nodes.filter((node) => node.type === 'menu');

  return menuNodes.flatMap((node, index) => {
    const isLastSibling = index === menuNodes.length - 1;
    const expanded =
      forceExpanded ||
      expandedMenuNodeIds.value.has(node.id) ||
      !hasMenuChildren(node);
    const childAncestorLineIndexes = isLastSibling
      ? ancestorLineIndexes
      : [...ancestorLineIndexes, node.depth];

    return [
      {
        ...node,
        ancestorLineIndexes,
        isLastSibling,
      },
      ...(expanded
        ? flattenVisibleMenuPermissionTree(
            node.children,
            childAncestorLineIndexes,
            forceExpanded,
          )
        : []),
    ];
  });
}

function getMenuOperationChildren(node: MenuPermissionNode) {
  return node.children.filter((child) => child.type === 'operation');
}

function getMenuChildren(node: MenuPermissionNode) {
  return node.children.filter((child) => child.type === 'menu');
}

function hasMenuChildren(node: MenuPermissionNode) {
  return getMenuChildren(node).length > 0;
}

function getMenuPermissionRowClass(node: VisibleMenuPermissionNode) {
  if (node.depth === 0) {
    return 'bg-muted/20';
  }

  if (getMenuOperationChildren(node).length > 0) {
    return 'bg-background';
  }

  return 'bg-transparent';
}

function getDefaultExpandedMenuNodeIds(nodes: MenuPermissionNode[]) {
  return nodes.flatMap((node): string[] => {
    const current =
      node.depth <= DEFAULT_EXPANDED_MENU_DEPTH && hasMenuChildren(node)
        ? [node.id]
        : [];

    return [
      ...current,
      ...getDefaultExpandedMenuNodeIds(getMenuChildren(node)),
    ];
  });
}

function getMenuTreeGuideLineLeft(depth: number) {
  return toDesignRem(
    MENU_TREE_ROW_PADDING_LEFT +
    depth * MENU_TREE_INDENT_SIZE +
    MENU_TREE_SWITCHER_SIZE +
    MENU_TREE_NODE_GAP +
    MENU_TREE_CHECKBOX_SIZE / 2,
  );
}

function getMenuTreeNodePaddingLeft(depth: number) {
  return toDesignRem(depth * MENU_TREE_INDENT_SIZE);
}

function isMenuNodeExpanded(node: MenuPermissionNode) {
  return expandedMenuNodeIds.value.has(node.id);
}

function toggleMenuNodeExpanded(node: MenuPermissionNode) {
  const next = new Set(expandedMenuNodeIds.value);

  if (next.has(node.id)) {
    next.delete(node.id);
  } else {
    next.add(node.id);
  }

  expandedMenuNodeIds.value = next;
}

function getResourcePermissions(resourceItem: RbacResourceNode) {
  return (resourceItem.actionList || [])
    .map((actionItem) => actionItem.permissionExpr)
    .filter(Boolean);
}

function getTypePermissions(typeItem: RbacTypeNode) {
  return (typeItem.resList || []).flatMap((resourceItem) =>
    getResourcePermissions(resourceItem),
  );
}

function getResourceName(resourceItem: {
  domain?: string;
  id?: null | string;
  name?: null | string;
  type?: string;
}) {
  return String(resourceItem.name || '').trim();
}

function getResourceKey(
  resourceItem: {
    domain?: string;
    id?: null | string;
    name?: null | string;
    type?: string;
  },
  resourceIndex: number,
) {
  return (
    [
      resourceItem.domain,
      resourceItem.type,
      resourceItem.id,
      getResourceName(resourceItem),
    ]
      .filter(Boolean)
      .join('|') || `resource-${resourceIndex}`
  );
}

function getActionKey(actionItem: {
  action?: string;
  id?: null | string;
  label?: null | string;
  name?: null | string;
  permissionExpr: string;
}) {
  return (
    actionItem.id || actionItem.permissionExpr || actionItem.action || 'unknown'
  );
}

function getActionDisplayName(actionItem: {
  action?: string;
  id?: null | string;
  label?: null | string;
  name?: null | string;
  permissionExpr: string;
}) {
  return (
    actionItem.label ||
    actionItem.action ||
    actionItem.name ||
    actionItem.id ||
    getPermissionActionName(actionItem.permissionExpr)
  );
}

function isActionSelected(permissionExpr: string) {
  return RbacPermissionMatchUtils.simpleMatchList(
    permissionExpr,
    props.value.map((permission) => projectOperationPermission(permission)),
  );
}

function isSelectionComplete(expression: string) {
  return operationResources.value.has(expression)
    ? isOperationSelected(expression)
    : isActionSelected(expression);
}

function isAllSelected(permissions: string[]) {
  return (
    permissions.length > 0 &&
    permissions.every((permission) => isSelectionComplete(permission))
  );
}

function isSomeSelected(permissions: string[]) {
  return permissions.some(
    (permission) =>
      isSelectionComplete(permission) || isOperationIndeterminate(permission),
  );
}

function isPermissionNodeSelected(
  _permissionExpr: string,
  permissions: string[],
) {
  return isSomeSelected(permissions);
}

function isPermissionNodeIndeterminate(
  _permissionExpr: string,
  _permissions: string[],
) {
  return false;
}

function getSelectedPermissionCount(permissions: string[]) {
  return permissions.filter((permission) => isSelectionComplete(permission))
    .length;
}

function getPermissionCountText(permissions: string[]) {
  return `${getSelectedPermissionCount(permissions)}/${permissions.length}`;
}
</script>

<template>
  <div class="permission-tree-editor space-y-5">
    <Modal
      width="32.5rem"
      v-if="pendingRemoval"
      :open="true"
      :title="pendingRemoval.permissions.some(p => p.includes(':系统数据-系统菜单:')) ? '确认取消菜单权限' : '确认取消操作权限'"
      ok-text="确认"
      cancel-text="返回"
      :mask-closable="false"
      @ok="confirmRemoval"
      @cancel="pendingRemoval = null"
    >
      <p>
        将同时取消以下
        {{ pendingRemoval?.resources.length || 0 }} 个关联的资源权限：
      </p>
      <ul
        class="mt-3 max-h-[50vh] list-inside list-disc space-y-2 overflow-y-auto"
      >
        <li
          v-for="resource in pendingRemoval?.resources || []"
          :key="resource.expression"
        >
          {{ resource.name }}
        </li>
      </ul>
    </Modal>
    <p class="text-muted-foreground text-xs">
      相同权限在所有位置同步勾选或取消，仅对当前授权对象生效；共享数量包含当前位置，保存后生效。
    </p>
    <div
      v-if="cancelledSharedPermissions.length > 0"
      role="status"
      class="bg-primary/5 text-foreground rounded-lg px-3 py-2 text-sm"
    >
      已同步取消
      {{ cancelledSharedPermissions.length }}
      项共享权限，其他位置的相同权限也已取消，保存后生效。
      <button
        type="button"
        class="text-primary ml-2 underline"
        @click="showPermissionLocations(cancelledSharedPermissions)"
      >
        查看同步取消的位置
      </button>
    </div>
    <Modal
      v-model:open="locationDetailsOpen"
      title="权限共享位置"
      :footer="null"
      :width="designModalWidth('40rem')"
    >
      <p class="text-muted-foreground mb-3 text-sm">
        以下位置共享同一权限的勾选状态，在任一位置取消，其他位置也会同步取消；保存后生效。
      </p>
      <div class="max-h-[60vh] space-y-4 overflow-y-auto">
        <section v-for="item in locationDetails" :key="item.expression">
          <p class="text-muted-foreground break-all text-xs">
            {{ item.expression }} · 共享 {{ item.locations.length }} 处
          </p>
          <ol class="mt-2 list-inside list-decimal space-y-1 text-sm">
            <li
              v-for="(location, index) in item.locations"
              :key="index"
              class="break-words"
            >
              {{ location }}
            </li>
          </ol>
        </section>
      </div>
    </Modal>
    <div v-if="!hasPermissionTree" class="flex flex-wrap gap-2">
      <div
        v-for="moduleItem in modules"
        :key="moduleItem.id"
        :class="
          activeModuleId === moduleItem.id
            ? 'border-primary bg-primary/5 text-primary shadow-sm'
            : 'border-border bg-muted/30 text-muted-foreground hover:bg-muted'
        "
        data-test="permission-module-tab"
        class="cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition"
        @click="activeModuleId = moduleItem.id"
      >
        {{ moduleItem.name || moduleItem.id }}
      </div>
    </div>

    <div
      v-if="hasPermissionTree || activeModule"
      :key="hasPermissionTree ? 'permission-tree' : activeModule?.id"
      class="bg-card space-y-4 rounded-2xl p-4"
    >
      <div v-if="hasPermissionTree" class="flex flex-wrap gap-2">
        <button
          v-for="rootNode in visiblePermissionRoots"
          :key="rootNode.id"
          :class="
            activePermissionRoot?.id === rootNode.id
              ? 'border-primary bg-primary/5 text-primary shadow-sm'
              : 'border-border bg-muted/30 text-muted-foreground hover:bg-muted'
          "
          :data-test="`permission-root-tab-${rootNode.id}`"
          class="cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition"
          type="button"
          @click="activePermissionRootId = rootNode.id"
        >
          {{ rootNode.title || rootNode.id }}
          <span
            v-if="rootNode.children.length > 0"
            class="ml-1 text-xs opacity-75"
          >
            {{ rootNode.children.length }} 项
          </span>
          <span
            v-if="selectedPermissionCount(rootNode.children) > 0"
            :aria-label="`已选 ${selectedPermissionCount(rootNode.children)} 项`"
            :data-test="`permission-root-selected-count-${rootNode.id}`"
            class="bg-success text-success-foreground ml-2 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[0.625rem] leading-4"
          >
            {{ selectedPermissionCount(rootNode.children) }}
          </span>
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-1">
          <div
            v-if="hasPermissionTree"
            class="flex flex-wrap items-center gap-3"
          >
            <Checkbox
              :disabled="readOnly"
              v-if="!isSingleSelection"
              :checked="isAllSelected(activeTabPermissions)"
              :indeterminate="
                isSomeSelected(activeTabPermissions) &&
                !isAllSelected(activeTabPermissions)
              "
              data-test="permission-tree-toggle"
              @change="
                handleTogglePermissions(
                  activeTabPermissions,
                  ($event.target as HTMLInputElement).checked,
                )
              "
            >
              <span class="text-foreground text-sm font-medium">
                已选 {{ activeSelectedCount }}
                <span class="text-muted-foreground ml-2">
                  未选 {{ activeUnselectedCount }}
                </span>
              </span>
            </Checkbox>
            <span v-else class="text-foreground text-sm font-medium">
              已选 {{ activeSelectedCount }}
              <span class="text-muted-foreground ml-2">
                未选 {{ activeUnselectedCount }}
              </span>
            </span>
            <Checkbox
              :disabled="readOnly"
              :checked="onlySelected"
              data-test="permission-only-selected-toggle"
              @change="
                selectedOnlyToggle = ($event.target as HTMLInputElement).checked
              "
            >
              只显示选中项
            </Checkbox>
          </div>
          <Checkbox
              :disabled="readOnly"
            v-else-if="!isSingleSelection && activeModule"
            :checked="isAllSelected(activeModulePermissions)"
            :indeterminate="
              isSomeSelected(activeModulePermissions) &&
              !isAllSelected(activeModulePermissions)
            "
            data-test="permission-module-toggle"
            @change="
              handleTogglePermissions(
                activeModulePermissions,
                ($event.target as HTMLInputElement).checked,
              )
            "
          >
            <span class="text-foreground text-base font-semibold">
              {{ activeModuleTitle }}
            </span>
          </Checkbox>
          <span
            v-else-if="activeModule"
            class="text-foreground text-base font-semibold"
          >
            {{ activeModuleTitle }}
          </span>
          <div v-if="!hasPermissionTree" class="text-muted-foreground text-xs">
            已选 {{ activeSelectedCount }} /
            {{ activePermissionCount }}
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input
            v-model="keyword"
            class="border-border bg-background placeholder:text-muted-foreground focus:border-primary focus:ring-primary/10 w-full max-w-xs rounded-lg border px-3 py-2 text-sm outline-none transition focus:ring-2"
            data-test="permission-search"
            :placeholder="
              hasPermissionTree
                ? '搜索节点、备注或权限表达式'
                : '搜索动作、资源或权限表达式'
            "
            type="text"
          />
        </div>
      </div>

      <div v-if="hasPermissionTree && !activeModule" class="space-y-1">
        <div
          v-if="activeRootInlinePermissionNodes.length > 0"
          class="bg-muted/20 rounded-lg px-3 py-2"
        >
          <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
            <component
              :disabled="readOnly"
              :is="isSingleSelection ? Radio : Checkbox"
              v-for="inlineNode in activeRootInlinePermissionNodes"
              :key="inlineNode.id"
              :checked="
                inlineNode.isOperation
                  ? isOperationSelected(inlineNode.permissionExpr)
                  : isActionSelected(inlineNode.permissionExpr)
              "
              :indeterminate="
                !isSingleSelection &&
                inlineNode.isOperation &&
                isOperationIndeterminate(inlineNode.permissionExpr)
              "
              class="permission-tree-choice"
              :data-test="`permission-${inlineNode.permissionExpr}`"
              @change="
                handleToggle(
                  inlineNode.permissionExpr,
                  ($event.target as HTMLInputElement).checked,
                  '',
                  inlineNode.isOperation,
                )
              "
            >
              <span class="inline-block max-w-[12rem] truncate align-bottom">
                <IconifyIcon
                  class="text-muted-foreground mr-1 inline size-3.5 align-[-0.125rem]"
                  :icon="viewNodeIcon(inlineNode)"
                />
                {{ inlineNode.title }}
              </span>
              <LinkedResourceBadge
                v-if="inlineNode.isOperation"
                :id="inlineNode.id"
                :permission-expr="inlineNode.permissionExpr"
              />
              <SharedPermissionBadge
                :permission-expr="inlineNode.permissionExpr"
              />
              <AttrGroupPermissions
                :read-only="readOnly"
                v-if="
                  !isSingleSelection &&
                  attrGroups(inlineNode.permissionExpr).length > 0
                "
                :groups="attrGroups(inlineNode.permissionExpr)"
                :enabled="isActionSelected(inlineNode.permissionExpr)"
                :selected="value"
                @toggle="
                  (groupExpression, checked) =>
                    toggleAttrGroup(
                      inlineNode.permissionExpr,
                      groupExpression,
                      checked,
                    )
                "
              />
              <ApiScopedDataPermissions
                :read-only="readOnly"
                v-if="
                  !isSingleSelection &&
                  hasScopedControls(inlineNode.permissionExpr)
                "
                :attributes="scopedAttributes(inlineNode.permissionExpr)"
                :groups="operationStaticGroups(inlineNode.permissionExpr)"
                :enabled="isActionSelected(inlineNode.permissionExpr)"
                :operation="inlineNode.permissionExpr"
                :selected="value"
                @toggle-group="
                  (name, checked) =>
                    toggleScopedGroup(inlineNode.permissionExpr, name, checked)
                "
                @toggle-values="
                  (sourceField, values, checked) =>
                    toggleScopedValues(
                      inlineNode.permissionExpr,
                      sourceField,
                      values,
                      checked,
                    )
                "
              />
            </component>
          </div>
        </div>
        <div
          v-for="node in visiblePermissionNodes"
          :key="node.id"
          :class="getPermissionRowClass(node)"
          class="hover:bg-muted/40 relative rounded-lg py-2 pl-3 pr-3 transition"
        >
          <span
            v-for="lineDepth in node.ancestorLineIndexes"
            :key="lineDepth"
            class="border-border/80 pointer-events-none absolute bottom-0 top-0 border-l border-dashed"
            :style="{ left: getMenuTreeGuideLineLeft(lineDepth) }"
          ></span>
          <span
            v-if="node.depth > 0"
            class="border-border/80 pointer-events-none absolute border-l border-dashed"
            :class="node.isLastSibling ? 'top-0 h-[1.125rem]' : 'bottom-0 top-0'"
            :style="{ left: getMenuTreeGuideLineLeft(node.depth - 1) }"
          ></span>
          <span
            v-if="node.depth > 0"
            class="border-border/80 pointer-events-none absolute top-[1.125rem] border-t border-dashed"
            :style="{
              left: getMenuTreeGuideLineLeft(node.depth - 1),
              width: toDesignRem(MENU_TREE_INDENT_SIZE),
            }"
          ></span>

          <div
            class="relative flex items-start gap-1"
            :style="{ paddingLeft: getMenuTreeNodePaddingLeft(node.depth) }"
          >
            <button
              v-if="hasPermissionChildren(node)"
              :aria-expanded="isPermissionNodeExpanded(node)"
              :aria-label="
                isPermissionNodeExpanded(node) ? '收起权限节点' : '展开权限节点'
              "
              :data-test="`permission-tree-expand-${node.id}`"
              class="text-muted-foreground hover:bg-muted hover:text-foreground mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded transition"
              type="button"
              @click="togglePermissionNodeExpanded(node)"
            >
              <span
                class="text-xs leading-none transition-transform"
                :class="isPermissionNodeExpanded(node) ? 'rotate-90' : ''"
              >
                ▶
              </span>
            </button>
            <span v-else class="mt-0.5 size-5 shrink-0"></span>

            <div class="min-w-0 flex-1">
              <div
                class="flex items-center gap-2 overflow-x-auto whitespace-nowrap"
              >
                <Checkbox
              :disabled="readOnly"
                  v-if="!isSingleSelection"
                  :checked="
                    isManualMenuPermissionNode(node)
                      ? isSelectionComplete(node.permissionExpr)
                      : isPermissionNodeSelected(
                          node.permissionExpr,
                          node.permissions,
                        )
                  "
                  class="permission-tree-choice"
                  :indeterminate="
                    isManualMenuPermissionNode(node)
                      ? isActionSelected(node.permissionExpr) && !isSelectionComplete(node.permissionExpr)
                      : isPermissionNodeIndeterminate(
                      node.permissionExpr,
                      node.permissions,
                    )
                  "
                  :data-test="`permission-node-${node.id}`"
                  @change="
                    handlePermissionNodeToggle(
                      node,
                      ($event.target as HTMLInputElement).checked,
                    )
                  "
                >
                  <span
                    class="text-foreground inline-flex items-center gap-1.5 text-sm font-medium"
                  >
                    <IconifyIcon
                      class="text-muted-foreground inline-flex size-3.5 shrink-0 items-center justify-center"
                      :icon="getPermissionNodeTypeIcon(node.nodeType)"
                    />
                    <Tooltip
                      v-if="hasOwnPermissionMarker(node)"
                      :title="`节点自身权限：${node.permissionExpr}`"
                    >
                      <span
                        class="bg-primary size-2 rounded-full"
                        aria-label="节点自身权限"
                      ></span>
                    </Tooltip>
                    {{ node.title }}
                  </span>
                  <LinkedResourceBadge
                    v-if="isManualMenuPermissionNode(node)"
                    :id="node.id"
                    :permission-expr="node.permissionExpr"
                  />
                  <SharedPermissionBadge
                    :permission-expr="node.permissionExpr"
                  />
                  <AttrGroupPermissions
                :read-only="readOnly"
                    v-if="
                      !isSingleSelection &&
                      attrGroups(node.permissionExpr).length > 0
                    "
                    :groups="attrGroups(node.permissionExpr)"
                    :enabled="isActionSelected(node.permissionExpr)"
                    :selected="value"
                    @toggle="
                      (groupExpression, checked) =>
                        toggleAttrGroup(
                          node.permissionExpr,
                          groupExpression,
                          checked,
                        )
                    "
                  />
                  <ApiScopedDataPermissions
                :read-only="readOnly"
                    v-if="
                      !isSingleSelection &&
                      hasScopedControls(node.permissionExpr)
                    "
                    :attributes="scopedAttributes(node.permissionExpr)"
                    :groups="operationStaticGroups(node.permissionExpr)"
                    :enabled="isActionSelected(node.permissionExpr)"
                    :operation="node.permissionExpr"
                    :selected="value"
                    @toggle-group="
                      (name, checked) =>
                        toggleScopedGroup(node.permissionExpr, name, checked)
                    "
                    @toggle-values="
                      (sourceField, values, checked) =>
                        toggleScopedValues(
                          node.permissionExpr,
                          sourceField,
                          values,
                          checked,
                        )
                    "
                  />
                  <span
                    v-if="node.permissions.length > 0"
                    class="text-muted-foreground ml-2 text-xs leading-5"
                  >
                    {{ getPermissionCountText(node.permissions) }}
                  </span>
                </Checkbox>
                <component
              :disabled="readOnly"
                  :is="Radio"
                  v-else-if="node.permissionExpr"
                  :checked="isActionSelected(node.permissionExpr)"
                  class="permission-tree-choice"
                  :data-test="`permission-${node.permissionExpr}`"
                  @change="handleToggle(node.permissionExpr, true)"
                >
                  <span
                    class="text-foreground inline-flex items-center gap-1.5 text-sm font-medium"
                  >
                    <IconifyIcon
                      class="text-muted-foreground inline-flex size-3.5 shrink-0 items-center justify-center"
                      :icon="getPermissionNodeTypeIcon(node.nodeType)"
                    />
                    {{ node.title }}
                  </span>
                  <LinkedResourceBadge
                    v-if="isManualMenuPermissionNode(node)"
                    :id="node.id"
                    :permission-expr="node.permissionExpr"
                  />
                  <SharedPermissionBadge
                    :permission-expr="node.permissionExpr"
                  />
                  <AttrGroupPermissions
                :read-only="readOnly"
                    v-if="
                      !isSingleSelection &&
                      attrGroups(node.permissionExpr).length > 0
                    "
                    :groups="attrGroups(node.permissionExpr)"
                    :enabled="isActionSelected(node.permissionExpr)"
                    :selected="value"
                    @toggle="
                      (groupExpression, checked) =>
                        toggleAttrGroup(
                          node.permissionExpr,
                          groupExpression,
                          checked,
                        )
                    "
                  />
                  <ApiScopedDataPermissions
                :read-only="readOnly"
                    v-if="
                      !isSingleSelection &&
                      hasScopedControls(node.permissionExpr)
                    "
                    :attributes="scopedAttributes(node.permissionExpr)"
                    :groups="operationStaticGroups(node.permissionExpr)"
                    :enabled="isActionSelected(node.permissionExpr)"
                    :operation="node.permissionExpr"
                    :selected="value"
                    @toggle-group="
                      (name, checked) =>
                        toggleScopedGroup(node.permissionExpr, name, checked)
                    "
                    @toggle-values="
                      (sourceField, values, checked) =>
                        toggleScopedValues(
                          node.permissionExpr,
                          sourceField,
                          values,
                          checked,
                        )
                    "
                  />
                </component>
                <span
                  v-else
                  class="text-foreground inline-flex items-center gap-1.5 text-sm font-medium"
                >
                  <IconifyIcon
                    class="text-muted-foreground inline-flex size-3.5 shrink-0 items-center justify-center"
                    :icon="getPermissionNodeTypeIcon(node.nodeType)"
                  />
                  {{ node.title }}
                </span>

                <!-- 信息权限与实体保持同一行，只修改已经授权的接口。 -->
                <span
                  v-if="
                    !isSingleSelection &&
                    node.nodeType === PermissionTreeNodeTypeEnum.ResourceType &&
                    inlineOperationKey(node) &&
                    (entityScopedCatalog(node).groups.length > 0 ||
                      entityScopedCatalog(node).attributes.length > 0)
                  "
                  class="inline-flex shrink-0 items-center"
                  data-test="permission-wildcard-inline"
                >
                  <ApiScopedDataPermissions
                :read-only="readOnly"
                    :attributes="entityScopedCatalog(node).attributes"
                    :disabled-fields="
                      entityScopedCatalog(node)
                        .attributes.map(
                          (item) =>
                            `${item.sourceKind}#${item.sourceKey}#${item.attribute}`,
                        )
                        .filter(
                          (key) =>
                            inlineEligibleOperations(node, key, true).length ===
                            0,
                        )
                    "
                    :disabled-groups="
                      entityScopedCatalog(node)
                        .groups.map((item) => item.name.replaceAll(/\s+/gu, ''))
                        .filter(
                          (name) =>
                            inlineEligibleOperations(node, name, false)
                              .length === 0,
                        )
                    "
                    :enabled="inlineOperations(node).length > 0"
                    :groups="entityScopedCatalog(node).groups"
                    :operation="inlineOperationKey(node)"
                    :partial-groups="inlinePartialGroups(node)"
                    :partial-values="inlinePartialValues(node)"
                    :selected="inlineSelected(node)"
                    @toggle-group="
                      (name, checked) => toggleInlineGroup(node, name, checked)
                    "
                    @toggle-values="
                      (sourceField, values, checked) =>
                        toggleInlineValues(node, sourceField, values, checked)
                    "
                  />
                </span>
              </div>

              <AttrGroupPermissions
                :read-only="readOnly"
                v-if="
                  !isSingleSelection &&
                  entityAttrGroups(node).some((group) =>
                    RbacPermissionMatchUtils.simpleMatchList(
                      group.permissionExpr,
                      value,
                    ),
                  )
                "
                inline
                :groups="entityAttrGroups(node)"
                :enabled="false"
                :selected="value"
                @toggle="
                  (groupExpression, checked) =>
                    toggleEntityAttrGroup(node, groupExpression, checked)
                "
              />

              <DataAttrPermissions
                :read-only="readOnly"
                v-if="!isSingleSelection && node.dataAttrs.length > 0"
                :attributes="node.dataAttrs"
                :selected="value"
                @toggle="
                  (expressions, checked) =>
                    toggleDataAttrs(node, expressions, checked)
                "
              />

              <div
                v-if="getPermissionInlineChildren(node).length > 0"
                class="border-border/70 bg-muted/20 ml-7 mt-2 rounded-lg border-l px-3 py-2"
              >
                <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <component
              :disabled="readOnly"
                    :is="isSingleSelection ? Radio : Checkbox"
                    v-for="inlineNode in getPermissionInlineChildren(node)"
                    :key="inlineNode.id"
                    :checked="
                      inlineNode.isOperation
                        ? isOperationSelected(inlineNode.permissionExpr)
                        : isActionSelected(inlineNode.permissionExpr)
                    "
                    :indeterminate="
                      !isSingleSelection &&
                      inlineNode.isOperation &&
                      isOperationIndeterminate(inlineNode.permissionExpr)
                    "
                    class="permission-tree-choice"
                    :data-test="`permission-${inlineNode.permissionExpr}`"
                    @change="
                      handleToggle(
                        inlineNode.permissionExpr,
                        ($event.target as HTMLInputElement).checked,
                        node.permissionExpr,
                        inlineNode.isOperation,
                        isManualMenuPermissionNode(node),
                      )
                    "
                  >
                    <span
                      class="inline-block max-w-[12rem] truncate align-bottom"
                    >
                      <IconifyIcon
                        class="text-muted-foreground mr-1 inline size-3.5 align-[-0.125rem]"
                        :icon="viewNodeIcon(inlineNode)"
                      />
                      {{ inlineNode.title }}
                    </span>
                    <LinkedResourceBadge
                      v-if="inlineNode.isOperation"
                      :id="inlineNode.id"
                      :permission-expr="inlineNode.permissionExpr"
                    />
                    <SharedPermissionBadge
                      :permission-expr="inlineNode.permissionExpr"
                    />
                    <AttrGroupPermissions
                :read-only="readOnly"
                      v-if="
                        !isSingleSelection &&
                        attrGroups(inlineNode.permissionExpr).length > 0
                      "
                      :groups="attrGroups(inlineNode.permissionExpr)"
                      :enabled="isActionSelected(inlineNode.permissionExpr)"
                      :selected="value"
                      @toggle="
                        (groupExpression, checked) =>
                          toggleAttrGroup(
                            inlineNode.permissionExpr,
                            groupExpression,
                            checked,
                          )
                      "
                    />
                    <ApiScopedDataPermissions
                :read-only="readOnly"
                      v-if="
                        !isSingleSelection &&
                        hasScopedControls(inlineNode.permissionExpr)
                      "
                      :attributes="scopedAttributes(inlineNode.permissionExpr)"
                      :groups="operationStaticGroups(inlineNode.permissionExpr)"
                      :enabled="isActionSelected(inlineNode.permissionExpr)"
                      :operation="inlineNode.permissionExpr"
                      :selected="value"
                      @toggle-group="
                        (name, checked) =>
                          toggleScopedGroup(
                            inlineNode.permissionExpr,
                            name,
                            checked,
                          )
                      "
                      @toggle-values="
                        (sourceField, values, checked) =>
                          toggleScopedValues(
                            inlineNode.permissionExpr,
                            sourceField,
                            values,
                            checked,
                          )
                      "
                    />
                  </component>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="isMenuModuleActive" class="space-y-1">
        <div
          v-for="node in visibleMenuPermissionNodes"
          :key="node.id"
          :class="getMenuPermissionRowClass(node)"
          class="hover:bg-muted/40 relative rounded-lg py-2 pl-3 pr-3 transition"
        >
          <span
            v-for="lineDepth in node.ancestorLineIndexes"
            :key="lineDepth"
            class="border-border/80 pointer-events-none absolute bottom-0 top-0 border-l border-dashed"
            :style="{ left: getMenuTreeGuideLineLeft(lineDepth) }"
          ></span>
          <span
            v-if="node.depth > 0"
            class="border-border/80 pointer-events-none absolute border-l border-dashed"
            :class="node.isLastSibling ? 'top-0 h-[1.125rem]' : 'bottom-0 top-0'"
            :style="{ left: getMenuTreeGuideLineLeft(node.depth - 1) }"
          ></span>
          <span
            v-if="node.depth > 0"
            class="border-border/80 pointer-events-none absolute top-[1.125rem] border-t border-dashed"
            :style="{
              left: getMenuTreeGuideLineLeft(node.depth - 1),
              width: toDesignRem(MENU_TREE_INDENT_SIZE),
            }"
          ></span>

          <div
            class="relative flex items-start gap-1"
            :style="{ paddingLeft: getMenuTreeNodePaddingLeft(node.depth) }"
          >
            <button
              v-if="hasMenuChildren(node)"
              :aria-expanded="isMenuNodeExpanded(node)"
              :aria-label="isMenuNodeExpanded(node) ? '收起菜单' : '展开菜单'"
              :data-test="`permission-menu-expand-${node.id}`"
              class="text-muted-foreground hover:bg-muted hover:text-foreground mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded transition"
              type="button"
              @click="toggleMenuNodeExpanded(node)"
            >
              <span
                class="text-xs leading-none transition-transform"
                :class="isMenuNodeExpanded(node) ? 'rotate-90' : ''"
              >
                ▶
              </span>
            </button>
            <span v-else class="mt-0.5 size-5 shrink-0"></span>

            <div class="min-w-0 flex-1">
              <Checkbox
              :disabled="readOnly"
                :checked="isActionSelected(node.selfPermission)"
                :data-test="`permission-${node.permissionExpr}`"
                @change="
                  handleToggle(
                    node.selfPermission,
                    ($event.target as HTMLInputElement).checked,
                    '',
                    false,
                    true,
                    menuAncestors(node.id, node.menuPath || '', node.selfPermission, ($event.target as HTMLInputElement).checked),
                  )
                "
              >
                <span
                  class="text-foreground inline-flex items-center gap-1.5 text-sm font-medium"
                >
                  <IconifyIcon
                    class="text-muted-foreground size-3.5 shrink-0"
                    :icon="getMenuPermissionNodeIcon(node)"
                  />
                  <Tooltip
                    v-if="
                      node.children.length > 0 &&
                      normalizePermissionExpr(node.selfPermission) &&
                      isValidPermissionExpr(node.selfPermission)
                    "
                    :title="`节点自身权限：${node.selfPermission}`"
                  >
                    <span
                      class="bg-primary size-2 rounded-full"
                      aria-label="节点自身权限"
                    ></span>
                  </Tooltip>
                  {{ node.title }}
                </span>
                <SharedPermissionBadge :permission-expr="node.permissionExpr" />
                <AttrGroupPermissions
                :read-only="readOnly"
                  v-if="
                    !isSingleSelection &&
                    attrGroups(node.permissionExpr).length > 0
                  "
                  :groups="attrGroups(node.permissionExpr)"
                  :enabled="isActionSelected(node.permissionExpr)"
                  :selected="value"
                  @toggle="
                    (groupExpression, checked) =>
                      toggleAttrGroup(
                        node.permissionExpr,
                        groupExpression,
                        checked,
                      )
                  "
                />
                <ApiScopedDataPermissions
                :read-only="readOnly"
                  v-if="
                    !isSingleSelection && hasScopedControls(node.permissionExpr)
                  "
                  :attributes="scopedAttributes(node.permissionExpr)"
                  :groups="operationStaticGroups(node.permissionExpr)"
                  :enabled="isActionSelected(node.permissionExpr)"
                  :operation="node.permissionExpr"
                  :selected="value"
                  @toggle-group="
                    (name, checked) =>
                      toggleScopedGroup(node.permissionExpr, name, checked)
                  "
                  @toggle-values="
                    (sourceField, values, checked) =>
                      toggleScopedValues(
                        node.permissionExpr,
                        sourceField,
                        values,
                        checked,
                      )
                  "
                />
                <span
                  v-if="node.permissions.length > 0"
                  class="text-muted-foreground ml-2 text-xs"
                >
                  {{ getPermissionCountText(node.permissions) }}
                </span>
              </Checkbox>

              <div
                v-if="getMenuOperationChildren(node).length > 0"
                class="border-border/70 bg-muted/20 ml-7 mt-2 rounded-lg border-l px-3 py-2"
              >
                <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <Checkbox
              :disabled="readOnly"
                    v-for="operationNode in getMenuOperationChildren(node)"
                    :key="operationNode.id"
                    :checked="isOperationSelected(operationNode.permissionExpr)"
                    :indeterminate="
                      isOperationIndeterminate(operationNode.permissionExpr)
                    "
                    :data-test="`permission-${operationNode.permissionExpr}`"
                    @change="
                      handleToggle(
                        operationNode.permissionExpr,
                        ($event.target as HTMLInputElement).checked,
                        '',
                        true,
                        true,
                      )
                    "
                  >
                    <span
                      class="inline-block max-w-[12rem] truncate align-bottom"
                    >
                      <IconifyIcon
                        class="text-muted-foreground mr-1 inline size-3.5 align-[-0.125rem]"
                        :icon="getMenuPermissionNodeIcon(operationNode)"
                      />
                      {{ operationNode.title }}
                    </span>
                    <LinkedResourceBadge
                      :id="operationNode.id"
                      :permission-expr="operationNode.permissionExpr"
                    />
                    <SharedPermissionBadge
                      :permission-expr="operationNode.permissionExpr"
                    />
                    <AttrGroupPermissions
                :read-only="readOnly"
                      v-if="
                        !isSingleSelection &&
                        attrGroups(operationNode.permissionExpr).length > 0
                      "
                      :groups="attrGroups(operationNode.permissionExpr)"
                      :enabled="isActionSelected(operationNode.permissionExpr)"
                      :selected="value"
                      @toggle="
                        (groupExpression, checked) =>
                          toggleAttrGroup(
                            operationNode.permissionExpr,
                            groupExpression,
                            checked,
                          )
                      "
                    />
                    <ApiScopedDataPermissions
                :read-only="readOnly"
                      v-if="
                        !isSingleSelection &&
                        hasScopedControls(operationNode.permissionExpr)
                      "
                      :attributes="
                        scopedAttributes(operationNode.permissionExpr)
                      "
                      :groups="
                        operationStaticGroups(operationNode.permissionExpr)
                      "
                      :enabled="isActionSelected(operationNode.permissionExpr)"
                      :operation="operationNode.permissionExpr"
                      :selected="value"
                      @toggle-group="
                        (name, checked) =>
                          toggleScopedGroup(
                            operationNode.permissionExpr,
                            name,
                            checked,
                          )
                      "
                      @toggle-values="
                        (sourceField, values, checked) =>
                          toggleScopedValues(
                            operationNode.permissionExpr,
                            sourceField,
                            values,
                            checked,
                          )
                      "
                    />
                  </Checkbox>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <template v-else>
        <div
          v-for="typeItem in filteredTypeList"
          :key="typeItem.id"
          class="bg-muted/30 rounded-2xl p-4"
        >
          <div class="mb-3 flex items-center gap-2">
            <Checkbox
              :disabled="readOnly"
              v-if="!isSingleSelection"
              :checked="isAllSelected(getTypePermissions(typeItem))"
              :indeterminate="
                isSomeSelected(getTypePermissions(typeItem)) &&
                !isAllSelected(getTypePermissions(typeItem))
              "
              @change="
                handleTogglePermissions(
                  getTypePermissions(typeItem),
                  ($event.target as HTMLInputElement).checked,
                )
              "
            >
              <span class="bg-primary h-4 w-1 rounded-full"></span>
              <span class="text-foreground text-[0.9375rem] font-semibold">
                {{ typeItem.name || typeItem.id }}
              </span>
            </Checkbox>
            <template v-else>
              <span class="bg-primary h-4 w-1 rounded-full"></span>
              <span class="text-foreground text-[0.9375rem] font-semibold">
                {{ typeItem.name || typeItem.id }}
              </span>
            </template>
          </div>

          <div class="space-y-3 pl-4">
            <div
              v-for="(resourceItem, resourceIndex) in typeItem.resList || []"
              :key="getResourceKey(resourceItem, resourceIndex)"
              class="bg-card rounded-xl px-4 py-3"
            >
              <div
                v-if="getResourceName(resourceItem)"
                class="mb-2 flex items-center gap-2"
              >
                <Checkbox
              :disabled="readOnly"
                  v-if="!isSingleSelection"
                  :checked="isAllSelected(getResourcePermissions(resourceItem))"
                  :indeterminate="
                    isSomeSelected(getResourcePermissions(resourceItem)) &&
                    !isAllSelected(getResourcePermissions(resourceItem))
                  "
                  @change="
                    handleTogglePermissions(
                      getResourcePermissions(resourceItem),
                      ($event.target as HTMLInputElement).checked,
                    )
                  "
                >
                  <span class="text-muted-foreground text-sm font-medium">
                    {{ getResourceName(resourceItem) }}
                  </span>
                </Checkbox>
                <span v-else class="text-muted-foreground text-sm font-medium">
                  {{ getResourceName(resourceItem) }}
                </span>
              </div>

              <div
                class="flex flex-wrap gap-x-6 gap-y-3"
                :class="getResourceName(resourceItem) ? 'pl-6' : ''"
              >
                <component
              :disabled="readOnly"
                  :is="isSingleSelection ? Radio : Checkbox"
                  v-for="actionItem in resourceItem.actionList || []"
                  :key="getActionKey(actionItem)"
                  :checked="isActionSelected(actionItem.permissionExpr)"
                  :data-test="`permission-${actionItem.permissionExpr}`"
                  @change="
                    handleToggle(
                      actionItem.permissionExpr,
                      ($event.target as HTMLInputElement).checked,
                    )
                  "
                >
                  <span class="truncate">
                    <IconifyIcon
                      class="text-muted-foreground mr-1 inline size-3.5"
                      icon="lucide:cable"
                    />
                    {{ getActionDisplayName(actionItem) }}
                  </span>
                  <SharedPermissionBadge
                    :permission-expr="actionItem.permissionExpr"
                  />
                  <AttrGroupPermissions
                :read-only="readOnly"
                    v-if="
                      !isSingleSelection &&
                      attrGroups(actionItem.permissionExpr).length > 0
                    "
                    :groups="attrGroups(actionItem.permissionExpr)"
                    :enabled="isActionSelected(actionItem.permissionExpr)"
                    :selected="value"
                    @toggle="
                      (groupExpression, checked) =>
                        toggleAttrGroup(
                          actionItem.permissionExpr,
                          groupExpression,
                          checked,
                        )
                    "
                  />
                  <ApiScopedDataPermissions
                :read-only="readOnly"
                    v-if="
                      !isSingleSelection &&
                      hasScopedControls(actionItem.permissionExpr)
                    "
                    :attributes="scopedAttributes(actionItem.permissionExpr)"
                    :groups="operationStaticGroups(actionItem.permissionExpr)"
                    :enabled="isActionSelected(actionItem.permissionExpr)"
                    :operation="actionItem.permissionExpr"
                    :selected="value"
                    @toggle-group="
                      (name, checked) =>
                        toggleScopedGroup(
                          actionItem.permissionExpr,
                          name,
                          checked,
                        )
                    "
                    @toggle-values="
                      (sourceField, values, checked) =>
                        toggleScopedValues(
                          actionItem.permissionExpr,
                          sourceField,
                          values,
                          checked,
                        )
                    "
                  />
                </component>
              </div>
            </div>
          </div>
        </div>
      </template>

      <div
        v-if="
          hasPermissionTree
            ? activeModule
              ? isMenuModuleActive
                ? visibleMenuPermissionNodes.length === 0
                : filteredTypeList.length === 0
              : visiblePermissionNodes.length === 0
            : isMenuModuleActive
              ? visibleMenuPermissionNodes.length === 0
              : filteredTypeList.length === 0
        "
        class="text-muted-foreground rounded-2xl px-4 py-8 text-center text-sm"
      >
        没有匹配的权限
      </div>
    </div>
  </div>
</template>

<style scoped>
.permission-tree-editor :deep(.permission-tree-choice.ant-checkbox-wrapper),
.permission-tree-editor :deep(.permission-tree-choice.ant-radio-wrapper) {
  align-items: center;
  line-height: 1.25rem;
}

.permission-tree-editor :deep(.permission-tree-choice .ant-checkbox),
.permission-tree-editor :deep(.permission-tree-choice .ant-radio) {
  align-self: center;
  top: 0;
}

.permission-tree-editor :deep(.permission-tree-choice .ant-checkbox + span),
.permission-tree-editor :deep(.permission-tree-choice .ant-radio + span) {
  align-items: center;
  display: inline-flex;
  min-height: 1.25rem;
}
</style>
