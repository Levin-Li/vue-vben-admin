<script lang="ts" setup>
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type { SelectOption } from '@levin/admin-framework';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';
import { useUserStore } from '@vben/runtime/stores';

import {
  matchesPinyinFuzzySearch,
  UserOrgSelector,
} from '@levin/admin-framework';
import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';
import { createPageRoleOptionsLoader } from '@levin/admin-framework/framework-commons/shared/config-helpers';
import { filterCrudLocalSelectOption } from '@levin/admin-framework/framework-commons/shared/crud-local-search';
import {
  buildApiMethodPermissions,
  buildCrudOperationPermissions,
} from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import DataPermissionDialog from '@levin/admin-framework/framework-commons/shared/data-permission-dialog.vue';
import { isPlatformUser as resolvePlatformUser, isSuperAdminUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import {
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Popover,
  Select,
  Spin,
  Switch,
  Tooltip,
  Tree,
} from 'ant-design-vue';

import { orgService } from '../../api/org-service';
import { userService } from '../../api/user-service';
import { useAssignmentAccess } from '../../assignment-access';
import { createDataPermissionCallbacks } from '../../data-permission-adapter';
import {
  orgCategoryOptionsLoader,
  orgTypeOptionsLoader,
  tenantOptionsLoader,
} from '../api-module';
import CrudPage from '../crud-page.vue';
import { usePageRolePermissionRecords } from '../load-role-permission-records';
import { getUserDataPermissionBadgeItems } from '../permission-action-counts';
import { userPageCrudConfig } from '../user/config';
import { canShowPasswordResetAction } from '../user/password-reset-visibility';
import {
  BriefAccountConflictError,
  mapBriefLoginAccount,
  preferredLoginAccount,
} from './brief-account';
import { assignBriefRolesAfterSave } from './brief-roles';
import {
  assertUserTenantOrg,
  changeUserTenant,
  disableOrgParentChoices,
  tenantOrgChoices,
} from './user-tenant-org';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

interface OrgTreeNode {
  children?: OrgTreeNode[];
  disabled?: boolean;
  key: string;
  label: string;
  tenantId?: string;
  title: string;
  type?: string;
  value: string;
  virtual?: boolean;
}

interface StringSelectOption {
  children?: StringSelectOption[];
  disabled?: boolean;
  label: string;
  value: string;
}

const ORG_TYPE_ICON_MAP: Record<string, string> = {
  Agent: 'lucide:handshake',
  Branch: 'lucide:git-branch',
  Channel: 'lucide:route',
  Company: 'lucide:building-2',
  Customer: 'lucide:user-round-check',
  Department: 'lucide:network',
  DirectStore: 'lucide:store',
  Distributor: 'lucide:warehouse',
  ExternalOrg: 'lucide:building',
  FranchiseStore: 'lucide:handshake',
  Group: 'lucide:users-round',
  Individual: 'lucide:user-round',
  MainStore: 'lucide:landmark',
  Merchant: 'lucide:store',
  OnlineFlagshipStore: 'lucide:badge-check',
  OnlineStore: 'lucide:monitor-smartphone',
  Store: 'lucide:store',
  Team: 'lucide:users',
  TempOrg: 'lucide:clock-3',
  Vendor: 'lucide:truck',
};

const ORG_TYPE_LABEL_MAP: Record<string, string> = {
  Agent: '代理商',
  Branch: '分公司',
  Channel: '渠道商',
  Company: '公司',
  Customer: '客户',
  Department: '部门',
  DirectStore: '直营店',
  Distributor: '经销商',
  ExternalOrg: '外部机构',
  FranchiseStore: '加盟店',
  Group: '小组',
  Individual: '个体户',
  MainStore: '总店',
  Merchant: '商户',
  OnlineFlagshipStore: '线上旗舰店',
  OnlineStore: '线上门店',
  Store: '门店',
  Team: '团队',
  TempOrg: '临时组织',
  Vendor: '供应商',
};

const assignments = useAssignmentAccess(userService, ['roles', 'scope']);
const dialogOpen = ref(false);
const pageKey = ref(0);
const selectedRecord = ref<null | Record<string, any>>(null);
function dataPermissionCallbacks() {
  if (!selectedRecord.value) throw new Error('未选择用户');
  return createDataPermissionCallbacks(
    selectedRecord.value,
    'user',
    () => permissionRoleRecords.value,
  );
}
const loadDataPermissionTarget = () => dataPermissionCallbacks().loadTarget();
const saveDataPermissionTarget = async (changes: Record<string, any>) => {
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
const roleOptions = ref<StringSelectOption[]>([]);
let loadPageRoleOptions = createPageRoleOptionsLoader();
let roleOptionsRequest = 0;
const roleFormState = reactive({
  id: '',
  roleList: [] as string[],
});

const orgTreeLoading = ref(false);
const orgSubmitting = ref(false);
const orgKeyword = ref('');
const selectedOrgId = ref('');
const hoveredOrgId = ref('');
const confirmingOrgId = ref('');
const orgEditLoading = ref(false);
const expandedOrgKeys = ref<string[]>([]);
const orgTreeData = ref<OrgTreeNode[]>([]);
const orgTypeOptions = ref<Array<{ label: string; value: string }>>([]);
const orgCategoryOptions = ref<Array<{ label: string; value: string }>>([]);
const tenantOptions = ref<StringSelectOption[]>([]);
const userTenantOptions = ref<StringSelectOption[]>([]);
const userStore = useUserStore();
const passwordModalOpen = ref(false);
const passwordSubmitting = ref(false);
const passwordTarget = ref<null | {
  id: string;
  name: string;
  orgId: string;
  tenantId: string;
}>(null);
const passwordFormState = reactive({ newPassword: '', confirmPassword: '' });
let passwordGeneration = 0;

function clearPasswordForm() {
  passwordGeneration += 1;
  passwordModalOpen.value = false;
  passwordSubmitting.value = false;
  passwordTarget.value = null;
  passwordFormState.newPassword = '';
  passwordFormState.confirmPassword = '';
}

function openPasswordModal(record: Record<string, any>) {
  clearPasswordForm();
  const orgId = String(record.orgId || selectedOrgId.value || '');
  const tenantId = String(record.tenantId || getOrgTenantId(orgId) || '');
  if (!record.id || !orgId || !tenantId) {
    message.warning('无法确认用户所属租户和组织，请刷新后重试');
    return;
  }
  passwordTarget.value = {
    id: String(record.id),
    name: String(record.name || record.loginName || record.id),
    orgId,
    tenantId,
  };
  passwordModalOpen.value = true;
}

function cancelPasswordModal() {
  if (passwordSubmitting.value) return;
  if (passwordFormState.newPassword || passwordFormState.confirmPassword) {
    Modal.confirm({ width: '26rem', title: '放弃未保存的密码？', onOk: clearPasswordForm });
    return;
  }
  clearPasswordForm();
}

async function submitPasswordForm() {
  const target = passwordTarget.value;
  if (!target || passwordSubmitting.value) return;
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
  passwordSubmitting.value = true;
  const generation = passwordGeneration;
  try {
    await userService.resetPassword({
      id: target.id,
      tenantId: target.tenantId,
      orgId: target.orgId,
      newPassword: passwordFormState.newPassword,
    });
    if (generation !== passwordGeneration) return;
    clearPasswordForm();
    message.success('密码已重置，目标用户须重新登录');
  } finally {
    if (generation === passwordGeneration) passwordSubmitting.value = false;
  }
}

watch(
  () =>
    JSON.stringify([
      selectedOrgId.value,
      getOrgTenantId(selectedOrgId.value),
      userStore.userInfo,
    ]),
  clearPasswordForm,
  { flush: 'sync' },
);
onBeforeUnmount(clearPasswordForm);
const {
  records: permissionRoleRecords,
  refresh: refreshRolePermissionRecords,
} = usePageRolePermissionRecords(() => userStore.userInfo);
const canAssignRoles = computed(() => assignments.canOpen('roles'));

const orgModalOpen = ref(false);
const orgBriefMode = ref(true);
const orgModalMode = ref<'create' | 'edit'>('create');
const orgFormState = reactive<Record<string, any>>({
  code: '',
  category: '',
  editable: true,
  enable: true,
  id: '',
  name: '',
  orderCode: 100,
  parentId: '',
  remark: '',
  shortName: '',
  type: 'Department',
});

const selectedOrgName = computed(
  () => findOrgNode(orgTreeData.value, selectedOrgId.value)?.title || '',
);
const isSuperAdmin = computed(() => isSuperAdminUser(userStore.userInfo));
const isPlatformUser = computed(() => resolvePlatformUser(userStore.userInfo));
const shouldShowOrgEditableControl = computed(
  () => orgModalMode.value === 'create' || isSuperAdmin.value,
);

const filteredOrgTreeData = computed(() => {
  const keyword = orgKeyword.value.trim().toLowerCase();

  if (!keyword) {
    return orgTreeData.value;
  }

  return filterOrgTreeNodes(orgTreeData.value, keyword);
});

const orgParentTreeData = computed(() =>
  disableOrgParentChoices(orgTreeData.value, orgFormState.id),
);

const orgTypeSelectOptions = computed(() =>
  orgTypeOptions.value.filter((option) => option.value !== 'Store'),
);

const orgTypeLegendItems = computed(() => {
  const source =
    orgTypeOptions.value.length > 0
      ? orgTypeOptions.value
      : Object.entries(ORG_TYPE_LABEL_MAP).map(([value, label]) => ({
          label,
          value,
        }));
  const usedValues = new Set<string>();

  return source
    .map((option) => ({
      icon: getOrgTypeIcon(option.value),
      label: option.label || getOrgTypeLabel(option.value),
      value: option.value,
    }))
    .filter((item) => {
      if (usedValues.has(item.value)) {
        return false;
      }

      usedValues.add(item.value);
      return true;
    });
});

const userConfig = computed(() => {
  const roleRecords = permissionRoleRecords.value;
  return {
    ...userPageCrudConfig,
    briefFields: {
      create: ['name', 'loginName', 'tenantId', 'orgId', 'type', 'category'],
      edit: ['name', 'loginName', 'type', 'category'],
    },
    briefRequiredFields: {
      create: ['name', 'loginName'],
      edit: ['name', 'loginName'],
    },
    briefOnEnter: (
      state: Record<string, any>,
      record: null | Record<string, any>,
    ) => {
      state.loginName = preferredLoginAccount(state);
      if (record && !Object.hasOwn(record, 'roleList')) {
        // 不把服务端省略的角色清单解释成用户没有角色。
        delete state.__briefRoleList;
        return;
      }
      if (!Array.isArray(state.__briefRoleList)) {
        state.__briefRoleList = Array.isArray(record?.roleList)
          ? record.roleList.map(String)
          : [];
      }
      if (canAssignRoles.value)
        void loadRoleOptions().catch(() => {
          roleOptions.value = [];
          message.error('角色选项加载失败，请稍后重试');
        });
    },
    briefOnExit: (
      state: Record<string, any>,
      record: null | Record<string, any>,
    ) => {
      if (!String(state.loginName || '').trim()) return;
      try {
        Object.assign(
          state,
          mapBriefLoginAccount(state.loginName, record, state).values,
        );
      } catch (error) {
        if (!(error instanceof BriefAccountConflictError)) throw error;
        state.loginName = record?.loginName || null;
        message.warning(error.message);
      }
      if (
        Array.isArray(state.__briefRoleList) &&
        state.__briefRoleList.length > 0
      )
        message.info('已选角色将在保存用户资料后分配');
    },
    finalizeBriefSubmit: (
      payload: Record<string, any>,
      state: Record<string, any>,
      record: null | Record<string, any>,
      canSubmitField: (key: string) => boolean,
    ) => {
      const mapped = mapBriefLoginAccount(state.loginName, record, payload);
      if (!record) {
        assertUserTenantOrg(
          orgTreeData.value,
          String(state.tenantId || ''),
          String(state.orgId || ''),
        );
        if (
          (isPlatformUser.value && !canSubmitField('tenantId')) ||
          !canSubmitField('orgId')
        )
          throw new Error('当前没有设置用户归属租户或组织的字段权限');
      }
      if (
        !canSubmitField(mapped.field) ||
        (mapped.previousField &&
          mapped.previousField !== mapped.field &&
          !canSubmitField(mapped.previousField))
      ) {
        throw new Error('当前登录账号字段不可提交，请检查字段权限或展示设置');
      }
      const result = { ...mapped.values };
      delete result.roleList;
      return result;
    },
    afterSave: async ({
      created,
      id,
      formState,
      editingRecord,
    }: {
      created: boolean;
      editingRecord: null | Record<string, any>;
      formState: Record<string, any>;
      id: string;
    }) => {
      if (!Array.isArray(formState.__briefRoleList)) return undefined;
      if (!created && (!editingRecord || !Object.hasOwn(editingRecord, 'roleList')))
        return '用户资料已保存，原角色列表不可见，未修改角色';
      return assignBriefRolesAfterSave({
        canAssign: canAssignRoles.value,
        created,
        id,
        previousRoles: Array.isArray(editingRecord?.roleList)
          ? editingRecord.roleList
          : [],
        roles: formState.__briefRoleList,
        send: async (userId, roles) => {
          await assignments.require('roles');
          return userService.assignRoles({ id: userId, roleList: roles });
        },
      });
    },
    loadEditRecord: async (record: Record<string, any>) => {
      return (await userService.retrieve({
        id: record.id,
        tenantId: record.tenantId || getOrgTenantId(selectedOrgId.value),
      })) as Record<string, any>;
    },
    defaultFormValues: {
      ...userPageCrudConfig.defaultFormValues,
      orgId: selectedOrgId.value || undefined,
      tenantId: getOrgTenantId(selectedOrgId.value),
    },
    defaultQuery: {
      ...userPageCrudConfig.defaultQuery,
      orgId: selectedOrgId.value,
      ...(isPlatformUser.value
        ? { tenantId: getOrgTenantId(selectedOrgId.value) }
        : {}),
    },
    fields: userPageCrudConfig.fields.map((field) => {
      if (field.key === 'orgId') return { ...field, search: false };
      if (field.key === 'tenantId')
        return { ...field, formEdit: false, search: false };
      if (field.key === 'loginName')
        return {
          ...field,
          briefLabel: '登录账号',
          briefRequired: true,
        };
      if (field.key === 'category') return { ...field, briefLabel: '用户类别' };
      return field;
    }),
    rowActions: [
      ...(userPageCrudConfig.rowActions || []),
      {
        handler: async (record: Record<string, any>) =>
          openPasswordModal(record),
        label: '重置密码',
        permission: buildApiMethodPermissions(userService, 'resetPassword'),
        reloadAfterAction: false,
        successMessage: false as const,
        visible: (record: Record<string, any>) =>
          canShowPasswordResetAction(userStore.userInfo, record.id),
      },
      {
        handler: async (record: Record<string, any>) => {
          await openRoleModal(record);
        },
        label: '分配角色',
        visible: () => assignments.canOpen('roles'),
        permission: buildApiMethodPermissions(userService, 'assignRoles'),
        reloadAfterAction: false,
        successMessage: false as const,
      },
      {
        badgeItems: (record: Record<string, any>) =>
          getUserDataPermissionBadgeItems(record, roleRecords),
        handler: async (record: Record<string, any>) => {
          await assignments.require('scope');
          selectedRecord.value = record;
          dialogOpen.value = true;
        },
        label: '数据权限分配',
        visible: () => assignments.canOpen('scope'),
        permission:
          userPageCrudConfig.editPermission ||
          buildCrudOperationPermissions(userPageCrudConfig, 'update'),
        reloadAfterAction: false,
        successMessage: false as const,
      },
    ],
  };
});

const crudPageKey = computed(
  () => `${pageKey.value}-${selectedOrgId.value || 'none'}`,
);

function toOrgTreeNodes(options: SelectOption[]): OrgTreeNode[] {
  return options
    .filter((option) => option?.value !== undefined && option?.value !== null)
    .map((option) => {
      const id = String(option.value);
      const label = String(option.label || option.value);

      return {
        children: option.children ? toOrgTreeNodes(option.children) : undefined,
        key: id,
        label,
        tenantId: option.tenantId ? String(option.tenantId) : undefined,
        title: label,
        type: option.type ? String(option.type) : undefined,
        value: id,
      };
    });
}

function groupOrgTreeByTenant(
  nodes: OrgTreeNode[],
  tenantNames: Map<string, string>,
) {
  const groups = new Map<string, OrgTreeNode[]>();
  for (const node of nodes) {
    const tenantId = node.tenantId || '__platform__';
    groups.set(tenantId, [...(groups.get(tenantId) || []), node]);
  }
  return [...groups.entries()].map(([tenantId, children]) => ({
    children,
    disabled: true,
    key: `__tenant__:${tenantId}`,
    label:
      tenantId === '__platform__'
        ? '平台组织'
        : tenantNames.get(tenantId) || `租户 ${tenantId}`,
    title:
      tenantId === '__platform__'
        ? '平台组织'
        : tenantNames.get(tenantId) || `租户 ${tenantId}`,
    value: `__tenant__:${tenantId}`,
    virtual: true,
  }));
}

function getOrgTypeIcon(type?: string) {
  return type
    ? ORG_TYPE_ICON_MAP[type] || 'lucide:building'
    : 'lucide:building';
}

function getOrgTypeLabel(type?: string) {
  if (!type) {
    return '组织';
  }

  const option = orgTypeOptions.value.find((item) => item.value === type);

  return option?.label || ORG_TYPE_LABEL_MAP[type] || type;
}

function toStringSelectOptions(options: SelectOption[]): StringSelectOption[] {
  return options.map((option) => ({
    children: option.children
      ? toStringSelectOptions(option.children)
      : undefined,
    disabled: option.disabled,
    label: option.label,
    value: String(option.value),
  }));
}

function collectOrgKeys(nodes: OrgTreeNode[]): string[] {
  return nodes.flatMap((node) => [
    node.key,
    ...(node.children ? collectOrgKeys(node.children) : []),
  ]);
}

function findFirstOrgId(nodes: OrgTreeNode[]): string {
  const first = nodes[0];

  if (!first) {
    return '';
  }

  return first.key;
}

function findOrgNode(
  nodes: OrgTreeNode[],
  id: string,
): OrgTreeNode | undefined {
  for (const node of nodes) {
    if (node.key === id) {
      return node;
    }

    const child = node.children ? findOrgNode(node.children, id) : undefined;

    if (child) {
      return child;
    }
  }

  return undefined;
}

// 树节点是组织维护请求的唯一租户上下文来源，不能由超级管理员身份绕过校验。
function getOrgTenantId(id: string) {
  return findOrgNode(orgTreeData.value, id)?.tenantId;
}

async function searchUserTenants(keyword: string) {
  const options = await tenantOptionsLoader(keyword);
  userTenantOptions.value = toStringSelectOptions(options);
}

function selectUserOrg(formState: Record<string, any>, value: unknown) {
  const orgId = value ? String(value) : '';
  if (!orgId) {
    formState.orgId = undefined;
    return;
  }
  const tenantId = getOrgTenantId(orgId);
  if (!tenantId || tenantId !== formState.tenantId) {
    message.warning('请选择所选租户下的组织');
    return;
  }
  formState.orgId = orgId;
}

function filterOrgTreeNodes(nodes: OrgTreeNode[], keyword: string) {
  const result: OrgTreeNode[] = [];
  for (const node of nodes) {
    const children = node.children
      ? filterOrgTreeNodes(node.children, keyword)
      : [];
    const matched = matchesPinyinFuzzySearch(keyword, node.title);

    if (matched || children.length > 0) {
      result.push({
        ...node,
        children,
      });
    }
  }
  return result;
}

function resetOrgForm(values: Record<string, any> = {}) {
  Object.assign(orgFormState, {
    category: '',
    code: '',
    editable: true,
    enable: true,
    id: '',
    name: '',
    optimisticLock: undefined,
    orderCode: 100,
    parentId: '',
    remark: '',
    shortName: '',
    state: 'Normal',
    tenantId: undefined,
    type: 'Department',
    ...values,
  });
}

async function loadRoleOptions(keyword = '') {
  const request = ++roleOptionsRequest;
  roleOptionsLoading.value = true;

  try {
    const options = await loadPageRoleOptions(keyword);
    if (request === roleOptionsRequest) {
      roleOptions.value = toStringSelectOptions(options);
    }
  } finally {
    if (request === roleOptionsRequest) roleOptionsLoading.value = false;
  }
}

async function openRoleModal(record: Record<string, any>) {
  const generation = selectedOrgId.value;
  await assignments.require('roles');
  if (generation !== selectedOrgId.value) return;
  if (!Object.hasOwn(record, 'roleList')) throw new Error('原角色列表不可见，无法分配角色');
  loadPageRoleOptions = createPageRoleOptionsLoader();
  roleSearchKeyword.value = '';
  roleOptions.value = [];
  roleFormState.id = String(record.id || '');
  roleFormState.roleList = Array.isArray(record.roleList)
    ? record.roleList.map(String)
    : [];
  roleModalOpen.value = true;
  await loadRoleOptions();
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

  try {
    await userService.assignRoles({
      id: roleFormState.id,
      roleList: roleFormState.roleList,
    });
    message.success('角色已分配');
    roleModalOpen.value = false;
    pageKey.value += 1;
  } finally {
    roleSubmitting.value = false;
  }
}

async function loadOrgTree() {
  orgTreeLoading.value = true;

  try {
    const [options, tenantOptionList] = await Promise.all([
      rbacService.fetchAuthorizedOrgOptions({ assembleTree: true }),
      isPlatformUser.value ? tenantOptionsLoader('') : Promise.resolve([]),
    ]);
    const realTreeData = toOrgTreeNodes(options);
    const tenantNames = new Map(
      tenantOptionList.map((option) => [String(option.value), option.label]),
    );
    tenantOptions.value = toStringSelectOptions(tenantOptionList);
    userTenantOptions.value = toStringSelectOptions(tenantOptionList);
    const nextTreeData = isPlatformUser.value
      ? groupOrgTreeByTenant(realTreeData, tenantNames)
      : realTreeData;
    const nextKeys = collectOrgKeys(realTreeData);

    orgTreeData.value = nextTreeData;

    if (!selectedOrgId.value || !nextKeys.includes(selectedOrgId.value)) {
      selectedOrgId.value = findFirstOrgId(realTreeData);
    }

    if (!orgKeyword.value) {
      expandedOrgKeys.value = nextTreeData.map((node) => node.key);
    }
  } catch {
    orgTreeData.value = [];
    selectedOrgId.value = '';
    expandedOrgKeys.value = [];
  } finally {
    orgTreeLoading.value = false;
  }
}

async function loadOrgOptions() {
  const [types, categories] = await Promise.allSettled([
    orgTypeOptionsLoader(),
    orgCategoryOptionsLoader(),
  ]);
  orgTypeOptions.value =
    types.status === 'fulfilled'
      ? types.value.map((option) => ({
          ...option,
          value: String(option.value),
        }))
      : [];
  orgCategoryOptions.value =
    categories.status === 'fulfilled'
      ? categories.value.map((option) => ({
          ...option,
          value: String(option.value),
        }))
      : [];
  if (categories.status === 'rejected')
    message.error('组织类别选项加载失败，请刷新组织后重试');
}

function handleOrgSelect(keys: Array<number | string>) {
  const [key] = keys;

  if (key !== undefined && key !== null) {
    const node = findOrgNode(orgTreeData.value, String(key));
    if (!node?.virtual) selectedOrgId.value = String(key);
  }
}

function handleOrgNodeFocusOut(event: FocusEvent) {
  const currentTarget = event.currentTarget as HTMLElement;
  const nextTarget = event.relatedTarget;

  if (!(nextTarget instanceof Node) || !currentTarget.contains(nextTarget)) {
    hoveredOrgId.value = '';
  }
}

function openCreateOrgModal(parentId = '') {
  orgModalMode.value = 'create';
  orgBriefMode.value = true;

  // 新增下级组织继承父节点租户；根级新增继续使用既有全局或域名上下文。
  resetOrgForm({
    parentId,
    tenantId: parentId ? getOrgTenantId(parentId) : undefined,
  });
  orgModalOpen.value = true;
}

async function openEditOrgModal(id = selectedOrgId.value) {
  if (!id) {
    message.warning('请先选择组织节点');
    return;
  }

  selectedOrgId.value = id;
  orgModalMode.value = 'edit';
  orgBriefMode.value = true;
  orgEditLoading.value = true;

  // 详情请求显式携带树节点租户，供后端校验组织归属。
  const tenantId = getOrgTenantId(id);

  try {
    const org = (await orgService.retrieve({
      id,
      tenantId,
    })) as Record<string, any>;

    resetOrgForm({
      ...org,
      enable: org?.enable ?? true,
      editable: org?.editable ?? true,
      parentId: org?.parentId || '',
      tenantId: org?.tenantId || tenantId,
      type: org?.type || 'Department',
    });
    orgModalOpen.value = true;
  } catch {
    message.error('组织详情加载失败，请重试');
  } finally {
    orgEditLoading.value = false;
  }
}

async function deleteOrg(id = selectedOrgId.value) {
  if (!id) {
    message.warning('请先选择组织节点');
    return;
  }

  // 删除请求与详情、更新共用节点租户上下文，避免被判定为公共组织。
  await orgService.delete({
    id,
    tenantId: getOrgTenantId(id),
  });

  message.success('组织已删除');
  if (selectedOrgId.value === id) {
    selectedOrgId.value = '';
  }
  await loadOrgTree();
  pageKey.value += 1;
}

async function submitOrgForm() {
  if (!String(orgFormState.name || '').trim()) {
    message.warning('请输入组织名称');
    return;
  }
  if (
    orgModalMode.value === 'create' &&
    isPlatformUser.value &&
    !orgFormState.parentId &&
    !orgFormState.tenantId
  ) {
    message.warning('请选择归属租户');
    return;
  }

  orgSubmitting.value = true;

  try {
    const payload: Record<string, any> = {
      // 空类别使用空字符串，兼容数据库非 NULL 约束并支持清空已有类别。
      category: orgFormState.category || '',
      code: orgFormState.code || undefined,
      enable: orgFormState.enable,
      id: orgFormState.id || undefined,
      name: orgFormState.name,
      optimisticLock: orgFormState.optimisticLock,
      orderCode: orgFormState.orderCode,
      parentId: orgFormState.parentId || undefined,
      remark: orgFormState.remark || undefined,
      shortName: orgFormState.shortName || undefined,
      state: orgFormState.state || 'Normal',
      tenantId: orgFormState.tenantId || undefined,
      type: orgFormState.type || 'Department',
    };

    if (shouldShowOrgEditableControl.value) {
      payload.editable = orgFormState.editable;
    }

    if (orgModalMode.value === 'edit') {
      payload.autoForceUpdateField = true;
      await orgService.update(payload);
      message.success('组织已更新');
    } else {
      const createdId = await orgService.create(payload);

      if (createdId) {
        selectedOrgId.value = String(createdId);
      }

      message.success('组织已创建');
    }

    orgModalOpen.value = false;
    await loadOrgTree();
    pageKey.value += 1;
  } finally {
    orgSubmitting.value = false;
  }
}

function handleSaved() {
  void refreshRolePermissionRecords(true);
  pageKey.value += 1;
}

watch(dialogOpen, (open) => {
  if (!open) {
    selectedRecord.value = null;
  }
});

watch(orgKeyword, (keyword) => {
  if (keyword.trim()) {
    expandedOrgKeys.value = collectOrgKeys(filteredOrgTreeData.value);
  }
});

onMounted(async () => {
  await Promise.all([loadOrgTree(), loadOrgOptions()]);
});
</script>

<template>
  <div class="user-org-page flex min-h-0 gap-[0.5rem]">
    <aside
      class="user-org-sidebar border-border bg-card flex w-[20rem] shrink-0 flex-col rounded-lg border p-4"
    >
      <div class="mb-3 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-base font-semibold">组织机构</div>
          <div class="text-muted-foreground truncate text-xs">
            {{ selectedOrgName || '请选择组织节点' }}
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <Popover placement="bottomRight" trigger="click">
            <template #title>类型图标</template>
            <template #content>
              <div class="user-org-type-legend">
                <div
                  v-for="item in orgTypeLegendItems"
                  :key="item.value"
                  class="user-org-type-legend-item"
                >
                  <IconifyIcon
                    aria-hidden="true"
                    class="size-4 shrink-0"
                    :icon="item.icon"
                  />
                  <span class="min-w-0 truncate">{{ item.label }}</span>
                </div>
              </div>
            </template>
            <Button
              aria-label="查看组织类型图标"
              class="inline-flex items-center justify-center"
              shape="circle"
              size="small"
              title="类型图标"
            >
              <IconifyIcon
                class="block size-4 leading-none"
                icon="lucide:badge-help"
              />
            </Button>
          </Popover>
          <Tooltip title="刷新">
            <Button
              :loading="orgTreeLoading"
              aria-label="刷新组织"
              class="inline-flex items-center justify-center"
              shape="circle"
              size="small"
              @click="loadOrgTree"
            >
              <template #icon>
                <IconifyIcon
                  class="block size-4 leading-none"
                  icon="lucide:refresh-cw"
                />
              </template>
            </Button>
          </Tooltip>
          <Button size="small" type="primary" @click="openCreateOrgModal('')">
            新增
          </Button>
        </div>
      </div>

      <Input.Search
        v-model:value="orgKeyword"
        allow-clear
        class="mb-3"
        placeholder="搜索组织"
      />

      <Spin :spinning="orgTreeLoading" class="min-h-0 flex-1">
        <div class="user-org-tree-scroll">
          <Tree
            v-if="filteredOrgTreeData.length > 0"
            v-model:expanded-keys="expandedOrgKeys"
            :selected-keys="selectedOrgId ? [selectedOrgId] : []"
            :tree-data="filteredOrgTreeData"
            block-node
            class="user-org-tree"
            @select="handleOrgSelect"
          >
            <template #title="node">
              <div
                :class="{
                  'user-org-tree-node--actions-visible':
                    hoveredOrgId === String(node.key) ||
                    confirmingOrgId === String(node.key),
                }"
                class="user-org-tree-node"
                tabindex="0"
                @focusin="hoveredOrgId = String(node.key)"
                @focusout="handleOrgNodeFocusOut"
                @mouseenter="hoveredOrgId = String(node.key)"
                @mouseleave="hoveredOrgId = ''"
              >
                <span
                  class="user-org-tree-node-title flex min-w-0 flex-1 items-center gap-2 truncate"
                >
                  <Tooltip :title="getOrgTypeLabel(node.type)">
                    <IconifyIcon
                      aria-hidden="true"
                      class="user-org-tree-node-icon size-4"
                      :icon="getOrgTypeIcon(node.type)"
                    />
                  </Tooltip>
                  <span class="min-w-0 truncate">{{ node.title }}</span>
                </span>
                <span v-if="!node.virtual" class="user-org-tree-actions">
                  <Tooltip title="新增下级组织">
                    <Button
                      aria-label="新增下级组织"
                      size="small"
                      type="text"
                      @click.stop="openCreateOrgModal(String(node.key))"
                    >
                      <IconifyIcon aria-hidden="true" icon="lucide:plus" />
                    </Button>
                  </Tooltip>
                  <Tooltip title="编辑组织">
                    <Button
                      aria-label="编辑组织"
                      :loading="
                        orgEditLoading && selectedOrgId === String(node.key)
                      "
                      size="small"
                      type="text"
                      @click.stop="openEditOrgModal(String(node.key))"
                    >
                      <IconifyIcon aria-hidden="true" icon="lucide:pencil" />
                    </Button>
                  </Tooltip>
                  <Popconfirm
                    title="确认删除当前组织节点吗？"
                    @confirm="deleteOrg(String(node.key))"
                    @open-change="
                      confirmingOrgId = $event ? String(node.key) : ''
                    "
                  >
                    <Tooltip title="删除组织">
                      <Button
                        aria-label="删除组织"
                        danger
                        size="small"
                        type="text"
                        @click.stop
                      >
                        <IconifyIcon aria-hidden="true" icon="lucide:trash-2" />
                      </Button>
                    </Tooltip>
                  </Popconfirm>
                </span>
              </div>
            </template>
          </Tree>
          <Empty v-else description="暂无组织" />
        </div>
      </Spin>
    </aside>

    <main class="user-org-main min-h-0 min-w-0 flex-1">
      <CrudPage v-if="selectedOrgId" :key="crudPageKey" :config="userConfig">
        <template #form-field-tenantId="{ formState }">
          <Select
            v-bind="selectViewport.select"
            :value="formState.tenantId"
            :options="userTenantOptions"
            class="w-full"
            data-testid="org-user-tenant-select"
            :filter-option="false"
            placeholder="请选择归属租户"
            show-search
            @search="searchUserTenants"
            @update:value="changeUserTenant(formState, String($event || ''))"
          />
        </template>
        <template #form-field-orgId="{ formState }">
          <UserOrgSelector
            :key="String(formState.tenantId || '')"
            :model-value="formState.orgId"
            :org-load-api="
              async () =>
                tenantOrgChoices(orgTreeData, String(formState.tenantId || ''))
            "
            :selectable-types="['org']"
            :max-select-count="1"
            :disabled="!formState.tenantId"
            class="w-full"
            data-testid="org-user-org-select"
            load-on-initial-value
            placeholder="请重新选择所选租户下的组织"
            value-mode="id"
            @update:model-value="selectUserOrg(formState, $event)"
          />
        </template>
        <template #brief-extra="{ formState }">
          <Form.Item
            v-if="canAssignRoles && Array.isArray(formState.__briefRoleList)"
            class="mb-0 w-full"
            data-form-field="roleList"
            label="角色"
          >
            <Select
              v-bind="selectViewport.select"
              v-model:value="formState.__briefRoleList"
              allow-clear
              class="w-full"
              :filter-option="false"
              mode="multiple"
              :not-found-content="roleOptionsLoading ? '加载中...' : undefined"
              :options="roleOptions"
              placeholder="请选择角色"
              :search-value="roleSearchKeyword"
              show-search
              @search="loadRoleOptions"
            />
          </Form.Item>
        </template>
      </CrudPage>
      <div
        v-else
        class="border-border bg-card flex h-full items-center justify-center rounded-lg border"
      >
        <Empty description="请选择左侧组织后查看用户" />
      </div>
    </main>

    <DataPermissionDialog
      v-if="selectedRecord"
      :key="selectedRecord.id"
      v-model:open="dialogOpen"
      :load-target="loadDataPermissionTarget"
      :reload-key="permissionRoleRecords"
      :save-target="saveDataPermissionTarget"
      @saved="handleSaved"
    />

    <Modal
      v-model:open="roleModalOpen"
      :confirm-loading="roleSubmitting"
      :mask-closable="false"
      title="分配角色"
      :width="designModalWidth('45rem')"
      @ok="submitRoleForm"
    >
      <Form
        id="org-user-role-assignment"
        name="orgUserRoleAssignment"
        data-form-id="org-user-role-assignment"
        data-form-name="分配角色"
        layout="vertical"
      >
        <Form.Item label="角色">
          <div class="flex items-start gap-2">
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
        </Form.Item>
      </Form>
    </Modal>

    <!-- 组织简要与完整表单共用紧凑宽度，窄屏仍保留边距。 -->
    <Modal
      v-model:open="orgModalOpen"
      :confirm-loading="orgSubmitting"
      :mask-closable="false"
      :title="orgModalMode === 'edit' ? '编辑组织' : '新增组织'"
      width="min(92vw, 47.5rem)"
      @ok="submitOrgForm"
    >
      <Form
        id="org-user-org-edit"
        name="orgUserOrgEdit"
        data-form-id="org-user-org-edit"
        data-form-name="新增或编辑组织"
        layout="vertical"
      >
        <div class="mb-3 flex justify-end">
          <Button type="link" @click="orgBriefMode = !orgBriefMode">
            {{ orgBriefMode ? '更多' : '返回简要表单' }}
          </Button>
        </div>
        <div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <Form.Item label="上级组织">
            <UserOrgSelector
              v-model="orgFormState.parentId"
              :key="String(orgFormState.id || 'new')"
              :org-load-api="async () => orgParentTreeData"
              :selectable-types="['org']"
              :max-select-count="1"
              allow-clear
              class="w-full"
              load-on-initial-value
              placeholder="请选择上级组织"
              value-mode="id"
            />
          </Form.Item>
          <Form.Item
            v-if="
              orgModalMode === 'create' &&
              isPlatformUser &&
              !orgFormState.parentId
            "
            label="归属租户"
            required
          >
            <Select
              v-bind="selectViewport.select"
              v-model:value="orgFormState.tenantId"
              :options="tenantOptions"
              placeholder="请选择归属租户"
              :filter-option="filterCrudLocalSelectOption"
              show-search
            />
          </Form.Item>
          <Form.Item label="组织类型">
            <Select
              v-bind="selectViewport.select"
              v-model:value="orgFormState.type"
              :options="orgTypeSelectOptions"
              placeholder="请选择组织类型"
            />
          </Form.Item>
          <Form.Item label="组织类别">
            <Select
              v-bind="selectViewport.select"
              v-model:value="orgFormState.category"
              allow-clear
              :options="orgCategoryOptions"
              placeholder="请选择组织类别"
            />
          </Form.Item>
          <Form.Item label="组织名称" required>
            <Input
              v-model:value="orgFormState.name"
              placeholder="请输入组织名称"
            />
          </Form.Item>
          <Form.Item v-if="!orgBriefMode" label="组织编码">
            <Input
              v-model:value="orgFormState.code"
              placeholder="请输入组织编码"
            />
          </Form.Item>
          <Form.Item v-if="!orgBriefMode" label="组织简称">
            <Input
              v-model:value="orgFormState.shortName"
              placeholder="请输入组织简称"
            />
          </Form.Item>
          <Form.Item v-if="!orgBriefMode" label="排序代码">
            <InputNumber
              v-model:value="orgFormState.orderCode"
              class="w-full"
              placeholder="请输入排序代码"
            />
          </Form.Item>
          <Form.Item v-if="!orgBriefMode" label="是否启用">
            <Switch v-model:checked="orgFormState.enable" />
          </Form.Item>
          <Form.Item
            v-if="!orgBriefMode && shouldShowOrgEditableControl"
            label="是否可编辑"
          >
            <Switch v-model:checked="orgFormState.editable" />
          </Form.Item>
          <Form.Item class="sm:col-span-2" label="备注">
            <Input.TextArea
              v-model:value="orgFormState.remark"
              :rows="3"
              placeholder="请输入备注"
            />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  </div>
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
    <div class="space-y-4">
      <div>
        <label class="mb-1 block" for="org-user-new-password">新密码</label>
        <Input.Password
          id="org-user-new-password"
          v-model:value="passwordFormState.newPassword"
          :maxlength="128"
          autocomplete="new-password"
          placeholder="至少6位，包含数字和大小写字母"
        />
      </div>
      <div>
        <label class="mb-1 block" for="org-user-confirm-password"
          >确认密码</label
        >
        <Input.Password
          id="org-user-confirm-password"
          v-model:value="passwordFormState.confirmPassword"
          :maxlength="128"
          autocomplete="new-password"
        />
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.user-org-page {
  height: 100%;
  min-height: 32.5rem;
}

.user-org-sidebar {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  position: relative;
  z-index: 3;
}

.user-org-main {
  position: relative;
  z-index: 1;
}

.user-org-sidebar :deep(.ant-spin-nested-loading) {
  display: flex;
  width: 100%;
  min-height: 0;
  flex: 1;
  overflow: hidden;
}

.user-org-sidebar :deep(.ant-spin-container) {
  display: flex;
  width: 100%;
  min-height: 0;
  height: 100%;
  flex-direction: column;
  overflow: hidden;
}

.user-org-tree-scroll {
  width: 100%;
  min-height: 0;
  align-self: stretch;
  flex: 1;
  position: relative;
  z-index: 1;
  overflow-y: scroll !important;
  overflow-x: hidden !important;
  scrollbar-gutter: stable;
}

.user-org-sidebar :deep(.user-org-tree) {
  min-width: 100%;
  overflow: visible !important;
}

/* 限制整行和标题的可用宽度，避免长名称把操作栏推到侧栏外。 */
.user-org-sidebar :deep(.user-org-tree .ant-tree-treenode) {
  display: flex;
  width: 100%;
  min-width: 0;
}

.user-org-sidebar :deep(.user-org-tree .ant-tree-node-content-wrapper) {
  width: 0;
  flex: 1 1 0;
  min-width: 0;
  overflow: visible;
}

.user-org-sidebar :deep(.user-org-tree .ant-tree-title) {
  display: block;
  width: 100%;
  min-width: 0;
}

.user-org-tree-node {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 1.75rem;
  align-items: center;
  position: relative;
}

.user-org-tree-node--actions-visible .user-org-tree-node-title {
  padding-right: 5.5rem;
}

.user-org-tree-node--actions-visible {
  z-index: 2;
}

.user-org-tree-node-icon {
  flex-shrink: 0;
  color: currentColor;
}

.user-org-type-legend {
  display: grid;
  width: min(20rem, 72vw);
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem 0.75rem;
}

.user-org-type-legend-item {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.5rem;
  color: hsl(var(--foreground));
  line-height: 1.375rem;
}

.user-org-tree-actions {
  position: absolute;
  top: 50%;
  right: 0.125rem;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 0.125rem;
  padding: 0.125rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  background: hsl(var(--popover));
  box-shadow: 0 0.25rem 0.625rem hsl(var(--foreground) / 12%);
  transform: translateY(-50%);
  visibility: hidden;
  pointer-events: none;
}

.user-org-tree-node--actions-visible .user-org-tree-actions {
  visibility: visible;
  pointer-events: auto;
}

.user-org-tree-actions :deep(.ant-btn) {
  min-width: 1.375rem;
  padding-inline: 0.1875rem;
}
</style>
