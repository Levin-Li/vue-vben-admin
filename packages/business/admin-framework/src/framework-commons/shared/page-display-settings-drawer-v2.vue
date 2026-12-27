<!-- 第二版独立副本：来源 stable/page-display-settings-performance-20260912，后续界面修改仅维护本文件。 -->
<script lang="ts" setup>
import CrudActionSettings from './crud-action-settings.vue';
import { modalInput, readDisplayRem, saveDisplayRem } from './page-display-rem';
import { diffDisplaySettings, mergeDisplaySettings } from './page-display-inheritance';
import { toPathRouteName } from '../page-registry';
import type { UiSettingRuntimeRecord } from '../app/api/ui-setting-runtime';
import type { CrudFormElementDeclaration } from './crud-form-elements';
import type { CrudListOperationCandidate } from './crud-list-operations';
import type { ScriptWorkbenchVariableGroup } from './script-workbench-dialog.vue';
import type {
  CrudComplexGroupConfig,
  CrudFieldConfig,
  CrudFormInitialMode,
  CrudPageDisplayActionCandidate,
  CrudPageDisplayActionConfig,
  CrudPageDisplayConfig,
  CrudPageDisplayFieldConfig,
  CrudPageDisplayGroupConfig,
  CrudPageDisplayGroupedViewConfig,
  CrudPageDisplayHeaderConfig,
} from './types';

import {
  computed,
  defineComponent,
  getCurrentInstance,
  h,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';
import { requestClient } from '../runtime';

import {
  AutoComplete,
  Button,
  Drawer,
  Form,
  Input,
  message,
  Modal,
  Popover,
  Select,
  Radio,
  Switch,
  Tabs,
  Tooltip,
} from 'ant-design-vue';

import { fetchDictOptions, fetchEnumOptions, fetchOptions } from '../api';
import { OAK_BASE_API_MODULE, roleOptionsLoader } from './config-helpers';
import { externalCrudFormDisplayKey, stringifyCrudDisplaySnapshot } from './crud-form-elements';
import { displaySubmitFilters, requiredSubmitModeError, requiredSubmitHidden } from './crud-required-submit';
import { isCrudFormFieldRequired } from './crud-form-field-visibility';
import {
  crudInitialModeOptions,
  resolveCrudInitialMode,
} from './crud-form-initial-mode';
import { normalizeCrudGroupDisplayStyle } from './crud-group-display';
import { DEFAULT_LIST_OPERATIONS } from './crud-list-operations';
import { filterCrudLocalSelectOption } from './crud-local-search';
import {
  findDisplayRuleCycle,
  getComplexObjectDisplayGroupKey,
  getDefaultFieldHidden,
  getDefaultVisibleRoleCodes,
  getDisplaySubmitMode,
  setDisplaySubmitMode,
  initializeFieldHidden,
  initializeVisibleRoleCodes,
  isEligibleStaticDisplayGroup,
  isTenantOwnershipKey,
  moveDisplayFieldToGroupEnd,
  reconcileCrudPageDisplayActions,
  reconcileCrudPageDisplayHeaders,
  releaseDisplayGroupFields,
  resolveCrudPageDisplayDefaults,
  sortDisplayGroups,
  supportsInlineChoiceOptions,
} from './crud-page-display';
import PageDisplaySettingTitle from './page-display-setting-title.vue';
import PageDisplaySettingsDetailTab from './page-display-settings-detail-tab-v2.vue';
import PageDisplaySettingsListTab from './page-display-settings-list-tab-v2.vue';
import PageDisplaySettingsV2PropertyPanel from './page-display-settings-v2-property-panel.vue';
import { matchesPinyinFuzzySearch } from './pinyin-fuzzy-search';
import ScriptWorkbenchDialog from './script-workbench-dialog.vue';
import { usePageOperations, type PageOperation } from './page-operations';
import { parseSettingsPatch, settingsOperationSurface, type SettingsAgentContext, type SettingsPatchKind } from './page-display-agent';
import { AgentPlanError } from '../app/ai-agent/skills';
import { publicField, summary as safeFieldSummary } from '../app/ai-agent/crud/fields';
import { useSelectViewport } from './select-viewport';

const selectViewport = useSelectViewport();

type FormView = 'create' | 'detail' | 'edit';
type View = 'list' | 'query' | FormView;
type GroupView = Exclude<View, 'list'>;
type DrawerDisplayGroup = CrudPageDisplayGroupConfig & {
  developmentDefault?: boolean;
};
type Scope = {
  domain?: string;
  orgCategory?: string;
  orgType?: string;
  tenantId?: string;
  userCategory?: string;
  userType?: string;
};

const props = withDefaults(defineProps<{
  agentContext?: SettingsAgentContext;
  actionCandidates?: CrudPageDisplayActionCandidate[];
  code: string;
  defaultQueryAutoSearch?: boolean;
  displayBaseSettings?: Record<string, any>;
  displayBaseSettingCode?: string;
  displayDerived?: boolean;
  menuId?: string;
  complexGroups?: CrudComplexGroupConfig[];
  defaultKeepAlive?: boolean;
  detailFields?: CrudFieldConfig[];
  domainObject?: boolean;
  fields: CrudFieldConfig[];
  sortTargets?: import('./crud-table-sort-eligibility').CrudSortTarget[];
  sortFieldPrefix?: string;
  formElements?: CrudFormElementDeclaration[];
  initialScope?: Scope;
  listOperationCandidates?: CrudListOperationCandidate[];
  modelValue?: CrudPageDisplayConfig;
  open: boolean;
  previewing?: boolean;
  saving?: boolean;
  scopeLoadVersion?: number;
  scriptTestContext?: Record<string, any>;
  settingRecord?: null | UiSettingRuntimeRecord;
  showOperationColumn?: boolean;
}>(), { defaultKeepAlive: undefined, defaultQueryAutoSearch: true });

const emit = defineEmits<{
  load: [];
  preview: [config: CrudPageDisplayConfig];
  save: [value: { config: CrudPageDisplayConfig; displayBaseOverride?: Record<string, any>; displayDefaultOverride?: Record<string, any>; scope: Scope }];
  'update:open': [value: boolean];
}>();

const activeKey = ref<View>('query');
// 搜索属于视图临时状态，不进入配置草稿；各页签独立记住本次打开期间的关键词。
const fieldSearchKeywords = reactive<Record<View, string>>({
  create: '',
  detail: '',
  edit: '',
  list: '',
  query: '',
});
const normalizedFieldSearch = computed(() =>
  fieldSearchKeywords[activeKey.value].trim().toLocaleLowerCase(),
);
// 仅维护一棵活动编辑树，切换时按字段键更新控件，关闭抽屉才释放整个编辑区。
const renderedView = computed(() => (props.open ? activeKey.value : undefined));
const INITIAL_FIELD_RENDER_LIMIT = 12;
const FIELD_RENDER_STEP = 12;
const fieldRenderLimits = reactive<Record<View, number>>({
  create: INITIAL_FIELD_RENDER_LIMIT,
  detail: INITIAL_FIELD_RENDER_LIMIT,
  edit: INITIAL_FIELD_RENDER_LIMIT,
  list: INITIAL_FIELD_RENDER_LIMIT,
  query: INITIAL_FIELD_RENDER_LIMIT,
});

function resetFieldRenderLimits() {
  for (const view of Object.keys(fieldRenderLimits) as View[]) {
    fieldRenderLimits[view] = INITIAL_FIELD_RENDER_LIMIT;
  }
}

const draft = ref<CrudPageDisplayConfig>(resolveCrudPageDisplayDefaults());
const scope = ref<Scope>({});
const initialSnapshot = ref('');
let pendingUpload = '';
const scriptOpen = ref(false);
const listOperationScript = ref(false);
// 列表级表达式与运行时一致，不使用首条记录或表单字段作为隐式上下文。
const activeScriptTestContext = computed(() =>
  listOperationScript.value
    ? {
        user: props.scriptTestContext?.user || {},
        org: props.scriptTestContext?.org || {},
        tenant: props.scriptTestContext?.tenant || {},
      }
    : props.scriptTestContext,
);
const listOperationCandidates = computed(
  () => props.listOperationCandidates || DEFAULT_LIST_OPERATIONS,
);
const scriptText = ref('');
const scriptTitle = ref('脚本工作台');
const scriptGroups = ref<ScriptWorkbenchVariableGroup[]>([]);
const applyScript = ref<(value: string) => void>();
const draggedRowIndex = ref<number>();
const draggedActionKey = ref<string>();
const dragStartFromInteractiveControl = ref(false);
const tenantScopeOptions = ref<Array<{ label: string; value: string }>>([]);
const siteScopeOptions = ref<Array<{ label: string; value: string }>>([]);
const userTypeScopeOptions = ref<Array<{ label: string; value: string }>>([]);
const userCategoryScopeOptions = ref<Array<{ label: string; value: string }>>(
  [],
);
const orgCategoryScopeOptions = ref<Array<{ label: string; value: string }>>(
  [],
);
const orgTypeScopeOptions = ref<Array<{ label: string; value: string }>>([]);
let cachedScopeOptions:
  | undefined
  | {
      orgCategories: Array<{ label: string; value: string }>;
      orgTypes: Array<{ label: string; value: string }>;
      sites: Array<{ label: string; value: string }>;
      tenantId?: string;
      tenants: Array<{ label: string; value: string }>;
      userCategories: Array<{ label: string; value: string }>;
      userTypes: Array<{ label: string; value: string }>;
    };
let cachedRoleVisibilityOptions:
  | Array<{ label: string; value: string }>
  | undefined;
let scopeOptionsRequestVersion = 0;
const roleVisibilityOptions = ref<Array<{ label: string; value: string }>>([]);
const roleVisibilityLoading = ref(false);
const groupRenderVersion = ref(0);
const fieldScrollRef = ref<HTMLElement | null>(null);
const previewContentRef = ref<HTMLElement | null>(null);
const previewExpanded = ref(false);
const previewOverflowing = ref(false);
let previewResizeObserver: null | ResizeObserver = null;
let observedPreviewElement: HTMLElement | null = null;

function currentSnapshot() {
  return stringifyCrudDisplaySnapshot({
    config: draft.value,
    scope: normalizeScope(scope.value),
  });
}

const hasUnuploadedChanges = computed(
  () =>
    props.open &&
    initialSnapshot.value !== '' &&
    initialSnapshot.value !== currentSnapshot(),
);

watch(
  () => props.open,
  (open) => {
    // 每次打开都刷新当前页面编码的服务端匹配记录，自动加载不弹未命中提示。
    if (open && !props.previewing) emit('load');
  },
);

const scopeMatchTooltip = computed(() => {
  const labels: Array<[keyof Scope, string]> = [
    ['tenantId', '租户'],
    ['domain', '站点'],
    ['userType', '用户类型'],
    ['userCategory', '用户类别'],
    ['orgCategory', '组织类别'],
    ['orgType', '组织类型'],
  ];
  const detail = labels.map(([key, label]) =>
    scope.value[key] ? `${label}：精确匹配` : `${label}：匹配任意`,
  );
  return `当前配置按以下范围匹配：${detail.join('；')}。`;
});

const closePromptOpen = ref(false);

function requestClose() {
  if (!hasUnuploadedChanges.value) {
    emit('update:open', false);
    return;
  }
  closePromptOpen.value = true;
}

function normalizeScope(source: Scope | undefined): Scope {
  const value = source || {};
  return {
    domain: value.domain || undefined,
    orgCategory: value.orgCategory || undefined,
    orgType: value.orgType || undefined,
    tenantId: value.tenantId || undefined,
    userCategory: value.userCategory || undefined,
    userType: value.userType || undefined,
  };
}

const PageDisplaySettingsTabContent = defineComponent({
  name: 'PageDisplaySettingsTabContent',
  props: {
    view: {
      required: true,
      type: String,
    },
  },
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        {
          class: 'page-display-settings-tab-content',
          style: { display: 'contents' },
        },
        slots.default?.({ view: props.view as View }),
      );
  },
});

function updatePreviewOverflow() {
  if (previewExpanded.value) return;
  const preview = previewContentRef.value;
  previewOverflowing.value = Boolean(
    preview && preview.scrollHeight > preview.clientHeight + 1,
  );
}

async function refreshPreviewOverflow() {
  await nextTick();
  updatePreviewOverflow();
  const preview = previewContentRef.value;
  if (preview === observedPreviewElement) return;

  previewResizeObserver?.disconnect();
  previewResizeObserver = null;
  observedPreviewElement = preview;
  if (typeof ResizeObserver !== 'undefined' && preview) {
    previewResizeObserver = new ResizeObserver(updatePreviewOverflow);
    previewResizeObserver.observe(preview);
  }
}

function clone(
  value: CrudPageDisplayConfig | undefined,
): CrudPageDisplayConfig {
  return JSON.parse(JSON.stringify(value || { version: 1 }));
}

function normalizeOptions(options: any[]) {
  return options
    .map((option) => ({
      label: String(option.label ?? option.name ?? option.value ?? ''),
      value: String(option.value ?? option.id ?? option.name ?? ''),
    }))
    .filter((option) => option.value);
}

function retainScopeValue(
  options: Array<{ label: string; value: string }>,
  value?: string,
) {
  if (value && !options.some((item) => item.value === value))
    options.unshift({ label: value, value });
}

async function loadScopeOptions() {
  const requestVersion = ++scopeOptionsRequestVersion;
  const requestTenantId = scope.value.tenantId;
  const cachedOptions = cachedScopeOptions;
  if (cachedOptions && cachedOptions.tenantId === requestTenantId) {
    tenantScopeOptions.value = cachedOptions.tenants;
    siteScopeOptions.value = cachedOptions.sites;
    userTypeScopeOptions.value = cachedOptions.userTypes;
    userCategoryScopeOptions.value = cachedOptions.userCategories;
    orgCategoryScopeOptions.value = cachedOptions.orgCategories;
    orgTypeScopeOptions.value = cachedOptions.orgTypes;
    return;
  }
  try {
    const [tenants, sites, userTypes, userCategories, orgCategories, orgTypes] =
      await Promise.all([
        fetchOptions(
          '/Tenant/list',
          'name',
          'id',
          { pageIndex: 1, pageSize: 500 },
          OAK_BASE_API_MODULE,
        ),
        requestTenantId
          ? fetchOptions(
              '/TenantSite/list',
              'domain',
              'domain',
              {
                enable: true,
                pageIndex: 1,
                pageSize: 500,
                tenantId: requestTenantId,
              },
              OAK_BASE_API_MODULE,
            )
          : Promise.resolve([]),
        fetchDictOptions(
          'com.levin.oak.base.entities.User.type',
          OAK_BASE_API_MODULE,
        ),
        fetchEnumOptions(
          'com.levin.oak.base.entities.User$Category',
          OAK_BASE_API_MODULE,
        ),
        fetchDictOptions(
          'com.levin.oak.base.entities.Org.category',
          OAK_BASE_API_MODULE,
        ),
        fetchEnumOptions(
          'com.levin.oak.base.entities.Org$Type',
          OAK_BASE_API_MODULE,
        ),
      ]);
    if (
      requestVersion !== scopeOptionsRequestVersion ||
      requestTenantId !== scope.value.tenantId
    )
      return;
    tenantScopeOptions.value = normalizeOptions(tenants || []);
    siteScopeOptions.value = normalizeOptions(sites || []);
    userTypeScopeOptions.value = normalizeOptions(userTypes || []);
    userCategoryScopeOptions.value = normalizeOptions(userCategories || []);
    orgCategoryScopeOptions.value = normalizeOptions(orgCategories || []);
    orgTypeScopeOptions.value = normalizeOptions(orgTypes || []);
    cachedScopeOptions = {
      orgCategories: orgCategoryScopeOptions.value,
      orgTypes: orgTypeScopeOptions.value,
      sites: siteScopeOptions.value,
      tenantId: scope.value.tenantId,
      tenants: tenantScopeOptions.value,
      userCategories: userCategoryScopeOptions.value,
      userTypes: userTypeScopeOptions.value,
    };
    retainScopeValue(tenantScopeOptions.value, scope.value.tenantId);
    retainScopeValue(siteScopeOptions.value, scope.value.domain);
    retainScopeValue(userTypeScopeOptions.value, scope.value.userType);
    retainScopeValue(userCategoryScopeOptions.value, scope.value.userCategory);
    retainScopeValue(orgCategoryScopeOptions.value, scope.value.orgCategory);
    retainScopeValue(orgTypeScopeOptions.value, scope.value.orgType);
  } catch (error) {
    console.warn('加载页面展示设置作用范围选项失败。', error);
  }
}

function handleTenantScopeChange() {
  // 域名必须属于当前租户；切换租户后不能保留旧域名或使用旧请求的候选项。
  scope.value.domain = undefined;
  siteScopeOptions.value = [];
  void loadScopeOptions();
}

async function loadRoleVisibilityOptions() {
  if (cachedRoleVisibilityOptions) {
    roleVisibilityOptions.value = cachedRoleVisibilityOptions;
    return;
  }
  if (roleVisibilityLoading.value) return;
  roleVisibilityLoading.value = true;
  try {
    roleVisibilityOptions.value = normalizeOptions(await roleOptionsLoader());
    cachedRoleVisibilityOptions = roleVisibilityOptions.value;
  } catch (error) {
    console.warn('加载字段可见角色选项失败。', error);
  } finally {
    roleVisibilityLoading.value = false;
  }
}

function isGroupableView(view: View): view is GroupView {
  return view !== 'list';
}

function getFieldConfigGridTemplate(view: View) {
  return view === 'list'
    ? '4.125rem 6.875rem 11.875rem 7.5rem 7.75rem 7.75rem 7.75rem 7.5rem 12.5rem 12.5rem 6.25rem'
    : (view === 'detail'
      ? '4.125rem 10rem 11.875rem 10.625rem 10rem 9.375rem 12.5rem 3.75rem 6.25rem 13.75rem 12.5rem'
      : '3.25rem 7.5rem 9.375rem 10.625rem 6.875rem 6.875rem 13.75rem 12.5rem 6.875rem 13.75rem 12.5rem');
}

function getAllowedFields(view: Exclude<View, 'list'>) {
  const sourceFields =
    view === 'detail' ? props.detailFields || [] : props.fields;
  const fieldKeys = new Set<string>();

  // 同一稳定字段键只能进入一个表单行，避免页面静态配置重复时渲染重复控件。
  const fields = sourceFields.filter((field) => {
    const available =
      view === 'query'
        ? field.search
        : view === 'create'
          ? field.form !== false && field.formCreate !== false
          : view === 'edit'
            ? field.form !== false && field.formEdit !== false
            : true;
    if (!available || fieldKeys.has(field.key)) return false;
    fieldKeys.add(field.key);
    return true;
  });
  const known = new Set(fields.map((field) => field.key));
  for (const element of props.formElements || []) {
    if (element.view !== view) continue;
    // 标准 CRUD 沿用原有字段键；外部表单按 formId 命名空间隔离。
    const key = element.isolateDisplay
      ? externalCrudFormDisplayKey(element.formId, element.key)
      : element.key;
    if (known.has(key)) continue;
    fields.push({
      key,
      label: element.isolateDisplay
        ? `${element.formName} · ${element.label}`
        : element.label,
      search: view === 'query',
      form: view !== 'query',
    });
    known.add(key);
  }
  return fields;
}

// 新增、编辑和详情的复杂对象字段始终归属其对象分组。
function getComplexObjectGroupKey(view: View, fieldKey: string) {
  if (view !== 'create' && view !== 'edit' && view !== 'detail')
    return undefined;
  const field = props.fields.find((item) => item.key === fieldKey);
  return field?.complexGroupKey
    ? getComplexObjectDisplayGroupKey(field.complexGroupKey)
    : undefined;
}

function ensureFields(view: Exclude<View, 'list'>, target: CrudPageDisplayConfig = draft.value) {
  const holder = (target[view] ||= { fields: [] });
  const allowed = getAllowedFields(view);
  const existing = new Map(holder.fields.map((item) => [item.key, item]));
  // 计算属性只在尚未隐藏时修正；重复读取必须复用对象，避免渲染持续触发自身更新。
  const nextFields: CrudPageDisplayFieldConfig[] = allowed.map(
    (field, index) =>
      existing.has(field.key)
        ? Object.hasOwn(existing.get(field.key)!, 'hidden')
          ? field.hasBackingField === false &&
            view === 'detail' &&
            existing.get(field.key)?.hidden !== true
            ? { ...existing.get(field.key)!, hidden: true }
            : existing.get(field.key)!
          : {
              hidden: getDefaultFieldHidden(field, {
                view,
                hideDomainId: props.domainObject === true,
              }),
              ...existing.get(field.key),
              key: field.key,
            }
        : {
            inputDisplay: 'default',
            hidden: getDefaultFieldHidden(field, {
              hideDomainId: props.domainObject === true,
              view,
            }),
            key: field.key,
            order: index,
            defaultValue: {},
            ...(isTenantOwnershipKey(field.key) &&
            field.defaultVisibleRoleCodes === undefined
              ? {}
              : { visibleRoleCodes: getDefaultVisibleRoleCodes(field) }),
          },
  );
  if (
    nextFields.length !== holder.fields.length ||
    nextFields.some((field, index) => field !== holder.fields[index])
  ) {
    holder.fields = nextFields;
  }
  for (const field of holder.fields) {
    const objectGroupKey = getComplexObjectGroupKey(view, field.key);
    if (objectGroupKey) {
      field.layoutGroup = objectGroupKey;
      field.layoutGroupExcluded = false;
    }
    field.hidden = initializeFieldHidden(field, { view });
    field.inputDisplay ??= 'default';
    // 后端已必填字段固定保留必填标记，设置界面不得将其取消。
    if (
      (view === 'create' || view === 'edit') &&
      isSourceFieldRequired(field.key, view)
    ) {
      field.required = true;
    }
    // 默认值编辑器渲染前补齐，避免切换页签才写入空对象并产生假修改。
    field.defaultValue ??= {};
    const sourceField = allowed.find((source) => source.key === field.key);
    // 租户默认按平台身份判断；保留缺省属性，避免保存时变为角色限制。
    if (
      !(
        isTenantOwnershipKey(field.key) &&
        sourceField?.defaultVisibleRoleCodes === undefined &&
        !Object.hasOwn(field, 'visibleRoleCodes')
      )
    ) {
      field.visibleRoleCodes = initializeVisibleRoleCodes({
        visibleRoleCodes: getDefaultVisibleRoleCodes(sourceField || field.key),
        ...field,
      });
    }
  }
  return holder.fields;
}

function groupedViewHolder(view: GroupView, target: CrudPageDisplayConfig = draft.value): CrudPageDisplayGroupedViewConfig {
  const holder = (target[view] ||= { fields: [] });
  return holder;
}

function queryHolder() {
  ensureFields('query');
  return draft.value.query!;
}

function detailHolder() {
  ensureFields('detail');
  const holder = (draft.value.detail ||= { fields: [] });
  return holder;
}

function editHolder() {
  ensureFields('edit');
  return draft.value.edit!;
}

function formHolder(view: FormView) {
  ensureFields(view);
  return draft.value[view]!;
}

// 显式选择覆盖旧版开关，未交互时保留原始设置。
function setInitialMode(view: FormView, value: CrudFormInitialMode) {
  formHolder(view).initialMode = value;
}

function ensureGroups(view: GroupView, target: CrudPageDisplayConfig = draft.value) {
  const holder = groupedViewHolder(view, target);
  // 未配置分组时才建立默认草稿；显式删除后的数组不能被渲染过程自动补回。
  const groups = (holder.groups ||= getDevelopmentDefaultGroups(view).map(
    ({ developmentDefault, ...group }) => group,
  ));
  // 已保存的普通分组仍保留，对象分组按当前静态模型补齐。
  for (const objectGroup of getDevelopmentDefaultGroups(view).filter((group) =>
    group.key.startsWith('complex:'),
  )) {
    if (groups.some((group) => group.key === objectGroup.key)) continue;
    groups.push({
      key: objectGroup.key,
      title: objectGroup.title,
      order: Math.max(-1, ...groups.map((group) => group.order ?? -1)) + 1,
    });
  }
  for (const [index, group] of groups.entries()) {
    group.defaultExpandedRows ??= group.defaultExpanded === false ? 1 : 'all';
    group.displayStyle = normalizeCrudGroupDisplayStyle(group.displayStyle);
    group.order ??= index;
    group.visibleRoleCodes ??= [];
  }
  holder.unassignedOrder ??=
    Math.max(-1, ...groups.map((group) => group.order ?? -1)) + 1;
  return groups;
}

function ensureHeaders(target: CrudPageDisplayConfig = draft.value) {
  const holder = (target.list ||= { headers: [] });
  const nextHeaders = reconcileCrudPageDisplayHeaders(
    holder.headers,
    props.fields,
    {
      hideDomainId: props.domainObject === true,
      includeOperationColumn: props.showOperationColumn === true,
      remDefaults: true,
    },
  );
  if (
    nextHeaders.length !== holder.headers.length ||
    nextHeaders.some((header, index) => header !== holder.headers[index])
  ) {
    holder.headers = nextHeaders;
  }
  return holder.headers;
}

function ensureActions(target: CrudPageDisplayConfig = draft.value) {
  const holder = (target.list ||= { actions: [], headers: [] });
  const nextActions = reconcileCrudPageDisplayActions(
    holder.actions,
    props.actionCandidates || [],
  );
  if (
    nextActions.length !== (holder.actions || []).length ||
    nextActions.some((action, index) => action !== holder.actions?.[index])
  ) {
    holder.actions = nextActions;
  }
  return holder.actions || [];
}

function buildDeveloperDefaultDraft(): CrudPageDisplayConfig {
  const target = resolveCrudPageDisplayDefaults(undefined, props.defaultQueryAutoSearch, 'rem');
  for (const view of ['query', 'create', 'edit', 'detail'] as const) {
    ensureFields(view, target);
    ensureGroups(view, target);
  }
  ensureHeaders(target);
  ensureActions(target);
  return target;
}

function buildDisplayOverrides() {
  const developer = buildDeveloperDefaultDraft();
  const current = draft.value;
  const defaultOverride = saveDisplayRem(diffDisplaySettings(developer, current) ?? {});
  const base = props.displayBaseSettings ? readDisplayRem(props.displayBaseSettings) : undefined;
  const baseOverride = saveDisplayRem(diffDisplaySettings(mergeDisplaySettings(developer, base), current) ?? {});
  return { displayDefaultOverride: defaultOverride, displayBaseOverride: baseOverride };
}

const actionRows = computed(() => ensureActions());
const detailRows = computed(() => ensureFields('detail'));
const listRows = computed(() => ensureHeaders());

function moveAction(action: CrudPageDisplayActionConfig, offset: -1 | 1) {
  const actions = [...actionRows.value];
  const index = actions.indexOf(action);
  const targetIndex = index + offset;
  if (index < 0 || targetIndex < 0 || targetIndex >= actions.length) return;
  const target = actions[targetIndex];
  if (!target) return;
  [action.order, target.order] = [target.order, action.order];
  draft.value.list!.actions = actions.toSorted(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  );
}

function addVirtualHeader() {
  const holder = (draft.value.list ||= { headers: [] });
  const headers = ensureHeaders();
  const key = `virtual_${crypto.randomUUID().replaceAll('-', '')}`;
  // 虚拟字段属于业务展示列，必须排在固定的操作列之前。
  const lastDataColumnOrder = Math.max(
    -1,
    ...headers
      .filter((header) => !isOperationHeader(header))
      .map((header) => header.order ?? -1),
  );
  headers.push({
    key,
    label: `虚拟字段 ${headers.filter((header) => header.virtual === true).length + 1}`,
    order: lastDataColumnOrder + 1,
    valueDisplay: { expression: '', mode: 'script' },
    virtual: true,
    visible: { mode: 'always' },
    width: 11.25,
  });
  holder.headers = headers;
}

function getRowsForView(view: View) {
  return view === 'list' ? ensureHeaders() : ensureFields(view);
}

const rows = computed(() => getRowsForView(activeKey.value));
// 过滤只影响当前视图清单，保存与草稿仍保留全部字段。
const submitModeFilters = reactive<Record<string, string>>({});
const submitFilterActive = computed(() => ['query', 'create', 'edit'].includes(activeKey.value) && !!submitModeFilters[activeKey.value] && submitModeFilters[activeKey.value] !== 'all');
function viewDefaultState(view: Exclude<View, 'list'>) {
  return Object.fromEntries(ensureFields(view).map(field => [field.key, field.defaultValue?.value]));
}
function matchesFieldSearch(
  row:
    | CrudPageDisplayActionConfig
    | CrudPageDisplayFieldConfig
    | CrudPageDisplayHeaderConfig,
) {
  if (submitFilterActive.value && getDisplaySubmitMode(row as CrudPageDisplayFieldConfig) !== submitModeFilters[activeKey.value]) return false;
  const keyword = normalizedFieldSearch.value;
  if (!keyword) return true;
  // 同时匹配原始名称和当前别名，未挂载的行也通过完整配置参与搜索。
  const detailLabel =
    activeKey.value === 'detail'
      ? props.detailFields?.find((field) => field.key === row.key)?.label
      : undefined;
  return [
    row.key,
    row.label,
    'title' in row ? row.title : undefined,
    getSourceFieldTitle(row.key),
    detailLabel,
  ].some(
    (value) =>
      typeof value === 'string' && matchesPinyinFuzzySearch(keyword, value),
  );
}
const filteredRows = computed(() =>
  rows.value.filter((row) => matchesFieldSearch(row)),
);
const filteredActionRows = computed(() =>
  activeKey.value === 'list'
    ? actionRows.value.filter((row) => matchesFieldSearch(row))
    : [],
);
const fieldSearchResultCount = computed(
  () => filteredRows.value.length + filteredActionRows.value.length,
);
const fieldSearchTotalCount = computed(
  () =>
    rows.value.length +
    (activeKey.value === 'list' ? actionRows.value.length : 0),
);

const fieldSearchOptions = computed(() => {
  // 将字段名称与标题别名合并为一份候选，清除空白与重复文本，不截断到已挂载的行。
  const names = new Set<string>();
  for (const row of filteredRows.value) {
    const sourceName =
      (activeKey.value === 'detail'
        ? props.detailFields?.find((field) => field.key === row.key)?.label
        : undefined) || getSourceFieldTitle(row.key);
    for (const candidate of [
      sourceName,
      row.label,
      'title' in row ? row.title : undefined,
    ]) {
      if (typeof candidate === 'string' && candidate.trim())
        names.add(candidate.trim());
    }
  }
  for (const action of filteredActionRows.value) {
    const name = (action.label || action.key).trim();
    if (name) names.add(name);
  }
  // 属性名统一追加在名称、别名之后；共用 Set，重复文本仍保留前面的候选位置。
  for (const row of filteredRows.value) {
    const key = row.key.trim();
    if (key) names.add(key);
  }
  return [...names].map((name) => ({ label: name, value: name }));
});
const previewSignature = computed(() =>
  rows.value
    .map((row) => {
      if (activeKey.value === 'list') {
        const header = row as CrudPageDisplayHeaderConfig;
        return `${header.key}:${header.title || header.label || ''}:${header.visible?.mode || ''}`;
      }
      return `${row.key}:${row.label || ''}:${row.hidden === true}`;
    })
    .join('|'),
);
function getDevelopmentDefaultGroups(view: GroupView): DrawerDisplayGroup[] {
  const fields = getAllowedFields(view);
  const entries = new Map<string, CrudFieldConfig[]>();
  for (const field of fields) {
    const groupKey =
      getComplexObjectGroupKey(view, field.key) || field.layoutGroup;
    if (!groupKey) continue;
    entries.set(groupKey, [...(entries.get(groupKey) || []), field]);
  }
  return [...entries.entries()]
    .filter(
      ([key, groupFields]) =>
        key.startsWith('complex:') ||
        (fields.length >= 7 && isEligibleStaticDisplayGroup(groupFields)),
    )
    .map(([key, groupFields], index) => ({
      developmentDefault: true,
      key,
      order: index,
      title: key.startsWith('complex:')
        ? props.complexGroups?.find(
            (group) => getComplexObjectDisplayGroupKey(group.key) === key,
          )?.title || key
        : groupFields.find((field) => field.layoutGroupTitle)
            ?.layoutGroupTitle || key,
    }));
}

function resolveGroups(view: GroupView): DrawerDisplayGroup[] {
  return sortDisplayGroups(ensureGroups(view));
}

const activeGroups = computed(() => {
  groupRenderVersion.value;
  return isGroupableView(activeKey.value) ? resolveGroups(activeKey.value) : [];
});
const orderedActiveGroups = computed(() => activeGroups.value);
const groupOptions = computed(() => [
  { label: '不分组', value: undefined },
  ...orderedActiveGroups.value.map((group) => ({
    label: group.title || group.key,
    value: group.key,
  })),
]);
const fieldOptions = computed(() =>
  props.fields.map((field) => ({
    label: field.label || field.key,
    value: field.key,
  })),
);

const platformFieldKeys = computed(() => {
  const keys = new Set<string>();
  for (const field of [...props.fields, ...(props.detailFields ?? [])]) {
    if (field.visibleForPlatformUser) keys.add(field.key);
  }
  for (const element of props.formElements || []) {
    if (!element.visibleForPlatformUser) continue;
    keys.add(element.isolateDisplay
      ? externalCrudFormDisplayKey(element.formId, element.key)
      : element.key);
  }
  return keys;
});

function platformOnly(key: string) {
  return isTenantOwnershipKey(key) || platformFieldKeys.value.has(key);
}

function getSourceFieldTitle(key: string) {
  if (key === '__actions') return '操作';
  const virtual = draft.value.list?.headers?.find(
    (header) => header.key === key && header.virtual === true,
  );
  return (
    virtual?.title ||
    virtual?.label ||
    props.fields.find((field) => field.key === key)?.label ||
    (() => {
      const element = props.formElements?.find(
        (item) =>
          item.isolateDisplay &&
          externalCrudFormDisplayKey(item.formId, item.key) === key,
      );
      return element ? `${element.formName} · ${element.label}` : undefined;
    })() ||
    key
  );
}

function isSourceFieldRequired(key: string, view: 'create' | 'edit') {
  return getAllowedFields(view).some(
    (field) =>
      field.key === key &&
      field.form !== false &&
      (view === 'create'
        ? field.formCreate !== false
        : field.formEdit !== false) &&
      isCrudFormFieldRequired(field, view),
  );
}

function getSourceLayoutGroupTitle(key: string) {
  const field = props.fields.find((item) => item.key === key);
  if (field?.complexGroupKey) {
    return props.complexGroups?.find(
      (group) => group.key === field.complexGroupKey,
    )?.title;
  }
  if (!field?.layoutGroup || props.fields.length < 7) return undefined;
  const groupFields = props.fields.filter(
    (item) => item.layoutGroup === field.layoutGroup,
  );
  if (groupFields.length < 3) return undefined;
  return groupFields.find((item) => item.layoutGroupTitle)?.layoutGroupTitle;
}

function isOperationHeader(row: CrudPageDisplayHeaderConfig) {
  return row.key === '__actions';
}

function getRowGroupKey(
  row: CrudPageDisplayFieldConfig,
  view = activeKey.value,
) {
  if (!isGroupableView(view)) return undefined;
  const objectGroupKey = getComplexObjectGroupKey(view, row.key);
  if (objectGroupKey) return objectGroupKey;
  const configuredKey = row.layoutGroup;
  if (row.layoutGroupExcluded === true) return undefined;
  if (configuredKey) {
    return resolveGroups(view).some((group) => group.key === configuredKey)
      ? configuredKey
      : undefined;
  }
  const source = getAllowedFields(view).find((field) => field.key === row.key);
  return source?.layoutGroup &&
    resolveGroups(view).some((group) => group.key === source.layoutGroup)
    ? source.layoutGroup
    : undefined;
}

function getRowGroupsForView(view: View) {
  groupRenderVersion.value;
  const rowsForView = getRowsForView(view);
  if (!isGroupableView(view)) {
    return [{ group: undefined, key: '__all__', order: 0, rows: rowsForView }];
  }

  const sortRows = (items: CrudPageDisplayFieldConfig[]) =>
    [...items].toSorted(
      (left, right) =>
        (left.order ?? Number.MAX_SAFE_INTEGER) -
        (right.order ?? Number.MAX_SAFE_INTEGER),
    );
  // 分组解析在一次渲染内保持复用，避免大字段页面为每个字段重复扫描和排序所有分组。
  const displayGroups = resolveGroups(view);
  const displayGroupKeys = new Set(displayGroups.map((group) => group.key));
  const sourceGroupByKey = new Map(
    getAllowedFields(view).map((field) => [
      field.key,
      getComplexObjectGroupKey(view, field.key) || field.layoutGroup,
    ]),
  );
  const resolveRowGroupKey = (row: CrudPageDisplayFieldConfig) => {
    const objectGroupKey = getComplexObjectGroupKey(view, row.key);
    if (objectGroupKey) return objectGroupKey;
    if (row.layoutGroupExcluded === true) return undefined;
    const groupKey = row.layoutGroup || sourceGroupByKey.get(row.key);
    return groupKey && displayGroupKeys.has(groupKey) ? groupKey : undefined;
  };
  const groups = displayGroups.map((group) => ({
    group,
    key: group.key,
    order: group.order ?? Number.MAX_SAFE_INTEGER,
    rows: sortRows(
      (rowsForView as CrudPageDisplayFieldConfig[]).filter(
        (row) => resolveRowGroupKey(row) === group.key,
      ),
    ),
  }));
  const unassignedRows = sortRows(
    (rowsForView as CrudPageDisplayFieldConfig[]).filter(
      (row) => !resolveRowGroupKey(row),
    ),
  );

  return [
    ...groups,
    {
      group: undefined,
      key: '__unassigned__',
      order: groupedViewHolder(view).unassignedOrder ?? Number.MAX_SAFE_INTEGER,
      rows: unassignedRows,
    },
  ].toSorted((left, right) => left.order - right.order);
}

function getRenderedRowGroups(view: View) {
  let remaining = fieldRenderLimits[view];

  // 首批额度属于当前 Tab，而不是每个分组，防止多分组页面一次性创建成倍的输入控件。
  return getRowGroupsForView(view)
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => matchesFieldSearch(row)),
    }))
    .filter((group) => (!normalizedFieldSearch.value && !submitFilterActive.value) || group.rows.length > 0)
    .map((group) => {
      const rows = group.rows.slice(0, Math.max(remaining, 0));
      remaining -= rows.length;
      return { ...group, rows };
    });
}

function loadMoreFieldRows(event: Event, view: View) {
  if (view === 'list') return;
  const target = event.currentTarget as HTMLElement;
  const isNearBottom =
    target.scrollTop + target.clientHeight >= target.scrollHeight - 160;
  if (!isNearBottom) return;
  const totalRows = filteredRows.value.length;
  if (fieldRenderLimits[view] >= totalRows) return;
  fieldRenderLimits[view] = Math.min(
    fieldRenderLimits[view] + FIELD_RENDER_STEP,
    totalRows,
  );
}

function loadMoreListFields() {
  const totalRows = filteredRows.value.length;
  fieldRenderLimits.list = Math.min(
    fieldRenderLimits.list + FIELD_RENDER_STEP,
    totalRows,
  );
}

const rowGroups = computed(() => getRowGroupsForView(activeKey.value));

function getRowGroupRows(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
) {
  const group = rowGroups.value.find((item) => item.rows.includes(row));
  return group?.rows || [];
}

function assignRowToGroup(row: CrudPageDisplayFieldConfig, value: unknown) {
  if (!isGroupableView(activeKey.value)) return;
  if (getComplexObjectGroupKey(activeKey.value, row.key)) return;
  if (typeof value === 'string' && value.startsWith('complex:')) return;
  const groupKey =
    typeof value === 'string' &&
    orderedActiveGroups.value.some((group) => group.key === value)
      ? value
      : undefined;
  row.layoutGroupExcluded = groupKey === undefined;
  moveDisplayFieldToGroupEnd(
    ensureFields(activeKey.value) as CrudPageDisplayFieldConfig[],
    row,
    groupKey,
  );
  groupRenderVersion.value += 1;
}

function canMoveRow(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
  offset: -1 | 1,
) {
  if (row.key === '__actions') return false;
  const groupRows = getRowGroupRows(row);
  if (groupRows[groupRows.indexOf(row) + offset]?.key === '__actions')
    return false;
  return (
    groupRows.indexOf(row) + offset >= 0 &&
    groupRows.indexOf(row) + offset < groupRows.length
  );
}

function moveRow(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
  offset: -1 | 1,
) {
  if (!canMoveRow(row, offset)) return;
  const groupRows = getRowGroupRows(row);
  const index = groupRows.indexOf(row);
  const target = groupRows[index + offset];
  if (!target) return;
  // 稀疏配置也按当前组内实际顺序调整，避免两个未定义 order 互换后没有效果。
  groupRows.forEach((item, itemIndex) => {
    item.order = itemIndex;
  });
  [row.order, target.order] = [target.order, row.order];
}

function startDrag(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
  event: DragEvent,
) {
  draggedActionKey.value = undefined;
  const target = event.target as HTMLElement | null;
  if (
    dragStartFromInteractiveControl.value ||
    target?.closest(
      'button, input, textarea, select, [contenteditable="true"], [role="combobox"], [role="switch"]',
    )
  ) {
    event.preventDefault();
    return;
  }
  draggedRowIndex.value = rows.value.indexOf(row);
}

function captureDragOrigin(event: PointerEvent) {
  const target = event.target as HTMLElement | null;
  dragStartFromInteractiveControl.value = Boolean(
    target?.closest(
      'button, input, textarea, select, [contenteditable="true"], [role="combobox"], [role="switch"]',
    ),
  );
}

function clearDragOrigin() {
  dragStartFromInteractiveControl.value = false;
  draggedRowIndex.value = undefined;
  draggedActionKey.value = undefined;
}

// 行操作只在自身清单内拖拽，不能混入字段排序；输入控件仍保留原生交互。
function startActionDrag(
  action: CrudPageDisplayActionConfig,
  event: DragEvent,
) {
  draggedRowIndex.value = undefined;
  draggedActionKey.value = undefined;
  const target = event.target as HTMLElement | null;
  if (
    dragStartFromInteractiveControl.value ||
    target?.closest('button, input, textarea, select, [contenteditable="true"]')
  ) {
    event.preventDefault();
    return;
  }
  draggedActionKey.value = action.key;
}

function dropActionAt(target: CrudPageDisplayActionConfig) {
  const source = actionRows.value.find(
    (action) => action.key === draggedActionKey.value,
  );
  clearDragOrigin();
  if (!source || source.key === target.key) return;
  const actions = actionRows.value.filter(
    (action) => action.key !== source.key,
  );
  const targetIndex = actions.findIndex((action) => action.key === target.key);
  if (targetIndex === -1) return;
  actions.splice(targetIndex, 0, source);
  actions.forEach((action, index) => {
    action.order = index;
  });
  draft.value.list!.actions = actions;
}

function dropAt(
  target: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
) {
  const source = rows.value[draggedRowIndex.value ?? -1];
  draggedRowIndex.value = undefined;
  if (
    !source ||
    source === target ||
    source.key === '__actions' ||
    target.key === '__actions'
  )
    return;
  if (
    getRowGroupKey(target as CrudPageDisplayFieldConfig) !==
      getRowGroupKey(source as CrudPageDisplayFieldConfig) &&
    (getComplexObjectGroupKey(activeKey.value, source.key) ||
      getComplexObjectGroupKey(activeKey.value, target.key))
  )
    return;
  if (isGroupableView(activeKey.value)) {
    if (getComplexObjectGroupKey(activeKey.value, source.key)) {
      // 对象字段只允许在本对象内排序。
    } else {
      const groupKey = getRowGroupKey(target as CrudPageDisplayFieldConfig);
      (source as CrudPageDisplayFieldConfig).layoutGroup = groupKey;
      (source as CrudPageDisplayFieldConfig).layoutGroupExcluded =
        groupKey === undefined;
    }
  }
  const groupRows = getRowGroupRows(target);
  const reordered = groupRows.filter((row) => row !== source);
  const targetIndex = reordered.indexOf(target);
  reordered.splice(targetIndex, 0, source);
  reordered.forEach((row, index) => {
    row.order = index;
  });
}

function restoreDevelopmentDefaultGroups(view: GroupView) {
  const defaults = getDevelopmentDefaultGroups(view);
  if (defaults.length === 0) {
    message.warning(`${viewTitle(view)}没有满足条件的开发默认分组。`);
    return;
  }
  const holder = groupedViewHolder(view);
  const defaultKeys = new Set(defaults.map((group) => group.key));
  const fields = ensureFields(view);
  const sourceByKey = new Map(
    getAllowedFields(view).map((field) => [field.key, field]),
  );
  for (const [index, field] of fields.entries()) {
    const source = sourceByKey.get(field.key);
    field.layoutGroup =
      getComplexObjectGroupKey(view, field.key) ||
      (source?.layoutGroup && defaultKeys.has(source.layoutGroup)
        ? source.layoutGroup
        : undefined);
    field.layoutGroupExcluded = false;
    field.order = source?.layoutOrder ?? index;
  }
  draft.value = {
    ...draft.value,
    [view]: {
      ...holder,
      groups: defaults.map(({ developmentDefault, ...group }) => group),
      unassignedOrder:
        Math.max(...defaults.map((group) => group.order ?? -1)) + 1,
    },
  };
  groupRenderVersion.value += 1;
  message.success(`${viewTitle(view)}已恢复开发默认分组，请上传后生效。`);
}

function addGroup() {
  if (!isGroupableView(activeKey.value)) return;
  const view = activeKey.value;
  const holder = groupedViewHolder(view);
  const groups = [...ensureGroups(view)];
  const key = crypto.randomUUID();
  const order =
    Math.max(
      holder.unassignedOrder ?? -1,
      ...groups.map((group) => group.order ?? -1),
    ) + 1;
  groups.push({
    defaultExpandedRows: 'all',
    key,
    order,
    title: `分组 ${groups.length + 1}`,
  });
  draft.value = { ...draft.value, [view]: { ...holder, groups } };
  groupRenderVersion.value += 1;
}

function removeGroup(group: CrudPageDisplayGroupConfig) {
  if (!isGroupableView(activeKey.value)) return;
  if (group.key.startsWith('complex:')) return;
  const view = activeKey.value;
  // 同时解除仅由开发默认值继承的归属，保证移除分组后字段真的回到默认区。
  for (const field of ensureFields(view)) {
    if (getRowGroupKey(field, view) !== group.key) continue;
    field.layoutGroup = undefined;
    field.layoutGroupExcluded = true;
  }
  releaseDisplayGroupFields(ensureFields(view), group.key);
  const holder = groupedViewHolder(view);
  const groups = ensureGroups(view).filter((item) => item !== group);
  draft.value = { ...draft.value, [view]: { ...holder, groups } };
  groupRenderVersion.value += 1;
}

function getRowGroupOrder(rowGroup: {
  group?: CrudPageDisplayGroupConfig;
  key: string;
}) {
  if (rowGroup.group) return rowGroup.group.order ?? Number.MAX_SAFE_INTEGER;
  return (
    groupedViewHolder(activeKey.value as GroupView).unassignedOrder ??
    Number.MAX_SAFE_INTEGER
  );
}

function setRowGroupOrder(
  rowGroup: { group?: CrudPageDisplayGroupConfig; key: string },
  order: number,
) {
  if (rowGroup.group) {
    rowGroup.group.order = order;
    return;
  }
  groupedViewHolder(activeKey.value as GroupView).unassignedOrder = order;
}

function moveRowGroup(
  rowGroup: { group?: CrudPageDisplayGroupConfig; key: string },
  offset: -1 | 1,
) {
  if (!isGroupableView(activeKey.value)) return;
  const index = rowGroups.value.findIndex((item) => item.key === rowGroup.key);
  const target = rowGroups.value[index + offset];
  if (!target) return;
  const order = getRowGroupOrder(rowGroup);
  setRowGroupOrder(rowGroup, getRowGroupOrder(target));
  setRowGroupOrder(target, order);
  groupRenderVersion.value += 1;
}

function canMoveRowGroup(
  rowGroup: { group?: CrudPageDisplayGroupConfig; key: string },
  offset: -1 | 1,
) {
  const index = rowGroups.value.findIndex((item) => item.key === rowGroup.key);
  return index + offset >= 0 && index + offset < rowGroups.value.length;
}

function createVariableGroups(
  kind: 'form' | 'header' | 'row',
): ScriptWorkbenchVariableGroup[] {
  const identity: ScriptWorkbenchVariableGroup[] = [
    {
      label: '用户',
      variables: [
        {
          defaultValue: {},
          label: '当前用户（完整对象）',
          name: 'user',
          type: 'json',
        },
        { label: '用户ID', name: 'user.id' },
        { label: '用户名', name: 'user.username' },
        { label: '登录名', name: 'user.loginName' },
        { label: '姓名', name: 'user.name' },
        { label: '租户ID', name: 'user.tenantId' },
        { label: '组织ID', name: 'user.orgId' },
        { label: '组织类型', name: 'user.orgType' },
        { label: '用户类型', name: 'user.type' },
        {
          defaultValue: [],
          label: '角色列表',
          name: 'user.roles',
          type: 'json',
        },
        {
          defaultValue: [],
          label: '备用角色列表',
          name: 'user.roleList',
          type: 'json',
        },
        {
          defaultValue: false,
          label: '是否超级管理员',
          name: 'user.superAdmin',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否超级管理员（兼容字段）',
          name: 'user.isSuperAdmin',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '超级管理员简写标记',
          name: 'user.sa',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否顶级超级管理员',
          name: 'user.topSuperAdmin',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否顶级超级管理员（兼容字段）',
          name: 'user.isTopSuperAdmin',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '顶级超级管理员简写标记',
          name: 'user.tsa',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否平台用户',
          name: 'user.platformUser',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否平台用户（兼容字段）',
          name: 'user.isPlatformUser',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否平台管理员',
          name: 'user.platformAdmin',
          type: 'boolean',
        },
        {
          defaultValue: false,
          label: '是否平台管理员（兼容字段）',
          name: 'user.isPlatformAdmin',
          type: 'boolean',
        },
      ],
    },
    {
      label: '组织',
      variables: [
        {
          defaultValue: {},
          label: '当前组织（完整对象）',
          name: 'org',
          type: 'json',
        },
        { label: '组织ID', name: 'org.id' },
        { label: '组织名称', name: 'org.name' },
        { label: '组织编码', name: 'org.code' },
        { label: '组织类型', name: 'org.type' },
        { label: '父级组织ID', name: 'org.parentId' },
        { label: '组织路径', name: 'org.path' },
        { label: '组织层级', name: 'org.level', type: 'number' },
        {
          defaultValue: true,
          label: '是否启用',
          name: 'org.enable',
          type: 'boolean',
        },
      ],
    },
    {
      label: '租户',
      variables: [
        {
          defaultValue: {},
          label: '当前租户（完整对象）',
          name: 'tenant',
          type: 'json',
        },
        { label: '租户ID', name: 'tenant.id' },
        { label: '租户编码', name: 'tenant.code' },
        { label: '租户名称', name: 'tenant.name' },
        { label: '租户域名', name: 'tenant.domain' },
        { label: '站点标题', name: 'tenant.title' },
        { label: '站点 Logo', name: 'tenant.logo' },
        { label: '系统名称', name: 'tenant.sysName' },
        { label: '系统 Logo', name: 'tenant.sysLogo' },
        { label: '快捷图标', name: 'tenant.shortcutIcon' },
        { label: '主视觉图', name: 'tenant.mainImg' },
        { label: '标题图', name: 'tenant.titleImg' },
        { label: '技术支持', name: 'tenant.techSupport' },
        { label: '版权信息', name: 'tenant.copyright' },
        {
          defaultValue: {},
          label: '站点信息对象',
          name: 'tenant.siteInfo',
          type: 'json',
        },
        { label: '站点标题（siteInfo）', name: 'tenant.siteInfo.title' },
        { label: '站点 Logo（siteInfo）', name: 'tenant.siteInfo.logo' },
        { label: '主视觉图（siteInfo）', name: 'tenant.siteInfo.mainImg' },
        { label: '快捷图标（siteInfo）', name: 'tenant.siteInfo.shortcutIcon' },
      ],
    },
  ];
  if (kind === 'header') return identity;
  return [
    ...identity,
    {
      label: kind === 'row' ? '当前行数据' : '当前表单数据',
      variables: props.fields.map((field) => ({
        label: field.label || field.key,
        name: `${kind}.${field.key}`,
      })),
    },
  ];
}

function openScript(
  title: string,
  expression: string | undefined,
  groups: ScriptWorkbenchVariableGroup[],
  save: (value: string) => void,
  forListOperation = false,
) {
  listOperationScript.value = forListOperation;
  scriptTitle.value = title;
  scriptText.value = expression || '';
  scriptGroups.value = groups;
  applyScript.value = save;
  scriptOpen.value = true;
}

// 列表操作复用脚本工作台，只在确认应用时更新独立草稿；空表达式等同默认 true。
function editListOperationScript(operation: CrudListOperationCandidate) {
  openScript(
    `${operation.label}显示脚本`,
    draft.value.listOperations?.[operation.key]?.expression || 'true',
    createVariableGroups('header'),
    (value) => {
      draft.value.listOperations = {
        ...draft.value.listOperations,
        [operation.key]: { expression: value.trim() || 'true' },
      };
    },
    true,
  );
}

function editVisibilityScript(row: CrudPageDisplayFieldConfig) {
  row.visibility ||= {};
  openScript(
    '字段显示表达式',
    row.visibility.expression,
    createVariableGroups('form'),
    (value) => {
      row.visibility!.expression = value;
    },
  );
}

function editGroupVisibilityScript(row: CrudPageDisplayGroupConfig) {
  row.visibility ||= {};
  openScript(
    '分组显示表达式',
    row.visibility.expression,
    createVariableGroups('form'),
    (value) => {
      row.visibility!.expression = value;
    },
  );
}

function editHeaderScript(row: CrudPageDisplayHeaderConfig) {
  row.visible ||= { mode: 'script' };
  row.visible.mode = 'script';
  openScript(
    '表头显示表达式',
    row.visible.expression,
    createVariableGroups('header'),
    (value) => {
      row.visible!.expression = value;
    },
  );
}

function editActionScript(row: CrudPageDisplayActionConfig) {
  row.visible ||= { mode: 'script' };
  row.visible.mode = 'script';
  openScript(
    '行操作显示表达式',
    row.visible.expression,
    createVariableGroups('row'),
    (value) => {
      row.visible!.expression = value;
    },
  );
}

function editActionValueScript(row: CrudPageDisplayActionConfig) {
  row.valueDisplay ||= { mode: 'script' };
  row.valueDisplay.mode = 'script';
  openScript(
    '按钮名称值展示脚本',
    row.valueDisplay.expression,
    createVariableGroups('row'),
    (value) => {
      row.valueDisplay!.expression = value;
    },
  );
}

function editCellScript(row: CrudPageDisplayHeaderConfig) {
  row.valueDisplay ||= { mode: 'script' };
  row.valueDisplay.mode = 'script';
  openScript(
    '单元格值表达式',
    row.valueDisplay.expression,
    createVariableGroups('row'),
    (value) => {
      row.valueDisplay!.expression = value;
    },
  );
}

function getScriptButtonLabel(expression: string | undefined) {
  return expression?.trim() ? '编辑脚本' : '添加脚本';
}

function getScriptButtonIcon(expression: string | undefined) {
  return expression?.trim() ? 'lucide:pencil' : 'lucide:plus';
}

function ensureDefaultValue(row: CrudPageDisplayFieldConfig) {
  return (row.defaultValue ||= {});
}

function getDependencyKeys(row: CrudPageDisplayFieldConfig) {
  return row.visibility?.dependsOn?.fieldKeys || emptyFieldKeys;
}

function setDependencyKeys(row: CrudPageDisplayFieldConfig, value: string[]) {
  row.visibility ||= {};
  row.visibility.dependsOn ||= { fieldKeys: [] };
  row.visibility.dependsOn.fieldKeys = value;
}

function getExclusiveKeys(row: CrudPageDisplayFieldConfig) {
  return row.visibility?.exclusiveWith?.fieldKeys || emptyFieldKeys;
}

function setExclusiveKeys(row: CrudPageDisplayFieldConfig, value: string[]) {
  row.visibility ||= {};
  row.visibility.exclusiveWith ||= { fieldKeys: [] };
  row.visibility.exclusiveWith.fieldKeys = value;
}

function previewLabel(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
) {
  if (activeKey.value === 'list') {
    const header = row as CrudPageDisplayHeaderConfig;
    return header.title || header.label || header.key;
  }
  return row.label || getSourceFieldTitle(row.key);
}

// 选项与空选择使用稳定引用，避免无实际变化时反复触发选择器的深层更新。
const emptyFieldKeys: string[] = [];
const defaultInputDisplayOptions = [{ label: '默认', value: 'default' }];
const inlineInputDisplayOptions = [
  ...defaultInputDisplayOptions,
  { label: '平铺选项', value: 'inline-options' },
];

function getInputDisplayOptions(row: CrudPageDisplayFieldConfig) {
  const field = props.fields.find((item) => item.key === row.key);
  return field && supportsInlineChoiceOptions(field)
    ? inlineInputDisplayOptions
    : defaultInputDisplayOptions;
}

function viewTitle(view: View) {
  if (view === 'list') return '展示列表';
  return view === 'query'
    ? '查询表单'
    : view === 'create'
      ? '新增表单'
      : view === 'edit'
        ? '编辑表单'
        : '详情表单';
}

function validateExpression(expression: string | undefined, label: string) {
  const source = expression?.trim();
  if (!source) return undefined;
  try {
    new Function(`return (${source});`);
  } catch {
    return `${label}语法无效，请在脚本工作台修正后上传。`;
  }
  return undefined;
}

function validateView(view: Exclude<View, 'list'>) {
  const fields = ensureFields(view);
  const groups = ensureGroups(view);
  if (view === 'detail' && fields.length === 0) {
    return '详情表单没有可配置字段，不能上传空详情配置。';
  }
  const form = view === 'query' ? undefined : formHolder(view);
  for (const [label, value] of [
    ['弹窗最大宽度', form?.modalMaxWidth],
    ['弹窗最大高度', form?.modalMaxHeight],
  ] as const) {
    if (value?.trim() && !modalInput(value)) {
      return `${viewTitle(view)}${label}格式无效，请输入正数（默认 rem）或 60rem、80vw、70vh、100% 等长度。`;
    }
  }
  const groupKeys = new Set<string>();
  for (const group of groups) {
    const key = group.key?.trim();
    if (!key) return `${viewTitle(view)}存在空分组标识。`;
    if (groupKeys.has(key)) return `${viewTitle(view)}的分组标识“${key}”重复。`;
    groupKeys.add(key);
    const expressionError = validateExpression(
      group.visibility?.expression,
      `分组“${group.title || key}”展示脚本`,
    );
    if (expressionError) return expressionError;
  }
  const fieldKeys = new Set(fields.map((field) => field.key));
  const titles = new Map<string, boolean>();
  const sourceByKey = new Map(
    getAllowedFields(view).map((field) => [field.key, field]),
  );
  for (const field of fields) {
    const requiredError = requiredSubmitModeError(sourceByKey.get(field.key), field, view, viewDefaultState(view));
    if (requiredError) return `${viewTitle(view)}字段“${sourceByKey.get(field.key)?.label || field.key}”：${requiredError}`;
    // 开发默认字段可能同名，不能阻止无关配置上传；自定义别名新增冲突仍需拒绝。
    const sourceTitle = sourceByKey.get(field.key)?.label?.trim() || field.key;
    const title = field.label?.trim() || sourceTitle;
    const customTitle = title !== sourceTitle;
    if (titles.has(title) && (customTitle || titles.get(title))) {
      return `${viewTitle(view)}存在重复标题“${title}”，请调整标题别名。`;
    }
    titles.set(title, customTitle);
    if (field.layoutGroup && !groupKeys.has(field.layoutGroup)) {
      return `${viewTitle(view)}字段“${field.label || field.key}”引用了不存在的分组“${field.layoutGroup}”。`;
    }
    const references = [
      ...(field.visibility?.dependsOn?.fieldKeys || []),
      ...(field.visibility?.exclusiveWith?.fieldKeys || []),
    ];
    for (const key of references) {
      if (key === field.key)
        return `${viewTitle(view)}字段“${field.label || field.key}”不能引用自身。`;
      if (!fieldKeys.has(key))
        return `${viewTitle(view)}字段“${field.label || field.key}”引用了不存在的字段“${key}”。`;
    }
    const expressionError = validateExpression(
      field.visibility?.expression,
      `字段“${field.label || field.key}”展示脚本`,
    );
    if (expressionError) return expressionError;
  }
  const cycle = findDisplayRuleCycle(fields);
  if (cycle)
    return `${viewTitle(view)}存在展示规则循环：${cycle.join(' → ')}，请调整依赖或互斥项后上传。`;
  return undefined;
}

function validateDisplayConfig(): undefined | { message: string; view: View } {
  ensureHeaders();
  for (const view of ['query', 'create', 'edit', 'detail'] as const) {
    const error = validateView(view);
    if (error) return { message: error, view };
  }
  const list = draft.value.list;
  if (list?.defaultMinColumnWidth && list.defaultMaxColumnWidth &&
      list.defaultMinColumnWidth > list.defaultMaxColumnWidth) {
    return { message: '默认最小列宽不能超过默认最大列宽。', view: 'list' };
  }
  for (const item of [...(list?.headers || []), ...(list?.actions || [])]) {
    if (item.minWidth && item.maxWidth && item.maxWidth > 0 && item.minWidth > item.maxWidth) {
      return { message: `${item.label || item.key}的最小宽度不能超过最大宽度。`, view: 'list' };
    }
  }
  const titles = new Set<string>();
  for (const header of draft.value.list?.headers || []) {
    const title = header.title?.trim() || header.label?.trim() || header.key;
    if (header.visible?.mode !== 'hidden' && titles.has(title)) {
      return {
        message: `展示列表存在重复标题“${title}”，请调整标题别名。`,
        view: 'list',
      };
    }
    if (header.visible?.mode !== 'hidden') titles.add(title);
    if (header.virtual === true && !/^[A-Z][\w.-]{0,127}$/i.test(header.key)) {
      return { message: `虚拟字段“${title}”的字段编码无效。`, view: 'list' };
    }
    if (
      header.virtual === true &&
      props.fields.some((field) => field.key === header.key)
    ) {
      return {
        message: `虚拟字段“${title}”的字段编码与真实字段冲突。`,
        view: 'list',
      };
    }
    if (
      header.virtual === true &&
      (draft.value.list?.headers || []).some(
        (item) => item !== header && item.key === header.key,
      )
    ) {
      return { message: `虚拟字段“${title}”的字段编码重复。`, view: 'list' };
    }
    if (
      header.virtual &&
      header.sortable &&
      !props.sortTargets?.some((target) => target.value === header.sortField)
    ) {
      return {
        message: `请为虚拟字段“${title}”选择有效的排序字段。`,
        view: 'list',
      };
    }

    if (header.virtual === true && !header.valueDisplay?.expression?.trim()) {
      return {
        message: `虚拟字段“${title}”必须填写值展示脚本。`,
        view: 'list',
      };
    }
    const visibleError = validateExpression(
      header.visible?.expression,
      `列表列“${title}”显示脚本`,
    );
    if (visibleError) return { message: visibleError, view: 'list' };
    const valueError = validateExpression(
      header.valueDisplay?.expression,
      `列表列“${header.title || header.label || header.key}”值展示脚本`,
    );
    if (valueError) return { message: valueError, view: 'list' };
  }
  return undefined;
}

const uploadTooltip = computed(() => {
  const counts = { disabled: 0, hidden: 0, omitted: 0 };
  for (const view of ['query', 'create', 'edit', 'detail'] as const) {
    for (const field of draft.value[view]?.fields || []) {
      const mode = getDisplaySubmitMode(field);
      if (mode === 'disabled-submit') counts.disabled += 1;
      if (mode === 'hidden-submit') counts.hidden += 1;
      if (mode === 'hidden-omit') counts.omitted += 1;
    }
  }
  const scopeText = [
    scope.value.tenantId ? '指定租户' : '任意租户',
    scope.value.domain ? '指定站点' : '任意站点',
  ].join('、');
  return `上传到${scopeText}。字段状态：隐藏提交 ${counts.hidden}、置灰提交 ${counts.disabled}、不提交 ${counts.omitted}；上传前会校验尺寸、分组、引用和脚本。`;
});

function applyDraft(preview = false, agentSave?: SettingsAgentContext['save']) {
  closePromptOpen.value = false;
  for (const [key, operation] of Object.entries(
    draft.value.listOperations || {},
  )) {
    const error = validateExpression(
      operation.expression,
      `列表操作“${key}”显示脚本`,
    );
    if (error) {
      activeKey.value = 'list';
      message.error(error);
      return;
    }
  }
  const validationError = validateDisplayConfig();
  if (validationError) {
    activeKey.value = validationError.view;
    message.error(validationError.message);
    return;
  }
  for (const view of ['create','edit','detail'] as const) {
    const form = formHolder(view);
    form.modalMaxWidth = modalInput(form.modalMaxWidth);
    form.modalMaxHeight = modalInput(form.modalMaxHeight);
  }
  if (preview) {
    emit('preview', clone(draft.value));
    return;
  }
  pendingUpload = currentSnapshot();
  const payload = {
    config: clone(draft.value),
    ...buildDisplayOverrides(),
    scope: { ...scope.value },
  };
  if (agentSave) return agentSave(payload);
  emit('save', payload);
}

const forkList = ref<Array<Record<string, any>>>([]);
const forkBusy = ref(false);
const forkPathName = ref('');
const forkMenuName = ref('');
const forkBaseId = ref('');
const forkBaseCandidates = ref<Array<Record<string, any>>>([]);
const forkSource = ref<Record<string, any> | null>(null);
async function loadForkList() {
  if (!props.menuId) return;
  try {
    const response: any = await requestClient.get('/Menu/list', {
      params: { pageIndex: 1, pageSize: 500 },
    });
    forkList.value = Array.isArray(response?.items)
      ? response.items
      : Array.isArray(response)
        ? response
        : [];
  } catch {
    forkList.value = [];
  }
}
function baseCandidateLabel(item: Record<string, any>) {
  const scope = [
    item.tenantId ? `租户 ${item.tenantId}` : '',
    item.domain ? `站点 ${item.domain}` : '',
    item.userType ? `用户类型 ${item.userType}` : '',
    item.userCategory ? `用户类别 ${item.userCategory}` : '',
    item.orgCategory ? `组织类别 ${item.orgCategory}` : '',
    item.orgType ? `组织类型 ${item.orgType}` : '',
  ].filter(Boolean).join('，');
  const title = `${item.name || '页面展示设置'}${item.id ? ` · ${item.id}` : ''}`;
  return `${title}${scope ? `（${scope}）` : ''}`;
}
async function loadBaseCandidates(code: string) {
  try {
    const response: any = await requestClient.get('/UiSetting/list', {
      params: { code, pageIndex: 1, pageSize: 500, type: 'PageDisplay' },
    });
    forkBaseCandidates.value = Array.isArray(response?.items)
      ? response.items
      : Array.isArray(response)
        ? response
        : [];
  } catch {
    forkBaseCandidates.value = [];
  }
}
async function openSaveAsNewPage() {
  const menuId = String(props.menuId || '');
  if (!menuId) return message.warning('当前页面未关联菜单，不能另存为新页面');
  forkBusy.value = true;
  try {
    const baseCode = String(props.displayBaseSettingCode || props.code || '').trim();
    if (!baseCode) throw new Error('当前页面没有可用的原始页面路径');
    const source: any = await requestClient.get('/Menu/retrieve', { params: { id: menuId } });
    await Promise.all([loadForkList(), loadBaseCandidates(baseCode)]);
    forkSource.value = source;
    forkMenuName.value = String(source.label || source.pageTitle || source.name || '');
    forkPathName.value = '';
    const currentBaseId = String(source.displayBaseSettingId || '');
    forkBaseId.value = forkBaseCandidates.value.some((item) => String(item.id) === currentBaseId)
      ? currentBaseId
      : '';
    const prefix = baseCode.replace(/\/+$/, '');
    Modal.confirm({
      title: '另存为新页面',
      width: 'min(40rem, 95vw)',
      content: h('div', { class: 'grid gap-3' }, [
        h('div', { class: 'text-sm text-muted-foreground' }, '选择新页面的基础配置。可以选择一条，也可以不使用基础配置（按开发默认）。'),
        h(Select, {
          ...selectViewport.select,
          allowClear: true,
          class: 'w-full',
          filterOption: filterCrudLocalSelectOption,
          options: forkBaseCandidates.value.map((item) => ({ label: baseCandidateLabel(item), value: String(item.id) })),
          placeholder: forkBaseCandidates.value.length ? '不使用基础配置（按开发默认）' : '没有可选基础配置，将按开发默认',
          showSearch: true,
          value: forkBaseId.value || undefined,
          'onUpdate:value': (value: any) => { forkBaseId.value = String(value || ''); },
        }),
        h('div', { class: 'text-sm text-muted-foreground' }, `路径前缀：${prefix}_`),
        h(Input, { value: forkMenuName.value, 'onUpdate:value': (value: any) => { forkMenuName.value = String(value || ''); }, placeholder: '菜单名称（显示在菜单中）' }),
        h(Input, { value: forkPathName.value, 'onUpdate:value': (value: any) => { forkPathName.value = String(value || ''); }, placeholder: '英文路径短名，例如 sales_lite' }),
        h('div', { class: 'text-sm text-muted-foreground' }, '将自动保存当前页面相对所选基础配置的全部覆盖和新增项，并沿用当前菜单的上级、访问授权和操作按钮。'),
      ]),
      async onOk() {
        if (!forkSource.value) throw new Error('未取得当前菜单信息');
        const menuName = forkMenuName.value.trim();
        if (!menuName) throw new Error('请输入菜单名称');
        const shortName = forkPathName.value.trim();
        if (!/^[A-Za-z0-9_-]+$/.test(shortName)) throw new Error('路径名只能填写英文字母、数字、下划线和连字符');
        const path = `${prefix}_${shortName}`;
        await loadForkList();
        if (forkList.value.some((item) => String(item.path) === path)) throw new Error('入口路径已存在，请更换路径名');
        const baseId = forkBaseId.value.trim();
        let baseStored: Record<string, any> | undefined;
        if (baseId) {
          const basePayload: any = await requestClient.get('/UiSetting/use/base', { params: { id: baseId } });
          baseStored = basePayload?.valueContent?.pageDisplay;
        }
        const developer = buildDeveloperDefaultDraft();
        const baseline = mergeDisplaySettings(developer, baseStored ? readDisplayRem(baseStored) : undefined);
        const displaySettings = saveDisplayRem(diffDisplaySettings(baseline, draft.value) ?? {});
        const {
          id: _id, createTime: _createTime, lastUpdateTime: _lastUpdateTime,
          optimisticLock: _optimisticLock, children: _children, parent: _parent,
          displaySettings: _displaySettings, displayBaseSettingId: _displayBaseSettingId,
          ...sourceFields
        } = forkSource.value || {};
        await requestClient.post('/Menu/create', {
          ...sourceFields,
          displayBaseSettingId: baseId || null,
          displaySettings,
          label: menuName,
          name: toPathRouteName(path),
          path,
        });
        try { await requestClient.get('/Menu/clearCache'); } catch { /* 新窗口仍按正常登录获取菜单 */ }
        const router = (getCurrentInstance()?.appContext.config.globalProperties as any)?.$router;
        const href = router?.resolve?.(path)?.href || path;
        Modal.confirm({
          title: '新页面已创建',
          width: 'min(32rem, 95vw)',
          content: `页面路径：${path}`,
          okText: '打开新页面',
          cancelText: '留在此页',
          onOk() { window.open(href, '_blank', 'noopener,noreferrer'); },
        });
      },
    });
  } catch (error: any) {
    message.error(error?.message || '无法打开另存为新页面');
  } finally {
    forkBusy.value = false;
  }
}
type SelectedKind = 'action' | 'field' | 'group';
const selectedItem = ref<{ key: string; kind: SelectedKind }>();

// 选择状态只保存稳定键；右侧直接引用第二版草稿，不复制或覆盖其它字段的编辑值。
const selectedEntry = computed(() => {
  const selection = selectedItem.value;
  if (selection?.kind === 'group') {
    const group = activeGroups.value.find((item) => item.key === selection.key);
    if (group) return { item: group, kind: 'group' as const };
  }
  if (selection?.kind === 'action') {
    const action = filteredActionRows.value.find(
      (item) => item.key === selection.key,
    );
    if (action) return { item: action, kind: 'action' as const };
  }
  const field =
    filteredRows.value.find(
      (item) => selection?.kind === 'field' && item.key === selection.key,
    ) || filteredRows.value[0];
  if (field) return { item: field, kind: 'field' as const };
  const action = filteredActionRows.value[0];
  return action ? { item: action, kind: 'action' as const } : undefined;
});
const selectedSourceField = computed(() => {
  const key = selectedEntry.value?.item.key;
  return (activeKey.value === 'list' ? props.fields : getAllowedFields(activeKey.value)).find((field) => field.key === key);
});
const selectedTitle = computed(() => {
  const entry = selectedEntry.value;
  if (!entry) return '';
  if (entry.kind === 'group')
    return (entry.item as CrudPageDisplayGroupConfig).title || entry.item.key;
  if (entry.kind === 'action')
    return (entry.item as CrudPageDisplayActionConfig).label;
  return (
    selectedSourceField.value?.label || getSourceFieldTitle(entry.item.key)
  );
});

// 左侧完整清单只渲染轻量元素；搜索不改变底层分组对象或排序依据。
const visibleRowGroups = computed(() =>
  rowGroups.value
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => matchesFieldSearch(row)),
    }))
    .filter((group) => (!normalizedFieldSearch.value && !submitFilterActive.value) || group.rows.length > 0),
);

function selectItem(kind: SelectedKind, key: string) {
  selectedItem.value = { kind, key };
}
function patchSelectedItem(patch: Record<string, unknown>) {
  const selected = selectedEntry.value;
  if (!selected) return false;
  if ('visibleForPlatformUser' in patch && platformOnly(selected.item.key)) return false;
  if (patch.required === false && (activeKey.value === 'create' || activeKey.value === 'edit') && isSourceFieldRequired(selected.item.key, activeKey.value)) return false;
  if (selected.kind === 'field' && (activeKey.value === 'create' || activeKey.value === 'edit')) {
    const error = requiredSubmitModeError(selectedSourceField.value, { ...selected.item, ...patch }, activeKey.value, viewDefaultState(activeKey.value));
    if (error && ['hidden', 'disabled', 'submitWhenHidden', 'defaultValue'].some(key => key in patch)) { message.warning(error); return false; }
  }
  Object.assign(selected.item, patch);
  return true;
}
function removeGroupFromList(group: CrudPageDisplayGroupConfig) {
  const view = activeKey.value;
  if (!isGroupableView(view)) return;
  if (group.key.startsWith('complex:')) return;

  // 删除前只展示确认，不提前移动字段；确认时再次核对视图和分组，避免操作到过期对象。
  Modal.confirm({
    width: '26rem',
    title: `确认删除分组“${group.title || group.key}”？`,
    content: '组内字段将移至“不分组”，不会删除字段。修改在上传当前配置后生效。',
    okText: '删除分组',
    cancelText: '取消',
    okType: 'danger',
    maskClosable: false,
    onOk: () => {
      if (!props.open || activeKey.value !== view) return;
      const target = ensureGroups(view).find((item) => item.key === group.key);
      if (!target) return;
      removeGroup(target);
      if (
        selectedItem.value?.kind === 'group' &&
        selectedItem.value.key === target.key
      ) {
        selectedItem.value = undefined;
      }
    },
  });
}
function getRowAlias(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
) {
  return activeKey.value === 'list'
    ? (row as CrudPageDisplayHeaderConfig).title
    : row.label;
}

function isConfiguredVisible(
  item:
    | CrudPageDisplayActionConfig
    | CrudPageDisplayFieldConfig
    | CrudPageDisplayHeaderConfig,
  view: View,
) {
  if ((view === 'create' || view === 'edit')) {
    const source = getAllowedFields(view).find(field => field.key === item.key);
    if (source && requiredSubmitHidden(source, item as CrudPageDisplayFieldConfig, view)) return false;
  }
  // 这里只反映配置开关，不执行角色或脚本判断；左侧标记不承担状态修改职责。
  return view === 'list'
    ? (item as CrudPageDisplayHeaderConfig).visible?.mode !== 'hidden'
    : (item as CrudPageDisplayFieldConfig).hidden !== true;
}

function visibilityBadgeClass(visible: boolean) {
  return visible
    ? 'border-success/30 bg-success/5 text-success'
    : 'border-border bg-muted text-muted-foreground';
}

function updateListVisibility(
  item: CrudPageDisplayActionConfig | CrudPageDisplayHeaderConfig,
  checked: boolean,
) {
  // 列表有独立状态列，直接修改当前行草稿；保留脚本和其它条件，仍由上传统一保存。
  item.visible = { ...item.visible, mode: checked ? 'always' : 'hidden' };
}
function updateRowAlias(
  row: CrudPageDisplayFieldConfig | CrudPageDisplayHeaderConfig,
  event: Event,
) {
  const value = (event.target as HTMLInputElement).value;
  Object.assign(
    row,
    activeKey.value === 'list' ? { title: value } : { label: value },
  );
}
function requestSelectedScript(
  kind:
    | 'actionValue'
    | 'actionVisibility'
    | 'fieldVisibility'
    | 'groupVisibility'
    | 'headerValue'
    | 'headerVisibility',
) {
  const item = selectedEntry.value?.item;
  if (!item) return;
  // 脚本依旧通过既有工作台与验证路径，只为当前选中项打开编辑。
  switch (kind) {
    case 'actionValue': {
      editActionValueScript(item as CrudPageDisplayActionConfig);
      break;
    }
    case 'fieldVisibility': {
      editVisibilityScript(item as CrudPageDisplayFieldConfig);
      break;
    }
    case 'groupVisibility': {
      editGroupVisibilityScript(item as CrudPageDisplayGroupConfig);
      break;
    }
    case 'headerValue': {
      editCellScript(item as CrudPageDisplayHeaderConfig);
      break;
    }
    case 'headerVisibility': {
      editHeaderScript(item as CrudPageDisplayHeaderConfig);
      break;
    }
    default: {
      editActionScript(item as CrudPageDisplayActionConfig);
    }
  }
}
watch(activeKey, () => {
  selectedItem.value = undefined;
});

// 服务端配置和本地开发默认值都先经过同一补齐过程，再建立关闭比较基准。
function initializeDraftFromProps() {
  pendingUpload = '';
  draft.value = resolveCrudPageDisplayDefaults(clone(props.modelValue), undefined, 'rem');
  scope.value = normalizeScope(props.initialScope);
  for (const view of ['query', 'create', 'edit', 'detail'] as const) {
    ensureFields(view);
    ensureGroups(view);
  }
  ensureHeaders();
  ensureActions();
  initialSnapshot.value = currentSnapshot();
}

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return;
    }
    // 从内存预览返回时复用当前草稿、选择和原始比较基线。
    if (props.previewing) return;
    resetFieldRenderLimits();
    for (const view of Object.keys(fieldSearchKeywords) as View[]) {
      fieldSearchKeywords[view] = '';
    }
    initializeDraftFromProps();
    void loadScopeOptions();
    void loadRoleVisibilityOptions();
    selectedItem.value = undefined;
    previewExpanded.value = false;
    void refreshPreviewOverflow();
  },
  { immediate: true },
);

watch(
  () => props.scopeLoadVersion,
  () => {
    if (!props.open) return;
    // 加载完成时以记录范围整体替换当前表单，空字段同时清除旧值。
    scope.value = normalizeScope(props.initialScope);
    void loadScopeOptions();
  },
);

watch(
  () => [props.modelValue, props.initialScope] as const,
  ([modelValue]) => {
    if (!props.open) return;
    // 上传期间继续编辑，回显只能更新已上传基线，不能覆盖后续输入。
    if (pendingUpload && pendingUpload === stringifyCrudDisplaySnapshot({
      config: modelValue, scope: normalizeScope(props.initialScope),
    })) {
      initialSnapshot.value = pendingUpload;
      pendingUpload = '';
      return;
    }
    if (initialSnapshot.value === currentSnapshot()) {
      initializeDraftFromProps();
    } else if (
      stringifyCrudDisplaySnapshot(modelValue) === stringifyCrudDisplaySnapshot(draft.value) &&
      stringifyCrudDisplaySnapshot(normalizeScope(props.initialScope)) ===
        stringifyCrudDisplaySnapshot(normalizeScope(scope.value))
    ) {
      initialSnapshot.value = currentSnapshot();
    }
  },
  { deep: true },
);

watch([activeKey, previewSignature], () => {
  if (!props.open) return;
  previewExpanded.value = false;
  void refreshPreviewOverflow();
});

watch(activeKey, () => {
  // 更新活动视图前恢复滚动起点，沿用原先重建容器时的行为，避免旧滚动位置触发批量加载。
  if (fieldScrollRef.value) fieldScrollRef.value.scrollTop = 0;
});

watch(normalizedFieldSearch, () => {
  // 搜索先覆盖全部候选，再从结果首批展示；清空后不会遗留旧滚动位置或加载额度。
  fieldRenderLimits[activeKey.value] = INITIAL_FIELD_RENDER_LIMIT;
  if (fieldScrollRef.value) fieldScrollRef.value.scrollTop = 0;
});

// 设置动作复用统一助手通道；模型只能修改已有草稿，不能提供请求地址或执行函数。
const agentSettingsResult = ref('尚未上传；当前为配置草稿');
const agentUploadUncertain = ref(false);
function settingsHasModal() {
  return (
    typeof document !== 'undefined' &&
    [...document.querySelectorAll<HTMLElement>('.ant-modal-wrap')].some(
      (el) =>
        el.getClientRects().length > 0 &&
        getComputedStyle(el).display !== 'none' &&
        getComputedStyle(el).visibility !== 'hidden',
    )
  );
}
function guardSettingsAgent(check?: () => void) {
  check?.();
  if (
    !props.open ||
    props.saving ||
    !props.agentContext?.authorized() ||
    closePromptOpen.value ||
    scriptOpen.value ||
    settingsHasModal()
  )
    throw new AgentPlanError('页面配置授权或前台上下文已变化，请重新观察');
}
function safeSelectedSettings() {
  const selected = selectedEntry.value;
  if (!selected) return undefined;
  const item = JSON.parse(JSON.stringify(selected.item)) as Record<string, any>;
  if ('defaultValue' in item) {
    const source = selectedSourceField.value;
    const value = item.defaultValue?.value;
    if (
      !source ||
      !publicField(source) ||
      (value != null && safeFieldSummary(source, value) === undefined)
    )
      item.defaultValue = { configured: value !== undefined };
  }
  // 已保存脚本可能包含敏感常量，摘要只说明有无脚本，不把全文提供给模型。
  const scrub = (value: any): any => {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(scrub);
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        key === 'expression' ? (child ? '已配置表达式' : '') : scrub(child),
      ]),
    );
  };
  return scrub(item);
}
function settingsAgentActions(): PageOperation[] {
  const context = props.agentContext!;
  const selected = selectedEntry.value;
  const change = (
    label: string,
    format: string,
    run: (value: string) => void,
    confirm = false,
  ): PageOperation => ({
    key: label,
    label,
    target: '页面展示设置 · ' + viewTitle(activeKey.value),
    kind: '输入',
    readOnly: !confirm,
    format,
    run: (value, check) => {
      guardSettingsAgent(check);
      run(value || '');
      agentSettingsResult.value = '已修改配置草稿，尚未上传';
    },
  });
  const actions: PageOperation[] = [
    {
      key: 'settings:view',
      label: '选择配置视图',
      kind: '选择',
      readOnly: true,
      options: ['查询表单', '新增表单', '编辑表单', '详情表单', '展示列表'],
      display: viewTitle(activeKey.value),
      run: (value, check) => {
        guardSettingsAgent(check);
        const view = (
          ['query', 'create', 'edit', 'detail', 'list'] as View[]
        ).find((view) => viewTitle(view) === value);
        if (!view) throw new AgentPlanError('请选择已列出的配置视图');
        activeKey.value = view;
      },
    },
    change('搜索配置字段', '名称、编码或别名；空字符串清除', (value) => {
      fieldSearchKeywords[activeKey.value] = value;
    }),
  ];
  const choices = [
    ...rows.value.map((row) => ({
      label: getSourceFieldTitle(row.key) + ' [' + row.key + ']',
      key: row.key,
      kind: 'field' as SelectedKind,
    })),
    ...(activeKey.value === 'list' ? actionRows.value : []).map((row) => ({
      label: '操作 ' + row.label + ' [' + row.key + ']',
      key: row.key,
      kind: 'action' as SelectedKind,
    })),
    ...(activeKey.value === 'list'
      ? []
      : ensureGroups(activeKey.value as GroupView).map((group) => ({
          label: '分组 ' + (group.title || group.key) + ' [' + group.key + ']',
          key: group.key,
          kind: 'group' as SelectedKind,
        }))),
  ];
  actions.push({
    key: 'settings:select',
    label: '选择配置字段或分组',
    kind: '选择',
    readOnly: true,
    options: choices.map((item) => item.label),
    run: (value, check) => {
      guardSettingsAgent(check);
      const item = choices.find((item) => item.label === value);
      if (!item) throw new AgentPlanError('目标不在当前配置候选中');
      fieldSearchKeywords[activeKey.value] = '';
      submitModeFilters[activeKey.value] = 'all';
      selectItem(item.kind, item.key);
    },
  });
  if (selected) {
    const kind: SettingsPatchKind =
      selected.kind === 'field' && activeKey.value === 'list'
        ? 'column'
        : selected.kind;
    const format =
      kind === 'field'
        ? 'JSON局部补丁：label别名、placeholder占位符、rangeStartPlaceholder/rangeEndPlaceholder范围提示、emptyQueryLabel全部选项标题、defaultValue原类型值、forceUpdate(null继承/true/false，仅编辑)、order顺序、layoutGroup分组键、inputDisplay、visibleForPlatformUser、visibleRoleCodes数组、visibility依赖/互斥。不能取消接口必填；提交方式用单独选项。'
        : kind === 'group'
          ? 'JSON局部补丁：title、order、displayStyle(divider/card/border)、defaultExpanded、defaultExpandedRows(1..10/all)、showSubmitCheckbox、visibleRoleCodes、visibility'
          : 'JSON局部补丁：title、order、width/minWidth/maxWidth(数字rem或auto)、overflowStrategy、visible(mode:always/hidden/script)、valueDisplay、visibleRoleCodes；列另可设taggingDisplay(default/on)、fixed、sortable、sortField、wrapLines';
    actions.push(
      change(
        '修改当前配置项',
        format,
        (value) => {
          const patch = parseSettingsPatch(kind, value);
          if (['visibility', 'visible', 'valueDisplay'].some(key => patch[key] && typeof patch[key] === 'object' && 'expression' in (patch[key] as object))) throw new AgentPlanError('表达式请使用修改配置表达式入口，需单独核对确认');
          if (kind === 'field') {
            if ('forceUpdate' in patch && activeKey.value !== 'edit')
              throw new AgentPlanError('字段强制更新仅在编辑表单配置');
            if ('hidden' in patch && activeKey.value !== 'detail')
              throw new AgentPlanError('请使用设置字段提交方式');
            if ('defaultValue' in patch) {
              const source = selectedSourceField.value;
              if (!source || !publicField(source))
                throw new AgentPlanError('受保护字段默认值请在原界面维护，不向模型暴露');
              patch.defaultValue = {
                ...(selected.item as CrudPageDisplayFieldConfig).defaultValue,
                value: patch.defaultValue,
              };
            }
          }
          if (kind === 'field' && 'layoutGroup' in patch) {
            if (
              activeKey.value === 'list' ||
              getComplexObjectGroupKey(activeKey.value, selected.item.key)
            )
              throw new AgentPlanError('当前字段分组由开发契约固定');
            if (
              patch.layoutGroup !== undefined &&
              !ensureGroups(activeKey.value).some(
                (group) => group.key === patch.layoutGroup,
              )
            )
              throw new AgentPlanError('分组不在当前视图中，请先添加或选择已有分组');
            patch.layoutGroupExcluded = patch.layoutGroup === undefined;
          }
          for (const key of ['visibility', 'visible', 'valueDisplay']) {
            if (patch[key] && typeof patch[key] === 'object')
              patch[key] = {
                ...(selected.item as any)[key],
                ...(patch[key] as object),
              };
          }
          if (!patchSelectedItem(patch))
            throw new AgentPlanError(
              '配置修改不满足字段约束，请检查接口必填、默认值和平台限制',
            );
        },
        false,
      ),
    );
    actions.push(change('修改配置表达式', 'JSON补丁：字段/分组使用visibility.expression；列表列/操作使用visible或valueDisplay，mode为script且expression为表达式。仅修改当前配置对象，需确认，不运行在线测试。', value => {
      const patch = parseSettingsPatch(kind, value);
      const allowedKeys = kind === 'field' || kind === 'group' ? ['visibility'] : ['visible', 'valueDisplay'];
      if (Object.keys(patch).some(key => !allowedKeys.includes(key))) throw new AgentPlanError('表达式入口只能修改显示或值表达式');
      for (const [key, nested] of Object.entries(patch)) {
        const expression = (nested as { expression?: string }).expression;
        if (typeof expression !== 'string') throw new AgentPlanError('请明确提供expression字符串，清空使用空字符串');
        const error = validateExpression(expression, '配置表达式'); if (error) throw new AgentPlanError(error);
        patch[key] = { ...(selected.item as any)[key], ...(nested as object) };
      }
      if (!patchSelectedItem(patch)) throw new AgentPlanError('当前配置对象不可修改表达式');
    }, true));
    if (
      selected.kind === 'field' &&
      ['query', 'create', 'edit'].includes(activeKey.value)
    ) {
      const field = selected.item as CrudPageDisplayFieldConfig;
      const modes = displaySubmitFilters.filter(
        (item) =>
          item.value !== 'all' &&
          !requiredSubmitModeError(
            selectedSourceField.value,
            field,
            activeKey.value,
            viewDefaultState(activeKey.value as Exclude<View, 'list'>),
            item.value as import('./crud-page-display').CrudDisplaySubmitMode,
          ),
      );
      actions.push({
        key: 'settings:submit-mode',
        label: '设置字段提交方式',
        target: selectedTitle.value,
        kind: '选择',
        readOnly: true,
        options: modes.map((item) => item.label),
        display: displaySubmitFilters.find(
          (item) => item.value === getDisplaySubmitMode(field),
        )?.label,
        run: (value, check) => {
          guardSettingsAgent(check);
          const mode = modes.find((item) => item.label === value);
          if (!mode)
            throw new AgentPlanError('提交方式当前不可选，必填字段须先设合法默认值');
          const next = { ...field };
          setDisplaySubmitMode(
            next,
            mode.value as import('./crud-page-display').CrudDisplaySubmitMode,
          );
          if (
            !patchSelectedItem({
              hidden: next.hidden,
              disabled: next.disabled,
              submitWhenHidden: next.submitWhenHidden,
              ...(next.tenantSubmitModeExplicit
                ? { tenantSubmitModeExplicit: true }
                : {}),
            })
          )
            throw new AgentPlanError('提交方式修改被字段约束拒绝');
        },
      });
    }
  }
  actions.push(
    change(
      '修改当前视图基础配置',
      'JSON局部补丁。查询:autoSearch/addAllOption/multiRowLayout/defaultHideFieldTitle/trimTextInput/collapsedRows/defaultExpanded；表单:modalMaxWidth/modalMaxHeight，新增编辑:initialMode(auto/brief/wizard/quick/normal)/trimTextInput/emptyTextAsNull，编辑:autoForceUpdateField，详情:showEmptyValues；列表:taggingDisplay(default/off)/actionDisplay/visibleActionCount/defaultMinColumnWidth/defaultMaxColumnWidth/defaultOverflowStrategy/defaultWrapLines/showAllPageRows/clickRowDetail',
      (value) => {
        const patch = parseSettingsPatch(activeKey.value, value);
        Object.assign(
          activeKey.value === 'list'
            ? (draft.value.list ||= { headers: [] })
            : activeKey.value === 'query'
              ? queryHolder()
              : formHolder(activeKey.value),
          patch,
        );
      },
    ),
  );
  actions.push({
    key: 'settings:keepAlive',
    label: '设置返回页面是否自动刷新',
    kind: '选择',
    readOnly: true,
    options: ['不自动刷新', '自动刷新', '恢复路由默认'],
    run: (value, check) => {
      guardSettingsAgent(check);
      if (!['不自动刷新', '自动刷新', '恢复路由默认'].includes(value || ''))
        throw new AgentPlanError('刷新策略无效');
      draft.value.keepAlive =
        value === '恢复路由默认' ? undefined : value === '不自动刷新';
    },
  });
  const scopes = [
    ['tenantId', '适用租户', tenantScopeOptions.value],
    ['domain', '适用站点', siteScopeOptions.value],
    ['userType', '适用用户类型', userTypeScopeOptions.value],
    ['userCategory', '适用用户类别', userCategoryScopeOptions.value],
    ['orgCategory', '适用组织类别', orgCategoryScopeOptions.value],
    ['orgType', '适用组织类型', orgTypeScopeOptions.value],
  ] as const;
  for (const [key, label, options] of scopes)
    actions.push({
      key: 'settings:scope:' + key,
      label: '配置' + label,
      kind: '选择',
      readOnly: true,
      options: [
        '匹配任意',
        ...options.map((option) => option.label + ' [' + option.value + ']'),
      ],
      run: (value, check) => {
        guardSettingsAgent(check);
        const chosen = options.find(
          (option) => option.label + ' [' + option.value + ']' === value,
        );
        if (value !== '匹配任意' && !chosen)
          throw new AgentPlanError('作用范围不在当前已加载候选中');
        scope.value[key] = chosen?.value;
        if (key === 'tenantId') handleTenantScopeChange();
      },
    });
  actions.push({
    key: 'settings:roles',
    label: '加载配置可见角色',
    readOnly: true,
    run: async (_, check) => {
      guardSettingsAgent(check);
      await loadRoleVisibilityOptions();
      guardSettingsAgent(check);
    },
  });
  if (selected?.kind === 'group' && !selected.item.key.startsWith('complex:'))
    actions.push({
      key: 'settings:deleteGroup',
      label: '删除当前配置分组',
      readOnly: false,
      confirm: '字段将回到未分组；须在原界面再次核对分组后确认',
      run: (_, check) => {
        guardSettingsAgent(check);
        removeGroupFromList(selected.item as CrudPageDisplayGroupConfig);
      },
    });
  if (activeKey.value !== 'list')
    actions.push({
      key: 'settings:addGroup',
      label: '添加配置分组',
      readOnly: true,
      run: (_, check) => {
        guardSettingsAgent(check);
        addGroup();
      },
    });
  else
    actions.push({
      key: 'settings:addColumn',
      label: '添加配置虚拟列',
      readOnly: true,
      run: (_, check) => {
        guardSettingsAgent(check);
        addVirtualHeader();
      },
    });
  if (activeKey.value !== 'list')
    actions.push({
      key: 'settings:restoreGroups',
      label: '恢复配置开发默认分组',
      readOnly: false,
      confirm: '将重置当前视图分组草稿，尚未上传',
      run: (_, check) => {
        guardSettingsAgent(check);
        restoreDevelopmentDefaultGroups(activeKey.value as GroupView);
      },
    });
  if (activeKey.value === 'list')
    for (const operation of listOperationCandidates.value)
      actions.push(
        change(
          '配置列表工具「' + operation.label + '」显示规则',
          'JSON对象 {"expression":"布尔表达式"}，仅修改显示规则，不执行业务动作',
          (value) => {
            const patch = JSON.parse(value || '{}');
            if (
              Object.keys(patch).some((key) => key !== 'expression') ||
              typeof patch.expression !== 'string' ||
              patch.expression.length > 300
            )
              throw new AgentPlanError('显示规则必须为expression字符串');
            const error = validateExpression(
              patch.expression,
              operation.label + '显示规则',
            );
            if (error) throw new AgentPlanError(error);
            (draft.value.listOperations ||= {})[operation.key] = {
              expression: patch.expression,
            };
          },
          true,
        ),
      );
  actions.push({
    key: 'settings:preview',
    label: '预览当前页面配置',
    readOnly: true,
    run: (_, check) => {
      guardSettingsAgent(check);
      const error = validateDisplayConfig();
      if (error) throw new AgentPlanError(error.message);
      applyDraft(true);
      agentSettingsResult.value = '已在当前页面内存预览，未上传';
    },
  });
  if (!agentUploadUncertain.value)
    actions.push({
      key: 'settings:upload',
      label: '保存并上传页面展示配置',
      readOnly: false,
      confirm: uploadTooltip.value,
      run: async (_, check) => {
        guardSettingsAgent(check);
        const error = validateDisplayConfig();
        if (error) throw new AgentPlanError(error.message);
        agentSettingsResult.value = '正在上传；结果未核实前禁止重复上传';
        let result;
        try {
          result = await applyDraft(false, context.save);
        } catch (error) {
          agentUploadUncertain.value = true;
          agentSettingsResult.value =
            '上传结果未确定；先核对保存记录，禁止重复上传';
          throw error;
        }
        if (!result) {
          agentSettingsResult.value = '配置校验失败，未上传';
          throw new AgentPlanError('配置校验失败，未上传');
        }
        agentSettingsResult.value = result.message;
        if (!result.verified) {
          agentUploadUncertain.value = true;
          throw new AgentPlanError(result.message);
        }
      },
    });
  actions.push({ key: 'settings:close', label: '关闭页面展示设置', readOnly: true, run: (_, check) => { guardSettingsAgent(check); requestClose(); } });
  return actions;
}
function settingsAgentBase() {
  const holder = draft.value[activeKey.value] || {};
  const allowed = ['taggingDisplay', 'modalMaxWidth', 'modalMaxHeight', 'initialMode', 'quickFill', 'autoForceUpdateField', 'showEmptyValues', 'autoSearch', 'addAllOption', 'multiRowLayout', 'defaultHideFieldTitle', 'trimTextInput', 'emptyTextAsNull', 'collapsedRows', 'defaultExpanded', 'unassignedExpandedRows', 'clickRowDetail', 'actionDisplay', 'visibleActionCount', 'defaultMinColumnWidth', 'defaultMaxColumnWidth', 'defaultOverflowStrategy', 'defaultWrapLines', 'showAllPageRows'];
  return Object.fromEntries(Object.entries(holder).filter(([key]) => allowed.includes(key)).map(([key, value]) => [key,
    typeof value === 'string' && !/^(?:[0-9.]+(?:rem|px|vw|vh|vmin|vmax|%)?|auto|brief|wizard|quick|normal|all|fixed|ellipsis|wrap|equal|natural|default|off|on)$/.test(value) ? '需在原界面核对' : value]));
}
usePageOperations(() => {
  const context = props.agentContext;
  if (
    !context ||
    !props.open ||
    props.saving ||
    closePromptOpen.value ||
    scriptOpen.value ||
    settingsHasModal() ||
    !context.authorized()
  )
    return;
  return settingsOperationSurface({
    context,
    active:
      props.open &&
      !props.saving &&
      !closePromptOpen.value &&
      !scriptOpen.value &&
      !settingsHasModal(),
    revision:
      currentSnapshot() +
      activeKey.value +
      JSON.stringify(selectedItem.value) +
      agentSettingsResult.value,
    summary: JSON.stringify({
      code: props.code,
      scope: normalizeScope(scope.value),
      view: viewTitle(activeKey.value),
      selected: selectedEntry.value?.kind,
      base: settingsAgentBase(),
      guide: { title: '页面展示设置用户手册', documentId: 'page-display-settings-guide', read: '文档中心搜索或按文档ID读取' },
      keepAlive: draft.value.keepAlive ?? (props.defaultKeepAlive !== false),
      sourceRequired: (activeKey.value === 'create' || activeKey.value === 'edit') && selectedEntry.value?.kind === 'field' ? isSourceFieldRequired(selectedEntry.value.item.key, activeKey.value) : false,
      canSetDefault: selectedSourceField.value ? publicField(selectedSourceField.value) : false,
      item: safeSelectedSettings(),
      groups:
        activeKey.value === 'list'
          ? []
          : ensureGroups(activeKey.value as GroupView).map((group) => ({
              key: group.key,
              title: group.title,
            })),
      roles: roleVisibilityOptions.value,
      result: agentSettingsResult.value,
    }),
    actions: settingsAgentActions(),
  });
});

onUnmounted(() => {
  previewResizeObserver?.disconnect();
  observedPreviewElement = null;
});
onMounted(() => {
  void loadRoleVisibilityOptions();
});
</script>

<template>
  <Drawer
    :open="open"
    width="min(calc(var(--admin-interface-viewport-width, 100vw) * 0.9), 112.5rem)"
    :body-style="{
      containerType: 'inline-size',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    }"
    :mask-closable="false"
    @close="requestClose"
  >
    <template #title>
      <div class="flex min-w-0 items-center justify-between gap-3">
        <PageDisplaySettingTitle
          :title="`页面展示设置 · ${code}`"
          :record="settingRecord"
        />
        <div v-if="menuId" class="flex shrink-0 items-center gap-2">
          <Button
            v-if="displayDerived"
            data-agent-exclude
            size="small"
            type="primary"
            :disabled="saving"
            :loading="saving"
            @click="applyDraft()"
          >
            保存设置
          </Button>
          <Button size="small" :loading="forkBusy" @click="openSaveAsNewPage">另存为新页面</Button>
        </div>
      </div>
    </template>
    <div
      v-if="!displayDerived"
      data-test="page-display-v2-scope"
      class="mb-0.5 grid grid-cols-4 gap-3 px-0 py-[0.09375rem]"
    >
      <!-- 作用范围输入明确说明选择目标及留空后的匹配语义。 -->
      <Tooltip :title="scopeMatchTooltip">
        <Input :value="code" disabled addon-before="页面编码（自动生成）" />
      </Tooltip>
      <Select
        v-bind="selectViewport.select"
        v-model:value="scope.tenantId"
        :options="tenantScopeOptions"
        :filter-option="filterCrudLocalSelectOption"
        placeholder="适用租户（留空匹配任意）"
        allow-clear
        show-search
        @change="handleTenantScopeChange"
      />
      <Select
        v-bind="selectViewport.select"
        v-model:value="scope.domain"
        :options="siteScopeOptions"
        :filter-option="filterCrudLocalSelectOption"
        :disabled="!scope.tenantId"
        placeholder="适用站点（留空匹配任意；请先选择租户）"
        allow-clear
        show-search
      />
      <Select
        v-bind="selectViewport.select"
        v-model:value="scope.userType"
        :options="userTypeScopeOptions"
        :filter-option="filterCrudLocalSelectOption"
        placeholder="适用用户类型（留空匹配任意）"
        allow-clear
        show-search
      />
      <Select
        v-bind="selectViewport.select"
        v-model:value="scope.userCategory"
        :options="userCategoryScopeOptions"
        :filter-option="filterCrudLocalSelectOption"
        placeholder="适用用户类别（留空匹配任意）"
        allow-clear
        show-search
      />
      <Select
        v-bind="selectViewport.select"
        v-model:value="scope.orgCategory"
        :options="orgCategoryScopeOptions"
        :filter-option="filterCrudLocalSelectOption"
        placeholder="适用组织类别（留空匹配任意）"
        allow-clear
        show-search
      />
      <Select
        v-bind="selectViewport.select"
        v-model:value="scope.orgType"
        :options="orgTypeScopeOptions"
        :filter-option="filterCrudLocalSelectOption"
        placeholder="适用组织类型（留空匹配任意）"
        allow-clear
        show-search
      />
      <!-- 加载与上传共用范围区最后一格，避免挤占其它适用范围控件。 -->
      <div class="col-start-4 flex gap-3">
        <Button class="flex-1" @click="emit('load')">加载设置</Button>
        <Tooltip :title="uploadTooltip" class="flex-1">
          <Button
            data-agent-exclude
            type="primary"
            class="w-full"
            :disabled="saving"
            :loading="saving"
            @click="applyDraft()"
          >
            上传设置
          </Button>
        </Tooltip>
      </div>
    </div>
    <!-- 标签缓存属于整页设置，放在各表单与列表页签之外。 -->
    <div class="mb-2 flex flex-wrap items-center gap-3 px-1 text-sm">
      <Switch
        data-test="page-display-v2-keep-alive"
        :checked="draft.keepAlive ?? (defaultKeepAlive !== false)"
        @update:checked="draft.keepAlive = Boolean($event)"
      />
      <span>本页面被切换回来后不自动刷新</span>
      <Button
        v-if="draft.keepAlive !== undefined"
        size="small"
        type="link"
        @click="draft.keepAlive = undefined"
      >
        恢复路由默认
      </Button>
      <span class="text-muted-foreground">保留查询、分页和列表状态；全局标签缓存关闭时不生效。</span>
    </div>
    <Tabs v-model:active-key="activeKey">
      <Tabs.TabPane key="query" tab="查询表单" />
      <Tabs.TabPane key="create" tab="新增表单" />
      <Tabs.TabPane key="edit" tab="编辑表单" />
      <Tabs.TabPane key="detail" tab="详情表单" />
      <Tabs.TabPane key="list" tab="展示列表" />
    </Tabs>

    <PageDisplaySettingsTabContent v-if="renderedView" :view="renderedView">
      <template #default="{ view }">
        <!-- 页签基础设置在上方独立排列，保持在字段滚动区域外。 -->
        <div class="mb-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          <section v-if="view === 'query'" class="contents">
            <Form layout="inline" :style="{ display: 'contents' }">
              <Popover
                placement="bottomLeft"
                title="展示字段清单"
                trigger="hover"
              >
                <template #content>
                  <div class="flex max-w-80 flex-wrap gap-2">
                    <span
                      v-for="item in getRowsForView(view)"
                      :key="item.key"
                      class="border-border rounded border px-2 py-1 text-sm"
                      >{{ previewLabel(item) }}</span>
                  </div>
                </template>
                <Button>展示字段清单</Button>
              </Popover>
              <Tooltip
                title="启用后，查询字段变更会立即刷新列表，并隐藏手动查询按钮。"
              >
                <Form.Item label="自动查询" class="mb-0">
                  <Switch
                    v-model:checked="queryHolder().autoSearch"
                    checked-children="自动"
                    un-checked-children="手动"
                  />
                </Form.Item>
                <Form.Item label="默认不展示标题" class="mb-0">
                  <Switch
                    :checked="queryHolder().defaultHideFieldTitle ?? true"
                    @update:checked="queryHolder().defaultHideFieldTitle = Boolean($event)"
                  />
                </Form.Item>
              </Tooltip>
              <Form.Item label="文本自动去首尾空格" class="mb-0">
                <Tooltip title="查询表单的单行文本、密码输入失焦和查询前自动去除首尾空格，默认开启。">
                  <Switch
                    aria-label="查询文本自动去首尾空格"
                    :checked="queryHolder().trimTextInput ?? true"
                    @update:checked="queryHolder().trimTextInput = Boolean($event)"
                  />
                </Tooltip>
              </Form.Item>
              <!-- 总开关只为未自定义标题的字段提供默认值。 -->
              <Form.Item label="下拉选择添加全部xxx选项" class="mb-0">
                <Tooltip title="为未自定义全部选项标题的下拉字段添加‘全部＋字段名’选项。字段已配置自定义标题时，始终添加，不受此开关影响。">
                  <Switch aria-label="下拉选择添加全部xxx选项"
                    :checked="queryHolder().addAllOption ?? false"
                    @update:checked="queryHolder().addAllOption = Boolean($event)" />
                </Tooltip>
              </Form.Item>
              <Form.Item label="面板多行排列模式" class="mb-0">
                <Radio.Group aria-label="面板多行排列模式"
                  :value="queryHolder().multiRowLayout ?? 'equal'"
                  @update:value="queryHolder().multiRowLayout = $event">
                  <Radio.Button value="equal">等宽排列</Radio.Button>
                  <Radio.Button value="natural">自然排列</Radio.Button>
                </Radio.Group>
              </Form.Item>
            </Form>
          </section>

          <PageDisplaySettingsListTab
            v-if="view === 'list'"
            :config="draft.list!"
            :headers="listRows"
            :preview-label="previewLabel"
            @add-virtual-field="addVirtualHeader"
            @update:config="(value) => (draft.list = value)"
          />

          <PageDisplaySettingsDetailTab
            v-if="view === 'detail'"
            :config="detailHolder()"
            :fields="detailRows"
            :preview-label="previewLabel"
            @update:config="(value) => (draft.detail = value)"
          />

          <section v-if="view === 'create' || view === 'edit'" class="contents">
            <Form layout="inline" :style="{ display: 'contents' }">
              <Popover
                placement="bottomLeft"
                title="展示字段清单"
                trigger="hover"
              >
                <template #content>
                  <div class="flex max-w-80 flex-wrap gap-2">
                    <span
                      v-for="item in getRowsForView(view)"
                      :key="item.key"
                      class="border-border rounded border px-2 py-1 text-sm"
                      >{{ previewLabel(item) }}</span>
                  </div>
</template><Button>展示字段清单</Button>
              </Popover>
              <Tooltip
                title="数字按 rem 保存，例如 60 或 60rem。也支持 80vw、百分比等相对单位，留空沿用页面配置。"
              >
                <Form.Item label="弹窗最大宽度" class="mb-0">
                  <Input
                    v-model:value="formHolder(view as FormView).modalMaxWidth"
                    class="w-[5.625rem]"
                    aria-label="弹窗最大宽度"
                    placeholder="默认 rem"
                  />
                </Form.Item>
              </Tooltip>
              <Tooltip
                title="数字按 rem 保存，例如 45 或 45rem。也支持 70vh、百分比等相对单位，留空沿用页面配置。"
              >
                <Form.Item label="弹窗最大高度" class="mb-0">
                  <Input
                    v-model:value="formHolder(view as FormView).modalMaxHeight"
                    class="w-[5.625rem]"
                    aria-label="弹窗最大高度"
                    placeholder="默认 rem"
                  />
                </Form.Item>
              </Tooltip>
              <Tooltip
                v-if="view === 'create' || view === 'edit'"
                title="选择表单首次打开的视图；填写期间仍可切换。"
              >
                <Form.Item label="填写模式" class="mb-0">
                  <Select
                    v-bind="selectViewport.select"
                    :value="
                      resolveCrudInitialMode(formHolder(view as FormView))
                    "
                    :options="crudInitialModeOptions"
                    aria-label="填写模式"
                    class="w-[11rem] min-w-[11rem]"
                    :dropdown-match-select-width="false"
                    :dropdown-style="{ minWidth: '11rem' }"
                    @update:value="
                      setInitialMode(
                        view as FormView,
                        $event as CrudFormInitialMode,
                      )
                    "
                  />
                </Form.Item>
              </Tooltip>
              <Tooltip
                v-if="view === 'edit'"
                title="开启后，编辑表单实际上传的字段即使为空也会更新；关闭后保留服务端默认的空值忽略语义。"
              >
                <Form.Item label="自动强制更新字段" class="mb-0">
                  <Switch
                    v-model:checked="editHolder().autoForceUpdateField"
                    checked-children="开启"
                    un-checked-children="关闭"
                  />
                </Form.Item>
              </Tooltip>
              <Form.Item label="文本自动去首尾空格" class="mb-0">
                <Tooltip title="新增、编辑表单的单行文本、密码输入失焦和提交前自动去除首尾空格，默认开启。">
                  <Switch
                    aria-label="表单文本自动去首尾空格"
                    :checked="formHolder(view as FormView).trimTextInput ?? true"
                    @update:checked="
                      formHolder(view as FormView).trimTextInput = Boolean($event)
                    "
                  />
                </Tooltip>
              </Form.Item>
              <Form.Item label="空文本按 null 提交" class="mb-0">
                <Tooltip title="文本字段完全为空时提交 null，默认开启。关闭时保持现有行为：新建省略空字段，编辑提交空字符串；多行文本域只有完全为空时才转换。">
                  <Switch
                    aria-label="空文本按 null 提交"
                    :checked="formHolder(view as FormView).emptyTextAsNull ?? true"
                    @update:checked="
                      formHolder(view as FormView).emptyTextAsNull = Boolean($event)
                    "
                  />
                </Tooltip>
              </Form.Item>
            </Form>
          </section>
        </div>

        <!-- 列表操作按用户指定位置嵌入基础设置与搜索之间，不增加页签。 -->
        <section
          v-if="view === 'list'"
          data-test="page-display-v2-list-operations"
          class="mb-3 flex flex-wrap items-center gap-2"
          aria-label="列表操作展示脚本"
        >
          <span class="mr-1 font-medium">列表操作展示脚本：</span>
          <Tooltip
            v-for="operation in listOperationCandidates"
            :key="operation.key"
            :title="`${operation.placement === 'left' ? '左侧' : '右侧'}按钮；仅在原条件成立时执行附加脚本。${operation.key.startsWith('settings:') ? '超管始终保留此入口。' : ''} 当前脚本：${draft.listOperations?.[operation.key]?.expression || 'true'}`"
          >
            <Button
              size="small"
              :aria-label="`配置${operation.label}显示脚本`"
              @click="editListOperationScript(operation)"
            >
              {{ operation.label }}
            </Button>
          </Tooltip>
        </section>

        <!-- 搜索及分组操作紧邻字段清单，用于快速定位待编辑项。 -->
        <div
          data-test="page-display-field-tools"
          class="mb-3 flex flex-wrap items-center gap-3"
        >
          <div class="flex max-w-full flex-wrap items-center gap-3">
            <AutoComplete
              v-bind="selectViewport.select"
              v-model:value="fieldSearchKeywords[activeKey]"
              allow-clear
              :default-active-first-option="false"
              :filter-option="false"
              :options="fieldSearchOptions"
              :show-action="['focus']"
              class="w-[13.333rem] max-w-full"
            >
              <Input aria-label="搜索字段" placeholder="搜索名称、编码或别名">
                <template #prefix>
                  <IconifyIcon
                    icon="lucide:search"
                    class="text-muted-foreground size-4"
                  />
                </template>
              </Input>
            </AutoComplete>
            <span class="text-muted-foreground text-sm" role="status">
              匹配 {{ fieldSearchResultCount }} / {{ fieldSearchTotalCount }} 项
            </span>
          </div>
          <template v-if="isGroupableView(view)">
            <Button type="primary" class="px-4" @click="addGroup">
              + 添加分组
            </Button>
            <Tooltip
              title="移除当前表单的运行时分组覆盖，并按开发阶段的有效分组重新组织草稿；上传后才保存。"
            >
              <Button
                @click="restoreDevelopmentDefaultGroups(view as GroupView)"
              >
                恢复开发默认分组
              </Button>
            </Tooltip>
            <span class="text-muted-foreground text-sm">字段未归入任何分组时显示在默认分组。</span>
          </template>
        </div>

        <!-- 左侧仅保留轻量识别与排序控件；右侧同时只存在一个属性编辑器。 -->
        <div
          class="settings-v2-workspace flex min-h-0 flex-1 gap-4 overflow-hidden"
        >
          <section
            class="settings-v2-fields border-border flex min-h-0 w-[55.2%] shrink-0 flex-col overflow-hidden rounded border"
          >
            <div
              ref="fieldScrollRef"
              class="min-h-0 flex-1 overflow-auto"
              data-test="page-display-v2-field-list"
            >
              <table
                class="w-full table-fixed text-sm"
                aria-label="页面展示设置字段列表"
              >
                <colgroup>
                  <col class="w-[44%]" />
                  <col class="w-[28%]" />
                  <col class="w-[28%]" />
                </colgroup>
                <thead class="bg-muted sticky top-0 z-10 text-left">
                  <tr>
                    <th scope="col" class="px-3 py-3">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span>字段</span>
                        <Select v-if="view === 'query' || view === 'create' || view === 'edit'"
                          v-bind="selectViewport.select" :value="submitModeFilters[view] || 'all'"
                          :options="displaySubmitFilters" class="w-[11rem] max-w-full font-normal"
                          :dropdown-match-select-width="false" :dropdown-style="{ minWidth: '11rem' }"
                          aria-label="筛选提交方式" @update:value="submitModeFilters[view] = String($event || 'all')" />
                      </div>
                    </th>
                    <th scope="col" class="px-2 py-3">标题别名</th>
                    <th scope="col" class="px-2 py-3">
                      {{ view === 'list' ? '是否展示' : '所属分组' }}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <template
                    v-for="rowGroup in visibleRowGroups"
                    :key="rowGroup.key"
                  >
                    <tr
                      v-if="view !== 'list'"
                      class="bg-primary-background-lightest border-border border-y"
                    >
                      <td colspan="3" class="py-2 pl-1 pr-3">
                        <div class="flex items-center gap-2">
                          <div class="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              class="settings-v2-move settings-v2-group-move"
                              :disabled="!canMoveRowGroup(rowGroup, -1)"
                              aria-label="上移分组"
                              @click="moveRowGroup(rowGroup, -1)"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              class="settings-v2-move settings-v2-group-move"
                              :disabled="!canMoveRowGroup(rowGroup, 1)"
                              aria-label="下移分组"
                              @click="moveRowGroup(rowGroup, 1)"
                            >
                              ↓
                            </button>
                          </div>
                          <span class="shrink-0 font-medium">分组
                            {{
                              rowGroups.findIndex(
                                (group) => group.key === rowGroup.key,
                              ) + 1
                            }}：</span>
                          <button
                            v-if="rowGroup.group"
                            type="button"
                            class="text-primary min-w-0 flex-1 truncate text-left font-medium"
                            @click="selectItem('group', rowGroup.key)"
                          >
                            {{ rowGroup.group.title || rowGroup.key }}
                          </button>
                          <span v-else class="flex-1 font-medium">默认分组</span>
                          <span class="text-muted-foreground">{{ rowGroup.rows.length }} 项</span>
                          <Tooltip
                            v-if="
                              rowGroup.group &&
                              !rowGroup.key.startsWith('complex:')
                            "
                            title="删除分组"
                          >
                            <button
                              type="button"
                              class="settings-v2-move text-destructive shrink-0"
                              :aria-label="`删除分组 ${rowGroup.group.title || rowGroup.key}`"
                              @click.stop="removeGroupFromList(rowGroup.group)"
                            >
                              <IconifyIcon
                                icon="lucide:trash-2"
                                class="mx-auto size-3.5"
                              />
                            </button>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                    <tr
                      v-for="row in rowGroup.rows"
                      :key="row.key"
                      data-test="page-display-v2-field-row"
                      :data-field-key="row.key"
                      class="border-border hover:bg-muted/50 cursor-pointer border-b last:border-b-0"
                      :class="
                        selectedEntry?.kind === 'field' &&
                        selectedEntry.item.key === row.key
                          ? 'bg-primary/10'
                          : ''
                      "
                      :aria-selected="
                        selectedEntry?.kind === 'field' &&
                        selectedEntry.item.key === row.key
                      "
                      :draggable="row.key !== '__actions'"
                      tabindex="0"
                      @click="selectItem('field', row.key)"
                      @keydown.enter.self.prevent="selectItem('field', row.key)"
                      @pointerdown.capture="captureDragOrigin"
                      @dragstart="startDrag(row, $event)"
                      @dragend="clearDragOrigin"
                      @dragover.prevent
                      @drop="dropAt(row)"
                    >
                      <td class="px-3 py-2 align-middle">
                        <div class="flex items-center gap-2">
                          <span
                            class="text-muted-foreground cursor-grab"
                            aria-label="拖动排序"
                            >⠿</span>
                          <div class="flex shrink-0 flex-col">
                            <button
                              type="button"
                              class="settings-v2-move"
                              :disabled="!canMoveRow(row, -1)"
                              :aria-label="`上移字段 ${row.key}`"
                              @click.stop="moveRow(row, -1)"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              class="settings-v2-move"
                              :disabled="!canMoveRow(row, 1)"
                              :aria-label="`下移字段 ${row.key}`"
                              @click.stop="moveRow(row, 1)"
                            >
                              ↓
                            </button>
                          </div>
                          <div class="min-w-0 flex-1">
                            <div
                              class="break-words"
                              :class="
                                row.key === '__actions'
                                  ? 'text-primary font-bold'
                                  : 'font-medium'
                              "
                            >
                              {{
                                row.key === '__actions'
                                  ? '操作列'
                                  : getSourceFieldTitle(row.key)
                              }}
                            </div>
                            <div
                              class="text-muted-foreground break-all text-xs"
                            >
                              {{ row.key }}
                              <span v-if="platformOnly(row.key) || row.visibleForPlatformUser" class="text-primary ml-1">仅平台用户可见</span>
                            </div>
                          </div>
                          <Tooltip v-if="(view === 'create' || view === 'edit') && isSourceFieldRequired(row.key, view)" title="接口必填">
                            <span class="shrink-0 whitespace-nowrap text-xs text-destructive" :aria-label="`${row.key}接口必填`">* 必填</span>
                          </Tooltip>
                          <span
                            v-if="view !== 'list'"
                            data-test="page-display-v2-visibility"
                            class="shrink-0 whitespace-nowrap rounded border px-1 text-xs leading-5"
                            :class="
                              visibilityBadgeClass(
                                isConfiguredVisible(row, view),
                              )
                            "
                            :aria-label="`${row.key}配置为${isConfiguredVisible(row, view) ? '展示' : '隐藏'}`"
                            >{{
                              isConfiguredVisible(row, view) ? '展示' : '隐藏'
                            }}</span>
                        </div>
                      </td>
                      <td class="px-2 py-2">
                        <input
                          class="settings-v2-input"
                          :value="getRowAlias(row) || ''"
                          :aria-label="`${row.key}标题别名`"
                          :placeholder="getSourceFieldTitle(row.key)"
                          @focus="selectItem('field', row.key)"
                          @click.stop
                          @input="updateRowAlias(row, $event)"
                        />
                      </td>
                      <td class="px-2 py-2">
                        <select
                          v-if="view !== 'list'"
                          class="settings-v2-input"
                          :disabled="
                            Boolean(getComplexObjectGroupKey(view, row.key))
                          "
                          :aria-label="`${row.key}所属分组`"
                          :value="getRowGroupKey(row, view) || ''"
                          @focus="selectItem('field', row.key)"
                          @click.stop
                          @change="
                            assignRowToGroup(
                              row,
                              ($event.target as HTMLSelectElement).value ||
                                undefined,
                            )
                          "
                        >
                          <option value="">不分组</option>
                          <option
                            v-for="group in groupOptions.filter(
                              (option) => option.value,
                            )"
                            :key="group.value"
                            :value="group.value"
                            :disabled="group.value?.startsWith('complex:')"
                          >
                            {{ group.label }}
                          </option>
                        </select>
                        <span v-else @click.stop>
                          <Switch
                            data-test="page-display-v2-visibility-switch"
                            :checked="isConfiguredVisible(row, 'list')"
                            checked-children="展示"
                            un-checked-children="隐藏"
                            :aria-label="`${getSourceFieldTitle(row.key)}是否展示`"
                            @update:checked="
                              (checked) => updateListVisibility(row, checked)
                            "
                          />
                        </span>
                      </td>
                    </tr>
                  </template>
                  <tr
                    v-if="view === 'list' && filteredActionRows.length > 0"
                    class="bg-muted/60 border-border border-y"
                  >
                    <td colspan="3" class="px-3 py-2 font-medium">
                      <div class="flex flex-wrap items-center gap-3">
                        操作按钮
                        <CrudActionSettings v-if="draft.list" v-model:strategy="draft.list.actionDisplay" v-model:count="draft.list.visibleActionCount"/>
                      </div>
                    </td>
                  </tr>
                  <tr
                    v-for="action in filteredActionRows"
                    :key="action.key"
                    data-test="page-display-v2-action-row"
                    :data-action-key="action.key"
                    class="border-border hover:bg-muted/50 cursor-pointer border-b"
                    :class="
                      selectedEntry?.kind === 'action' &&
                      selectedEntry.item.key === action.key
                        ? 'bg-primary/10'
                        : ''
                    "
                    tabindex="0"
                    draggable="true"
                    @pointerdown.capture="captureDragOrigin"
                    @dragstart="startActionDrag(action, $event)"
                    @dragend="clearDragOrigin"
                    @dragover.prevent
                    @drop="dropActionAt(action)"
                    @click="selectItem('action', action.key)"
                    @keydown.enter.self.prevent="
                      selectItem('action', action.key)
                    "
                  >
                    <td class="px-3 py-2 align-middle">
                      <div class="flex items-center gap-2">
                        <span
                          class="text-muted-foreground cursor-grab"
                          aria-label="拖动排序"
                          >⠿</span>
                        <div class="flex shrink-0 flex-col">
                          <button
                            type="button"
                            class="settings-v2-move"
                            :disabled="actionRows.indexOf(action) === 0"
                            aria-label="上移操作"
                            @click.stop="moveAction(action, -1)"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            class="settings-v2-move"
                            :disabled="
                              actionRows.indexOf(action) ===
                              actionRows.length - 1
                            "
                            aria-label="下移操作"
                            @click.stop="moveAction(action, 1)"
                          >
                            ↓
                          </button>
                        </div>
                        <!-- 名称仅作按钮类型标记，不挂载业务动作或独立点击入口。 -->
                        <div class="min-w-0 flex-1">
                          <span
                            data-test="page-display-v2-action-label"
                            class="border-primary/20 bg-primary/5 text-primary inline-block max-w-full cursor-default break-words rounded border px-2 py-0.5 text-xs font-medium"
                            title="操作按钮名称（仅标识，不执行操作）"
                            >{{ action.label }}</span>
                          <div class="text-muted-foreground break-all text-xs">
                            {{ action.key }}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td class="px-2 py-2">
                      <input
                        class="settings-v2-input"
                        :value="action.title || ''"
                        :aria-label="`${action.key}标题别名`"
                        @focus="selectItem('action', action.key)"
                        @click.stop
                        @input="
                          action.title = (
                            $event.target as HTMLInputElement
                          ).value
                        "
                      />
                    </td>
                    <td class="px-2 py-2">
                      <span @click.stop>
                        <Switch
                          data-test="page-display-v2-visibility-switch"
                          :checked="isConfiguredVisible(action, 'list')"
                          checked-children="展示"
                          un-checked-children="隐藏"
                          :aria-label="`${action.label}是否展示`"
                          @update:checked="
                            (checked) => updateListVisibility(action, checked)
                          "
                        />
                      </span>
                    </td>
                  </tr>
                  <tr v-if="fieldSearchResultCount === 0">
                    <td
                      colspan="3"
                      class="text-muted-foreground px-3 py-8 text-center"
                    >
                      未找到匹配的字段或操作
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <aside
            class="settings-v2-inspector border-border min-h-0 min-w-0 flex-1 overflow-auto rounded border p-4"
            aria-label="属性编辑面板"
          >
            <PageDisplaySettingsV2PropertyPanel
              v-if="selectedEntry"
              :item="selectedEntry.item"
              :kind="selectedEntry.kind"
              :view="view"
              :title="selectedTitle"
              :source-field="selectedSourceField"
              :default-state="view === 'list' ? undefined : viewDefaultState(view)"
              :sort-targets="sortTargets"
              :sort-field-prefix="sortFieldPrefix"
              :platform-locked="platformOnly(selectedEntry.item.key)"
              :field-options="fieldOptions"
              :role-options="roleVisibilityOptions"
              :role-loading="roleVisibilityLoading"
              @patch="patchSelectedItem"
              @script="requestSelectedScript"
              @load-roles="loadRoleVisibilityOptions"
            />
            <div v-else class="text-muted-foreground py-12 text-center">
              请在左侧选择字段或分组
            </div>
          </aside>
        </div>
      </template>
    </PageDisplaySettingsTabContent>
    <Modal
      width="32.5rem"
      v-model:open="closePromptOpen"
      title="确认关闭页面展示设置？"
      :mask-closable="false"
    >
      修改尚未上传。去查看效果仅在当前页面生效，刷新后恢复已保存的设置。
      <template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <Button @click="closePromptOpen = false">继续编辑</Button>
          <Button type="primary" :disabled="saving" @click="applyDraft(true)">去查看效果</Button>
          <Button danger @click="emit('update:open', false)">放弃修改并关闭</Button>
        </div>
      </template>
    </Modal>
    <ScriptWorkbenchDialog
      v-model:open="scriptOpen"
      :model-value="scriptText"
      :test-context="activeScriptTestContext"
      :title="scriptTitle"
      :variable-groups="scriptGroups"
      @update:model-value="(value) => applyScript?.(value)"
    />
  </Drawer>
</template>

<style scoped>
/* 原生轻量控件承载左侧整张清单，主题及焦点提示沿用框架变量。 */
.settings-v2-input {
  width: 100%;
  min-width: 0;
  height: 2rem;
  padding: 0 0.5rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
  background: hsl(var(--background));
  color: hsl(var(--foreground));
}
.settings-v2-input:focus {
  outline: 2px solid hsl(var(--ring));
  outline-offset: 1px;
}
.settings-v2-move {
  width: 1.5rem;
  height: 1.375rem;
  border-radius: 0.25rem;
}
/* 分组排序双箭头使用紧凑尺寸，并由标题行的小间距容器统一靠左排列。 */
.settings-v2-group-move {
  width: 1.25rem;
  height: 1.25rem;
}
.settings-v2-move:hover:not(:disabled) {
  background: hsl(var(--accent));
}
.settings-v2-move:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}
/* 窄视口按上下顺序提供完整操作空间，两区仍可滚动且不遮住上传工具。 */
@container (max-width: 56.25rem) {
  .settings-v2-workspace {
    flex-direction: column;
    overflow: auto;
  }
  .settings-v2-fields {
    width: 100%;
    min-height: 16.25rem;
  }
  .settings-v2-inspector {
    flex-shrink: 0;
    min-height: 20rem;
  }
}
</style>
