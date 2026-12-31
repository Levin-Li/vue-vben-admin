<script lang="ts" setup>
import { captureWriteEvidence } from '../agent-operation-policy';
import { createdRowVersion } from './created-row-version';
import QueryDateRange from './query-date-range.vue';
import CrudHeaderLabel from './crud-header-label.vue';
import { useCrudRowBackground } from './crud-row-background';
import { surfaceGradientValue, surfaceBackgroundImage } from '@vben-core/foundation/preferences';
import type { TaskAuthorization } from '../app/ai-agent/authorization';
import { verifySavedPageDisplay } from './page-display-verification';
import { applyCrudFieldForceUpdates } from './crud-submit-fields';
import { isRequiredSubmitField, requiredSubmitModeError, requiredSubmitValueError, requiredSubmitHidden } from './crud-required-submit';
import { queryActionSizes, queryPanelLayout, inlineQueryVisibleCount, singleRowQueryScale, naturalQueryRangeWidth, naturalQuerySingleWidth, defaultCrudKeepAlive, inlineQueryRectsSpanMultipleRows, inlineQueryRectsOverflowHorizontally } from './crud-query-layout';
import type { QueryRowRect } from './crud-query-layout';
import { isCrudSingleLineTextInputField, isCrudTextValueField, resolveCrudTextInputSetting, trimCrudSingleLineInputValue } from './crud-input-normalization';
import { crudQueryFieldHoverTitle } from './crud-query-field-hint';
import { defineAdminAsyncComponent as defineAsyncComponent } from './async-component';
import { readDisplayRem, runtimeDisplaySizes, saveDisplayRem } from './page-display-rem';
import { mergeDisplaySettings } from './page-display-inheritance';
import { loadPageDisplayRuntime } from './page-display-runtime';
import type { TableColumnsType, UploadFile } from 'ant-design-vue';

import type { VNode } from 'vue';

import type { UiSettingRuntimeRecord } from '../app/api/ui-setting-runtime';
import type { NormalizedCrudAction } from './crud-action-model';
import {createReusableTemplate} from '@vueuse/core';
import CrudActionStrip from './crud-action-strip';
import {mergeQuery,moveColumn,isDetailRowClick} from './crud-list-presentation';
import CrudListLoading from './crud-list-loading.vue';
import ListBeautifyCell from './list-beautify-cell.vue';
import { isCrudEmptyTableCellPlaceholder, isListBeautifyCellEligible, isListBeautifyEmptyValue, isListBeautifyLinkField } from './list-beautify';
import { useCrudActionLoading } from './crud-action-loading';
import type { CrudCursorState } from './crud-cursor-pagination';
import type {
  CrudFormElementDeclaration,
  CrudFormElementView,
} from './crud-form-elements';
import type { CrudImportMapping, ParsedImportSheet } from './crud-import';
import type { SearchFieldItem } from './crud-query-items';
import type { CompactTableExpandedSide } from './crud-table-columns';
import type { CrudTemplateSaveScope } from './crud-template-service';
import type { CrudExportConverter } from './crud-value-converter';
import { crudHelpAction } from './crud-help-action';
import type { DetailDisplayEntry } from './detail-display';
import type {
  CrudDynamicText,
  CrudExportTemplateConfig,
  CrudExportTemplateContext,
  CrudExportTemplateRecord,
  CrudFieldConfig,
  CrudListTableConfig,
  CrudPageConfig,
  CrudPageDisplayActionCandidate,
  CrudPageDisplayConfig,
  CrudPageDisplayFieldConfig,
  CrudPageDisplayHeaderConfig,
  CrudPageDisplayQueryCollapsedRows,
  CrudPathConfig,
  CrudRowAction,
} from './types';

import {
  cloneVNode,
  computed,
  h,
  Comment as VueCommentNode,
  Fragment as VueFragmentNode,
  Text as VueTextNode,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  provide,
  inject,
  reactive,
  readonly,
  ref,
  render,
  useSlots,
  watch,
} from 'vue';
import { useRoute } from 'vue-router';
import { toPathRouteName } from '../page-registry';
import { explicitCorrection, submissionIssue, PageSubmissionStopped, type FieldIssue } from '../app/ai-agent/crud/feedback';
import { showPageStep } from '../app/ai-agent/virtual-cursor';
import { canInput, convert, mergeSchema, parseValues, publicField, rangeValue, schemaFields, summary } from '../app/ai-agent/crud/fields';
import { ordinaryResource, runApprovedTask, type PageWrite, type SubmitGuard } from '../app/ai-agent/crud/approval';
import { usePageOperations, type PageOperation } from './page-operations';
import {vUiLocal} from './ui-semantics';
import { point as agentControlPoint } from '../app/ai-agent/control-hit';
import { fieldDisplay, formElements, pageWindow, type ObservedField } from '../app/ai-agent/crud/page-state';
import { safeControlText } from './control-state';
import { isSensitiveField } from './agent-field-policy';
import { registerPage } from '../app/ai-agent/page';
import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { CSS_VARIABLE_LAYOUT_CONTENT_HEIGHT } from '@vben-core/foundation/shared/constants';

import { Page, VCropper } from '@vben/common-ui';
import { ChevronDown, IconifyIcon, Plus } from '@vben/runtime/icons';
import { CanceledError } from '@vben/runtime/request';
import {
  getTabKey,
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/runtime/stores';
import { cloneDeep } from '@vben/runtime/utils';

import { designModalWidth, getConfiguredModalMaxWidthPx, modalLength, interfaceZoom, toDesignRem, toFixedPx, viewportToLayout } from './design-scale';
import { preferences, usePreferences } from '@vben-core/foundation/preferences';

import {
  AutoComplete,
  Button,
  Cascader,
  Checkbox,
  DatePicker,
  Form,
  Image,
  Input,
  InputNumber,
  message,
  Drawer,
  Modal,
  Popconfirm,
  Popover,
  QRCode,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  TimePicker,
  Tooltip,
  Upload,
} from 'ant-design-vue';

import {
  buildModuleRequestPath,
  createCrudRecord,
  deleteCrudRecord,
  fetchCrudList,
  updateCrudRecord,
} from '../api';
import {
  getApiErrorMessage,
  isApiErrorNotified,
  notifyApiErrorOnce,
} from '../app/api/api-error-message';
import {
  FILE_STORAGE_MULTI_UPLOAD_PATH,
  FILE_STORAGE_SINGLE_UPLOAD_PATH,
  uploadFileByFileStorageController,
} from '../app/api/file-storage-service';
import { rbacService } from '../app/api/rbac-service';
import { createPageRoleOptionsLoader } from '../app/api/session-role-options';
import { saveUiSettingWithCandidates } from '../app/api/ui-setting-candidate-save';
import { resolveUiSettingRecordScope } from '../app/api/ui-setting-record-scope';
import {
  UI_SETTING_RETRIEVE_PATH,
} from '../app/api/ui-setting-runtime';
import { getCurrentTenantSiteInfo } from '../app/tenant-site-admin-ui-base-setting';
import { getDataAttrPolicyEpoch, subscribeDataAttrPolicyInvalidation } from '../data-attr-policy';
import { mergeFixedQuery, parseMenuFixedQuery } from '../menu-fixed-query';
import { usePermission } from '../permission';
import { requestClient } from '../runtime';
import {
  filterAdministrativeAreaOptions,
  formatAdministrativeArea,
  getAdministrativeAreaCascaderOptions,
  getCurrentOpenAreaCodes,
  hasOpenAreaContext,
  resolveAdministrativeAreaSelectableLevels,
  restrictAdministrativeAreaOptionsByLevels,
} from './administrative-area-data';
import {
  applyAreaCascaderValueToRecord,
  getAreaCascaderValueFromRecord,
} from './area-cascader';
import CodeEditorField from './code-editor-field.vue';
import {
  DEFAULT_CONTENT_MODAL_BODY_STYLE,
  DEFAULT_CONTENT_MODAL_MAX_HEIGHT,
  DEFAULT_DETAIL_MODAL_WIDTH,
} from './config-helpers';
import CronExpressionField from './cron-expression-field.vue';
import {
  resolveActionButtonLabel,
  resolveActionButtonStyle,
} from './crud-action-display';
import {
  buildActionLogTooltipItems,
  formatWorkflowStatusLabel,
  hasDisplayableActionLog,
} from './crud-action-log-tooltip';
import {
  pickCrudActionResultData,
  resolveCrudActionAfterSuccess,
  shouldReloadDataListAfterAction,
} from './crud-action-model';
import {
  getCrudBooleanDisplayText,
  getCrudBooleanTagColor,
  isCrudBooleanField,
  isCrudEnableBooleanField,
} from './crud-boolean-display';
import { resolveCrudBriefFill } from './crud-brief-fill';
import {
  findMatchingCrudChoiceOption,
  normalizeCrudChoiceFormValue,
  normalizeCrudChoiceOptions,
  shouldPreserveUnmatchedCrudChoiceValue,
} from './crud-choice-value';
import {
  buildCrudComplexGroupInitialState,
  buildCrudComplexGroupPayload,
  getCrudComplexGroupFieldValue,
  isCrudComplexGroupEnabled,
} from './crud-complex-groups';
import { buildNoFormFlowConfirmConfig } from './crud-confirm';
import {
  acceptCrudCursor,
  createCrudCursorState,
  moveCrudCursor,
  prepareCrudCursor,
} from './crud-cursor-pagination';
import {
  isCrudDataAttrOperationEnabled,
  resolveCrudDataAttrPath,
  useCrudDataAttrAccess,
} from './crud-data-attr-access';
import {
  canMutateCrudRecord as canMutateEditableCrudRecord,
  isEditableCrudFieldVisible,
  resolveEditableCrudFields,
  shouldApplyEditableSearchDefault,
} from './crud-editable-access';
import CrudExportPanel from './crud-export-panel.vue';
import {
  CRUD_EXPORT_TEMPLATE_FILE_TYPE as EXPORT_TEMPLATE_FILE_TYPE,
  CRUD_EXPORT_TEMPLATE_SAVE_TYPE as EXPORT_TEMPLATE_TYPE,
  CRUD_IMPORT_TEMPLATE_SAVE_TYPE as IMPORT_TEMPLATE_TYPE,
} from './crud-export-template';
import { updateCrudFieldInput } from './crud-field-interaction';
import { serializeCrudFieldValue } from './crud-field-value';
import { buildExcelXlsx, downloadExcelXlsx } from './crud-file-export';
import {
  getFixedCrudFormValue,
  isFixedCrudFormField,
  isFixedCrudQueryField,
} from './crud-fixed-query';
import { nestCrudFormBlocks } from './crud-form-block-tree';
import CrudFormBlockTree from './crud-form-block-tree.vue';
import {
  createCrudFormElementRegistry,
  CRUD_FORM_ELEMENT_REGISTRY_KEY,
  resolveExternalCrudFormDisplayField,
} from './crud-form-elements';
import {
  isCrudFormFieldConditionMet,
  isCrudFormFieldRequired,
  shouldShowCrudFormField,
  shouldSubmitCrudFormField,
} from './crud-form-field-visibility';
import { resolveCrudFormGroupCollapse } from './crud-form-group-collapse';
import { resolveCrudFormMode } from './crud-form-initial-mode';
import {
  getFormFieldColumnSpan,
  getFormGridContentMaxWidth,
  getFormModalRecommendedMaxWidth,
  getWizardNavigationWidth,
  getSearchContentWidth,
  resolveDetailDrawerLayout,
  resolveFormColumnCount,
  resolveFormModalMaxWidth,
  resolveWizardFormColumns,
  shouldFormFieldSpanFullRow,
  sortFormLayoutFields,
} from './crud-form-layout';
import { snapshotCrudFormValues } from './crud-form-snapshot';
import { buildCrudWizardSteps, findCrudWizardStep } from './crud-form-wizard';
import { getCrudGroupTitleClass } from './crud-group-display';
import {
  buildGroupSubmitConfirmation,
  getUnsubmittedCrudGroupFields,
} from './crud-group-submit';
import {
  buildDefaultImportMappings,
  buildImportRecords,
  chunkImportRecords,
  CRUD_IMPORT_BATCH_SIZE,
  CRUD_IMPORT_REQUIRED_FIELD_PRECHECK_MAX_ROWS,
  getMissingRequiredImportMappings,
  normalizeImportTemplateConfig,
  parseImportFile,
} from './crud-import';
import CrudImportPanel from './crud-import-panel.vue';
import {
  buildCrudJsonFieldUpdatePayload,
  getCrudJsonSchemaEditFields,
} from './crud-json-schema-actions';
import {
  CRUD_PAGE_SIZES,
  initialPageSize,
  tabPageSizes,
} from './crud-initial-page-size';
import { getCrudListScroll, observeListViewport, resolveCrudListHeight } from './crud-list-height';
import {
  buildListOperationCandidates,
  getListOperationKey,
  isListOperationVisible as resolveListOperationVisible,
} from './crud-list-operations';
import { filterCrudLocalCascaderOption, filterCrudLocalSelectOption } from './crud-local-search';
import {
  formatCrudMoneyValue,
  getCrudMoneyUnitHint,
  isCrudMoneyField,
} from './crud-money-display';
import { assertCrudMutationApplied } from './crud-mutation-result';
import { shouldShowCrudOperationColumn } from './crud-operation-column-visibility';
import {
  filterCrudOperationsByListTable,
  groupCrudOperationsByRecordRef,
} from './crud-operation-placement';
import { getCrudOrgLoadApi } from './crud-org-selector';
import {
  buildOrganizationScriptContext,
  buildTenantScriptContext,
  canUseLocalTableColumnSettings,
  CRUD_OPERATION_COLUMN_KEY,
  CRUD_ROW_ACTION_DELETE_KEY,
  CRUD_ROW_ACTION_DETAIL_KEY,
  CRUD_ROW_ACTION_EDIT_KEY,
  operationWidth,
  distributeExtraTableWidth,
  getComplexObjectDisplayGroupKey,
  getCrudRowActionDisplayKey,
  getDefaultFieldHidden,
  getDefaultVisibleRoleCodes,
  initializeHeaderVisibility,
  isDisplayGroupVisible,
  isEligibleStaticDisplayGroup,
  isRoleVisibilitySatisfied,
  isTenantOwnershipKey,
  resolveCellLines,
  resolveCrudPageDisplayDefaults,
  resolveDefaultTableColumnWidth,
  resolveDisplayGroupExpandedFieldCount,
  resolveDisplayGroupOrder,
  resolveDisplayStates,
  resolveDisplaySubmitKeys,
  resolvePageDisplayContextKey,
  resolvePageDisplaySettingCode,
  resolvePageDisplayViewTitle,
  resolveQueryCollapsedRows,
  resolveRuntimeDisplayField,
  resolveRuntimeDisplayHeader,
  resolveStaticDisplayGroup,
  shouldAutoForceUpdateField,
  shouldAutoQuery,
  shouldShowManualQueryButton,
  shouldStartQueryGroupOnNewLine,
  shouldUseSingleTextQueryAutoSearch,
  supportsInlineChoiceOptions,
} from './crud-page-display';
import { antTypography } from './ant-typography';
import {
  buildApiMethodPermissions,
  buildCrudOperationPermissions,
} from './crud-permissions';
import { nameIdKey, nameIdValues, withNameIdQuery } from './crud-name-id';
import CrudNameIdInput from './crud-name-id-input.vue';
import { allQueryLabel, hasQueryAllOption, queryOptions, querySelection, buildCrudQueryItems, normalizeCrudBetweenParams, serializeCrudBetweenRange } from './crud-query-items';
import { resolveCrudQuickFill } from './crud-quick-fill';
import {
  buildCrudDeleteParams,
  buildCrudRetrieveParams,
  omitNonPlatformTenantId,
  withCrudUpdateTenantContext,
} from './crud-retrieve-context';
import {
  reconcileInitialChoiceValue,
  shouldApplyFieldOptionsRequest,
  shouldReloadRemoteOptionsOnDropdownOpen,
} from './crud-select-options';
import {
  forceOrganizedObjectOrgUpdate,
  omitExcludedCrudFields,
} from './crud-submit-fields';
import {
  buildTableColumnPreference,
  getTableColumnPreferenceStorageKey,
  readTableColumnPreference,
} from './crud-table-column-preference';
import { resizeTemporaryTableColumns } from './crud-table-column-resize';
import {
  normalizeLeftFixedTableColumns,
  resolveCompactTableColumnFixed,
} from './crud-table-columns';
import { isCrudTableFieldSortable } from './crud-table-sort-eligibility';
import {
  buildCrudTemplateScopePayload,
  canShowCrudTemplateDelete,
  dedupeCrudTemplates,
  getCrudTemplateDeleteParams,
  getCrudTemplateOwnershipLabel,
  getCrudTemplateValue,
  isSameCrudTemplate,
  normalizeCreatedCrudTemplate,
  normalizeCrudTemplateConfig,
  normalizeCrudTemplateList,
  removeCrudTemplateFromList,
} from './crud-template-service';
import {
  buildCrudCollectionTooltipText,
  buildCrudTooltipText,
  CRUD_TOOLTIP_MOUSE_ENTER_DELAY,
} from './crud-tooltip-preview';
import {
  getCrudUserLoadApi,
  getCrudUserResolveRecords,
  getCrudUserSearchApi,
} from './crud-user-selector';
import { formatCrudExportValue } from './crud-value-converter';
import { canOperateTenantRecord as hasTenantRecordAccess } from './crud-tenant-record-access';
import { evaluateCrudVisibleOn } from './crud-visible-on';
import {
  buildDetailDisplayEntries,
  detailDrawerData,
  flattenCrudComplexDetailRecord,
  getUndeclaredDetailKeys,
  resolveDetailFields,
} from './detail-display';
import DetailDisplayPanel from './detail-display-panel.vue';
import { getEnumValueDescription } from './enum-option-presentation';
import { resolveDetailListBeautifyConfig } from './detail-list-beautify';
import { usePageUserOrgSummaryCache, formatUserOrgSummary } from './page-user-org-summary';
import { evaluateJavaScriptExpression } from './javascript-expression';
import JsonEditorField from './json-editor-field.vue';
import JsonSchemaEditorField from './json-schema-editor-field.vue';
import {
  getJsonSchemaSourceInput,
  resolveJsonSchemaSource,
  hasCrudFieldJsonSchema,
  isCrudFieldJsonSchemaInline,
} from './json-schema-source';
import RichTextEditorField from './rich-text-editor-field.vue';
import {
  collectUserRoleIdentityValues,
  isSuperAdminUser,
  isPlatformUser as resolvePlatformUser,
} from './user-identity';
import UserOrgSelector from './user-org-selector.vue';

import './crud-group-display.css';
import './crud-layout.css';
import './crud-record-table.css';
import { useSelectViewport } from './select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{
  config: CrudPageConfig;
  /**
   * Render inside a parent page that owns the available height.
   */
  embedded?: boolean;
  /** 由业务容器为顶部看板等内容分配空间，仍保留独立页面行为。 */
  fitParent?: boolean;
  /** 授权范围敏感的列表请求失败时丢弃旧结果。 */
  clearOnListError?: boolean;
  /** 自定义查询区域当前展示的条件数。 */
  listQueryCount?: number;
  /** 工作流等专用详情沿用列表行点击开关。 */
  rowDetail?: (record: Record<string, any>) => unknown;
}>();

// 根模板同时包含行操作定义与 Page，必须显式把调用方属性交给 Page 根节点。
defineOptions({ inheritAttrs: false });

// 页面初始化期统一收集 schema 与自定义表单元素，展示设置不依赖实际 DOM 挂载状态。
const formElementRegistry = createCrudFormElementRegistry();
provide(CRUD_FORM_ELEMENT_REGISTRY_KEY, formElementRegistry);
const slots = useSlots();

type GenericRecord = Record<string, any>;
type TableSortOrder = 'ascend' | 'descend';
type CrudBuiltinAction = 'create' | 'delete' | 'edit' | 'retrieve';
function getCrudErrorMessage(error: unknown, fallback: string) {
  const text = (error as null | { message?: unknown })?.message;
  if (typeof text === 'string' && text.trim()) {
    return text;
  }

  const data = (error as any)?.response?.data;
  const response = data || error;
  return (
    (response as any)?.msg ||
    (response as any)?.detailMsg ||
    (response as any)?.message ||
    fallback
  );
}
function isLocalCrudError(error: unknown): error is Error {
  return (
    error instanceof Error &&
    !(error as any).isAxiosError &&
    !(error as any).response
  );
}
function showCrudError(error: unknown, fallback: string) {
  if (isApiErrorNotified(error)) {
    return;
  }
  if (isLocalCrudError(error)) {
    message.error(getCrudErrorMessage(error, fallback));
  } else {
    notifyApiErrorOnce(error);
  }
}
interface ListTableRuntimeState {
  dataSource: GenericRecord[];
  pagination: {
    current: number;
    pageSize: number;
    total: number;
  };
  searchState: GenericRecord;
  selectedRowKeys: Array<number | string>;
  selectedRows: GenericRecord[];
  sorter: TableSorterState;
}
interface TableSorterState {
  columnKey?: string;
  field?: string;
  order?: TableSortOrder;
}

const DEFAULT_CRUD_MODAL_WIDTH = 'min(80vw, 80rem)';
const EXPORT_LIMIT_ERROR_MESSAGE = 'EXPORT_LIMIT_EXCEEDED';
const EXPORT_MAX_RECORDS = 50_000;
const EXPORT_PAGE_SIZE = 2000;
const EXPORT_TEMPLATE_SCOPE_OPTIONS = [
  { label: '个人模板', value: 'personal' },
  { label: '平台共享', value: 'platform' },
  { label: '租户共享', value: 'tenant' },
  { label: '组织共享', value: 'org' },
] as const;
const TABLE_HEADER_HEIGHT = 56;
const LIST_TABLE_TABS_INITIAL_LEFT = 20;
const LIST_TABLE_TABS_INITIAL_TOP = 20;
const LIST_TABLE_TABS_DRAG_THRESHOLD = 4;
const LIST_TABLE_TABS_EDGE_PADDING = 8;

const { hasPermission } = usePermission();
const { isDark } = usePreferences();
const loadPageRoleOptions = createPageRoleOptionsLoader();
// 缓存页离开前台后停止策略预取和辅助元数据加载，避免后台错误持续扰动当前页。
const pageActive = ref(true);
// 一次页面打开内表头行内查询实测多行后的回退标记；只在内存中，重新激活时重新检测。
const inlineQueryFallback = ref(false);
onActivated(() => {
  pageActive.value = true;
  inlineQueryFallback.value = false;
  attachPageWindowListeners();
  if (listRefreshOnActivate) {
    listRefreshOnActivate = false;
    void loadList();
  }
});
onDeactivated(() => {
  pageActive.value = false;
  detachPageWindowListeners();
  clearSingleTextQueryAutoSearchTimer();
  cancelListTableTabsDrag();
  clearTableScrollActive();
  listRequestGeneration++;
  if (loading.value) {
    listRefreshOnActivate = true;
    loading.value = false;
  }
});
const userStore = useUserStore();
const accessStore = useAccessStore();
const route = useRoute();
const tabbarStore = useTabbarStore();
const tabKey = getTabKey(route);
const singlePage = inject('levin:single-page',ref(false));
const standalonePage = computed(()=>singlePage.value && !props.embedded);
const pageActions = inject('levin:page-actions',ref<HTMLElement>());
const moveActions=computed(()=>standalonePage.value && !!pageActions.value && pageActive.value && !tableFullscreen.value);
const queryDock=ref<HTMLElement>();
const inlineQuery = computed(() =>
  !inlineQueryFallback.value && !searchExpanded.value && canQuery.value && mergeQuery(
    singlePage.value && (!props.embedded || !!props.listQueryCount),
    props.listQueryCount ?? Math.min(4, searchFieldItems.value.length),
  ),
);
const [DefineButtons,RowButtons]=createReusableTemplate<{record:GenericRecord;footer:boolean}>();
const registerDraft=inject<((key:string,dirty:()=>boolean)=>()=>void)|null>('levin:page-draft',null);
const unregisterDraft=registerDraft?.(tabKey,()=>modalOpen.value && currentFormSnapshot()!==initialFormSnapshot);
if(unregisterDraft) onUnmounted(unregisterDraft);
const routeDefaultKeepAlive =
  route.matched.length > 0
    ? defaultCrudKeepAlive(route.matched[route.matched.length - 1]?.meta.keepAlive)
    : defaultCrudKeepAlive(route.meta.keepAlive);
const pageEntryPath = route.matched?.at(-1)?.aliasOf?.path || route.path;
// 固定条件属于当前页面实例，避免缓存页面读取后来激活的另一菜单条件。
const menuFixedQuery = parseMenuFixedQuery(route.meta.fixedQuery);

const nameIdAvailable = ref(false);
const effectiveFields = computed(() =>
  withNameIdQuery(resolveEditableCrudFields(props.config.fields), nameIdAvailable.value),
);
const effectiveDetailFields = computed(() => {
  const fields = props.config.detailFields || props.config.fields;
  const definitions = new Map(fields.map((field) => [field.key, field]));
  for (const field of props.config.detailExtraFields || []) {
    definitions.set(field.key, { ...definitions.get(field.key), ...field });
  }
  return [...definitions.values()];
});

watch(
  [effectiveFields, effectiveDetailFields],
  ([fields, detailFields]) => {
    for (const field of fields) {
      if (field.search)
        formElementRegistry.register({
          formId: 'crud-query',
          formName: '查询表单',
          key: field.key,
          label: field.label,
          fieldKeys: [field.key],
          view: 'query',
        });
      if (field.form !== false && field.formCreate !== false)
        formElementRegistry.register({
          formId: 'crud-create',
          formName: '新增表单',
          key: field.key,
          label: field.label,
          fieldKeys: [field.key],
          view: 'create',
        });
      if (field.form !== false && field.formEdit !== false)
        formElementRegistry.register({
          formId: 'crud-edit',
          formName: '编辑表单',
          key: field.key,
          label: field.label,
          fieldKeys: [field.key],
          view: 'edit',
        });
    }
    for (const field of detailFields) {
      if (field.detail === false) continue;
      formElementRegistry.register({
        formId: 'crud-detail',
        formName: '详情表单',
        key: field.key,
        label: field.label,
        fieldKeys: [field.key],
        view: 'detail',
      });
    }
  },
  { immediate: true },
);

type ExportTemplateSaveScope =
  (typeof EXPORT_TEMPLATE_SCOPE_OPTIONS)[number]['value'] &
    CrudTemplateSaveScope;

const dataSource = ref<GenericRecord[]>([]);
const editingRecord = ref<GenericRecord | null>(null);
const focusedJsonFieldKey = ref<string>();
const focusedSchemaReady = ref(false);
const focusedJsonValid = ref(true);
const jsonEditSession = ref(0);
const loading = ref(false);
// 截图和跳转属于一次帮助操作，进行中禁止重复触发。
const helpLoading = ref(false);
async function openCrudHelp() {
  const action = crudHelpAction.value;
  if (helpLoading.value || !action || !hasPermission(action.permissions))
    return;
  helpLoading.value = true;
  try {
    await action.open({ path: route.path, title: props.config.title });
  } finally {
    helpLoading.value = false;
  }
}
const modalOpen = ref(false);
// 每次打开独立保存初始化后的业务值，展示模式和折叠状态不参与比较。
let initialFormSnapshot = '';
let initialFieldValuePaths: Record<string, unknown> = {};
let formSnapshotKeys: string[] = [];
let formSnapshotJsonKeys = new Set<string>();
let closeConfirmationOpen = false;
const searchExpanded = ref(false);
const selectedRowKeys = ref<Array<number | string>>([]);
const selectedRows = ref<GenericRecord[]>([]);
const actionResultOpen = ref(false);
const detailSource=ref<GenericRecord>();
const activeDetailSource=computed(()=>{
  const source=detailSource.value;
  if(!source || !pageActive.value || listLocked.value)return;
  const key=recordKey.value;
  const id=getRecordValue(source,key);
  const rows=(visibleDataSource.value as GenericRecord[]).filter(row=>
    row===source || (id!=null && getRecordValue(row,key)===id && row.tenantId===source.tenantId));
  return rows.length===1 && canOperateTenantRecord(rows[0]!) ? rows[0] : undefined;
});
const actionResultTitle = ref('');
// 详情初始过滤空值，用户可通过标题栏开关调整。
const actionResultHideEmptyValues = ref(true);
const actionResultData = ref<any>(null);
const actionResultUsesRetrievePolicy = ref(false);
const warnedUndeclaredDetailKeys = new Set<string>();
const latestDetailRecord = ref<{
  record: GenericRecord;
  source: string | undefined;
}>();
const actionResultMode = ref<NormalizedCrudAction>('showSchema');
const exportModalOpen = ref(false);
const exporting = ref(false);
const exportLimitChecking = ref(false);
const exportSelectedFieldKeys = ref<string[]>([]);
const exportFieldOrderKeys = ref<string[]>([]);
const exportFieldAliases = ref<Record<string, string>>({});
const exportFieldConverters = ref<Record<string, CrudExportConverter>>({});
const exportFieldWidths = ref<Record<string, number>>({});
const exportTemplates = ref<CrudExportTemplateRecord[]>([]);
const exportTemplateLoading = ref(false);
const exportTemplateSaving = ref(false);
const selectedExportTemplateId = ref<string | undefined>();
const importModalOpen = ref(false);
const importConsoleOpen = ref(false);
const importing = ref(false);
const importStopRequested = ref(false);
const importTemplateLoading = ref(false);
const importTemplateSaving = ref(false);
const importTemplates = ref<CrudExportTemplateRecord[]>([]);
const selectedImportTemplateId = ref<string | undefined>();
const importSheet = ref<null | ParsedImportSheet>(null);
const importMappings = ref<CrudImportMapping[]>([]);
const importFileName = ref('');
const importConsoleLines = ref<string[]>([]);
const uploadPreviewOpen = ref(false);
const uploadPreviewUrl = ref('');
const optionState = reactive<Record<string, any[]>>({});
const optionLoadingState = reactive<Record<string, boolean>>({});
const optionLoadedState = reactive<Record<string, boolean>>({});
const tableDisplayOptionState = reactive<Record<string, any[]>>({});
const tableDisplayOptionLoadingState = reactive<Record<string, boolean>>({});
const tableDisplayOptionLoadedState = reactive<Record<string, boolean>>({});
const tableDisplayOptionContexts = reactive<Record<string, string>>({});
const tableDisplayOptionsReady = ref(false);
const areaCascaderRestrictedOptions = reactive<Record<string, any[]>>({});
const optionRequestVersions = reactive<Record<string, number>>({});
const quickSwitchLoadingState = reactive<Record<string, boolean>>({});
const searchState = reactive<GenericRecord>({});
const formState = reactive<GenericRecord>({});
const complexGroupEnabled = reactive<Record<string, boolean>>({});
const groupSubmitChecked = reactive<Record<string, boolean>>({});
const complexGroupCollapsed = reactive<Record<string, boolean>>({});
const pageDisplayGroupExpandedRows = reactive<
  Record<string, 0 | CrudPageDisplayQueryCollapsedRows>
>({});
const submitting = ref(false);
const crudPageRef = ref<HTMLElement | null>(null);
// 行与悬停渐变共用可见行坐标，不以整个表体或浏览器视口作为纵向渐变画布。
useCrudRowBackground(crudPageRef, () => pageActive.value && (
  surfaceGradientValue(preferences, 'crudRows').enabled || surfaceGradientValue(preferences, 'tableHover').enabled
));
const listTableTabsRef = ref<HTMLElement | null>(null);
const listSectionRef = ref<HTMLElement | null>(null);
const tableScrollY = ref(360);
const tableScrollActive = reactive({ x: false, y: false });
const tableScrollIdleTimers: Record<'x' | 'y', ReturnType<typeof setTimeout> | undefined> = {
  x: undefined,
  y: undefined,
};
const TABLE_SCROLL_IDLE_DELAY = 800;
const TABLE_SCROLL_HOVER_DELAY = 800;
const tableHorizontalHoverVisible = ref(false);
let tableHorizontalHoverTimer: ReturnType<typeof setTimeout> | undefined;
const tableScrollPositions = new WeakMap<HTMLElement, { left: number; top: number }>();
let tableTouchStart: { clientX: number; clientY: number; scrollBox: HTMLElement } | null = null;

function getCrudTableScrollBox(target: EventTarget | null) {
  const element = target instanceof Element
    ? target.closest<HTMLElement>('.ant-table-body, .ant-table-content')
    : null;
  return element?.closest('.vben-crud-table') ? element : null;
}

function rememberCrudTableScrollPosition(target: HTMLElement) {
  tableScrollPositions.set(target, { left: target.scrollLeft, top: target.scrollTop });
}

function markTableScrollActive(axis: 'x' | 'y') {
  tableScrollActive[axis] = true;
  const timer = tableScrollIdleTimers[axis];
  if (timer) clearTimeout(timer);
  tableScrollIdleTimers[axis] = setTimeout(() => {
    tableScrollActive[axis] = false;
    tableScrollIdleTimers[axis] = undefined;
  }, TABLE_SCROLL_IDLE_DELAY);
}

function clearTableScrollActive() {
  for (const axis of ['x', 'y'] as const) {
    const timer = tableScrollIdleTimers[axis];
    if (timer) clearTimeout(timer);
    tableScrollIdleTimers[axis] = undefined;
    tableScrollActive[axis] = false;
  }
  clearTableHorizontalHover();
  tableTouchStart = null;
}

function handleCrudTableMouseEnter() {
  if (tableHorizontalHoverTimer) clearTimeout(tableHorizontalHoverTimer);
  tableHorizontalHoverTimer = undefined;
  if (tableHorizontalHoverVisible.value) return;
  tableHorizontalHoverTimer = setTimeout(() => {
    tableHorizontalHoverTimer = undefined;
    tableHorizontalHoverVisible.value = true;
  }, TABLE_SCROLL_HOVER_DELAY);
}

function handleCrudTableMouseLeave() {
  if (tableHorizontalHoverTimer) clearTimeout(tableHorizontalHoverTimer);
  tableHorizontalHoverTimer = undefined;
  if (!tableHorizontalHoverVisible.value) return;
  tableHorizontalHoverTimer = setTimeout(() => {
    tableHorizontalHoverTimer = undefined;
    tableHorizontalHoverVisible.value = false;
  }, TABLE_SCROLL_HOVER_DELAY);
}

function clearTableHorizontalHover() {
  if (tableHorizontalHoverTimer) clearTimeout(tableHorizontalHoverTimer);
  tableHorizontalHoverTimer = undefined;
  tableHorizontalHoverVisible.value = false;
}

function handleCrudTableScrollActivity(event: Event) {
  if (event.type === 'scroll') {
    const target = getCrudTableScrollBox(event.target);
    if (!target) return;
    const previous = tableScrollPositions.get(target);
    if (target.scrollLeft !== (previous?.left ?? 0)) markTableScrollActive('x');
    if (target.scrollTop !== (previous?.top ?? 0)) markTableScrollActive('y');
    rememberCrudTableScrollPosition(target);
    return;
  }

  if (event.type === 'wheel') {
    const target = getCrudTableScrollBox(event.target);
    if (!target) return;
    const wheel = event as WheelEvent;
    const dx = Math.abs(wheel.deltaX);
    const dy = Math.abs(wheel.deltaY);
    // 触控板的横向滑动与 Shift+滚轮都视为横向滚动尝试。
    if (wheel.shiftKey || dx > dy) {
      if ((dx > 0 || dy > 0) && target.scrollWidth > target.clientWidth) markTableScrollActive('x');
    } else if (dy > 0 && target.scrollHeight > target.clientHeight) {
      markTableScrollActive('y');
    }
    rememberCrudTableScrollPosition(target);
    return;
  }

  if (event.type === 'touchstart') {
    const touch = (event as TouchEvent).touches[0];
    const target = getCrudTableScrollBox(event.target);
    if (touch && target) {
      tableTouchStart = { clientX: touch.clientX, clientY: touch.clientY, scrollBox: target };
      rememberCrudTableScrollPosition(target);
    }
    return;
  }

  if (event.type === 'touchmove') {
    const touch = (event as TouchEvent).touches[0];
    const start = tableTouchStart;
    if (!touch || !start) return;
    const target = getCrudTableScrollBox(event.target);
    if (!target || target !== start.scrollBox) return;
    const dx = Math.abs(touch.clientX - start.clientX);
    const dy = Math.abs(touch.clientY - start.clientY);
    if (dx > dy) {
      if (dx > 0 && target.scrollWidth > target.clientWidth) markTableScrollActive('x');
    } else if (dy > 0 && target.scrollHeight > target.clientHeight) {
      markTableScrollActive('y');
    }
    tableTouchStart = { ...start, clientX: touch.clientX, clientY: touch.clientY };
  }
}

const tableAvailableWidth = ref(0);
const effectiveFontSize = useEffectiveRootFontSize();
const designScale = computed(() => effectiveFontSize.value / 16);
const actionFontSize = computed(() =>
  antTypography(effectiveFontSize.value, preferences.theme?.antBodyMin).fontSize,
);
const compactExpandedFixedSide = ref<CompactTableExpandedSide>(null);
const isCompactTable = computed(
  () => tableAvailableWidth.value > 0 && tableAvailableWidth.value < 640 * designScale.value,
);
const tableFullscreen = ref(false);
const activeListTableKey = ref('');
const listTableTabsCollapsed = ref(true);
const isDraggingListTableTabs = ref(false);
const listTableTabsHandleTooltipOpen = ref(false);
const hiddenTableColumnKeys = ref<string[]>([]);
const orderedTableColumnKeys = ref<string[]>([]);
const temporaryTableColumnWidths = ref<Record<string, number>>({});
const temporaryResizeBaseline = ref<null | {
  targetKey: string;
  widths: number[];
}>(null);
const columnSettingsOpen = ref(false);
const dragColumn=ref('');
const overColumn=ref('');
const dropAbove = ref(false);
function stopColumnDrag(){dragColumn.value='';overColumn.value='';dropAbove.value=false}
// 区分轻点和整行拖动；移动达到阈值才捕获指针，保留复选框和箭头的原生点击。
let cancelColumnPointer: (()=>void) | undefined;
function startColumnDrag(key:string,event:PointerEvent) {
  if (event.button!==0 || event.isPrimary===false) return;
  cancelColumnPointer?.();
  const row=event.currentTarget as HTMLElement;
  const list=row.parentElement!;
  const pointer=event.pointerId;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let ghost: HTMLElement | undefined;
  let scrollFrame = 0;
  let clientY = event.clientY;
  let clientX = event.clientX;
  const origin = row.getBoundingClientRect();
  const grabY = event.clientY - origin.top;
  const cancel = () => {
    controller.abort();
    cancelAnimationFrame(scrollFrame);
    ghost?.remove();
    if (row.hasPointerCapture(pointer)) row.releasePointerCapture(pointer);
    stopColumnDrag();
    cancelColumnPointer = undefined;
  };
  cancelColumnPointer = cancel;

  function position() {
    if (!ghost) return;
    const rect = list.getBoundingClientRect();
    const host = list.parentElement!.getBoundingClientRect();
    const zoom = interfaceZoom();
    const top = Math.max(rect.top, Math.min(clientY - grabY, rect.bottom - origin.height));
    ghost.style.transform = 'translateY(' + (top - host.top) / zoom + 'px)';
    const inside = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    const hit = inside ? document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-column-key]') : null;
    overColumn.value = hit?.parentElement === list && hit !== row ? hit.dataset.columnKey ?? '' : '';
    dropAbove.value = !!hit && !!(row.compareDocumentPosition(hit) & Node.DOCUMENT_POSITION_PRECEDING);
    // 靠近边缘后即使指针不再移动，也持续滚动并更新目标。
    const delta = !inside ? 0 : clientY < rect.top + 20 ? -6 : clientY > rect.bottom - 20 ? 6 : 0;
    if (delta && !scrollFrame) {
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        const before = list.scrollTop;
        list.scrollTop += delta;
        if (list.scrollTop !== before) position();
      });
    }
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    if (!ghost) {
      if (Math.abs(e.clientY - event.clientY) < 4) return;
      // 预览置于滚动列表外，不影响命中测试和列顺序。
      ghost = row.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('data-column-key');
      ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('column-drag-preview');
      ghost.style.width = row.offsetWidth + 'px';
      list.parentElement!.append(ghost);
      dragColumn.value = key;
      row.setPointerCapture(pointer);
    }
    clientY = e.clientY;
    clientX = e.clientX;
    position();
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') cancel();
  }, options);
  window.addEventListener('pointermove',move,options);
  window.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer)return;
    if(dragColumn.value){
      // 拖动结束时浏览器还会合成一次 click，不能把这一列意外勾掉。
      const block=(ev:MouseEvent)=>{ev.preventDefault();ev.stopPropagation()};
      list.addEventListener('click',block,{capture:true,once:true});
      setTimeout(()=>list.removeEventListener('click',block,true),0);
      moveTableColumn(dragColumn.value, overColumn.value);
    }
    cancel();
  },options);
  window.addEventListener('pointercancel',cancel,options);
  window.addEventListener('blur',cancel,options);
}
onUnmounted(()=>cancelColumnPointer?.());
// 两版编辑抽屉仅在点击后挂载，普通页面只解析实际应用的展示配置。
const PageDisplaySettingsDrawerV2 = defineAsyncComponent(
  () => import('./page-display-settings-drawer-v2.vue'),
);
const pageDisplaySettingsOpen = ref(false);
const pageDisplaySettingSaving = ref(false);
// 设置抽屉保持独立的 REM 草稿。根字号变化只重算运行列宽，不触发重新加载或覆盖编辑。
const displayRem = ref<CrudPageDisplayConfig>();
const displayBaseSettings = ref<Record<string, any>>();
// 临时预览只覆盖当前页面的渲染输入，不更新已加载记录或上传基线。
const previewRem = ref<CrudPageDisplayConfig>();
function previewPageDisplay(config: CrudPageDisplayConfig) {
  previewRem.value = config;
  pageDisplaySettingsOpen.value = false;
}
function closePageDisplay() {
  previewRem.value = undefined;
  pageDisplaySettingsOpen.value = false;
}
const displayEditorConfig = computed(() =>
  resolveCrudPageDisplayDefaults(displayRem.value, props.config.defaultQueryAutoSearch, 'rem'),
);
const pageDisplayConfig = computed(() =>
  runtimeDisplaySizes(previewRem.value ?? displayEditorConfig.value, effectiveFontSize.value),
);
// 服务端页面设置覆盖当前标签的缓存资格；缺省仍沿用路由开发时声明。
watch(
  () => displayEditorConfig.value.keepAlive,
  (keepAlive) => {
    if(!props.embedded)tabbarStore.setPageKeepAlive(tabKey, keepAlive, routeDefaultKeepAlive);
  },
  {immediate:true},
);
const listHeightPolicy = computed(() =>
  resolveCrudListHeight(pageDisplayConfig.value.list, tableFullscreen.value),
);
const tableScroll = computed(() =>
  getCrudListScroll(listHeightPolicy.value.showAllPageRows, tableScrollY.value),
);
const pageContentClass = computed(() =>
  [
    props.embedded ? 'flex min-h-0 flex-1 flex-col' : '',
    '!bg-transparent min-w-0 !p-0',
    listHeightPolicy.value.pageScrollable
      ? '!overflow-x-hidden !overflow-y-auto'
      // hidden 仍允许焦点定位滚动外层，翻页后会裁掉查询栏。
      : '!overflow-clip',
  ].join(' '),
);

const pageDisplayHeaderMap = computed(
  () =>
    new Map(
      (pageDisplayConfig.value.list?.headers || []).map((header) => [
        header.key,
        header,
      ]),
    ),
);
const autoSearchReady = ref(false);
const pageDisplaySettingRecord = ref<null | UiSettingRuntimeRecord>(null);
const pageDisplayScopeLoadVersion = ref(0);
// 抽屉记录独立于运行时匹配结果，避免上传到其它范围后展示错误目标。
const pageDisplayTitleRecord = ref<null | UiSettingRuntimeRecord>(null);
type PageDisplaySettingCandidate = UiSettingRuntimeRecord;
const pageDisplayScope = ref<{
  domain?: string;
  orgCategory?: string;
  orgType?: string;
  tenantId?: string;
  userCategory?: string;
  userType?: string;
}>({});
const pageDisplayContextKey = computed(() => {
  const userInfo = userStore.userInfo as Record<string, any> | undefined;
  return resolvePageDisplayContextKey(
    userInfo,
    typeof window === 'undefined' ? '' : window.location.hostname,
  );
});

async function loadPageDisplaySettings(force = false, updateTitle = false, verify?: () => void) {
  if (updateTitle) pageDisplayTitleRecord.value = null;
  const code = pageDisplaySettingCode.value;
  if (!code) {
    pageDisplaySettingRecord.value = null;
    pageDisplayScope.value = {};
    pageDisplayScopeLoadVersion.value += 1;
    return;
  }
  const meta = route.meta as Record<string, any>;
  // 新页面和普通页面使用相同的路径及上下文匹配；页面自己的明确配置最后覆盖。
  displayBaseSettings.value = undefined;

  try {
    const loaded = await loadPageDisplayRuntime(
      code,
      pageDisplayContextKey.value,
      meta.displayDerived ? meta.displaySettings : undefined,
      force,
    );
    const { resolution } = loaded;
    verify?.();
    const setting = resolution.setting;
    pageDisplaySettingRecord.value = setting;
    if (updateTitle) pageDisplayTitleRecord.value = setting;
    // 保存范围只使用命中记录字段；响应头里的租户和域名仅用于运行时解析。
    pageDisplayScope.value = resolveUiSettingRecordScope(resolution);
    // 通知已打开的设置抽屉用本次记录范围整体替换旧表单值。
    pageDisplayScopeLoadVersion.value += 1;
    displayBaseSettings.value = loaded.baseSettings;
    displayRem.value = loaded.config;
    if (force) previewRem.value = undefined;
    if (force && !setting) {
      message.warning('无适配设置');
    }
  } catch (error) {
    if (force) {
      // 手动加载失败不保留上一次可上传的范围。
      pageDisplaySettingRecord.value = null;
      pageDisplayScope.value = {};
      pageDisplayScopeLoadVersion.value += 1;
    }
    displayBaseSettings.value = undefined;
    displayRem.value = meta.displayDerived && meta.displaySettings
      ? readDisplayRem(meta.displaySettings)
      : undefined;
    console.warn('加载页面展示设置失败，将使用页面默认配置及页面自身配置。', error);
  }
}

async function savePageDisplaySettings(payload: {
  config: CrudPageDisplayConfig;
  displayBaseOverride?: Record<string, any>;
  displayDefaultOverride?: Record<string, any>;
  scope: Record<string, any>;
}, verify?: () => void): Promise<{ verified: boolean; message: string }> {
  const code = pageDisplaySettingCode.value;
  if (!code || pageDisplaySettingSaving.value) return { verified: false, message: '配置不可保存或正在保存，未发起重复上传' };
  const menuId = String(route.meta.pageMenuId || '');
  const derived = Boolean((route.meta as any).displayDerived);
  if (menuId && derived) {
    pageDisplaySettingSaving.value = true;
    try {
      const meta = route.meta as Record<string, any>;
      const base = displayBaseSettings.value ? readDisplayRem(displayBaseSettings.value) : undefined;
      const current = saveDisplayRem(payload.config);
      // 保存当前明确配置，不能因与当次系统匹配结果相等而丢失覆盖值。
      const override = current;
      verify?.();
      const before: any = await requestClient.get('/Menu/retrieve', { params: { id: menuId } });
      verify?.();
      await requestClient.put('/Menu/update', {
        autoForceUpdateField: false,
        displaySettings: override,
        forceUpdateFields: ['displaySettings'],
        id: menuId,
        optimisticLock: before?.optimisticLock,
      });
      verify?.();
      const after: any = await requestClient.get('/Menu/retrieve', { params: { id: menuId } });
      verify?.();
      const verified = JSON.stringify(after?.displaySettings ?? {}) === JSON.stringify(override);
      meta.displaySettings = override;
      displayRem.value = mergeDisplaySettings(base, readDisplayRem(override));
      pageDisplaySettingRecord.value = null;
      pageDisplayTitleRecord.value = null;
      message.success(verified ? '展示设置已保存到当前菜单' : '展示设置已保存，但回读未核验一致；请先检查');
      return { verified, message: verified ? '展示设置已保存到当前菜单' : '展示设置已保存，但回读未核验一致；请先检查' };
    } catch (error) {
      console.error('保存当前菜单展示设置失败。', error);
      notifyApiErrorOnce(error);
      return { verified: false, message: '展示设置保存结果未确定；请先检查菜单记录，不要重复保存' };
    } finally {
      pageDisplaySettingSaving.value = false;
    }
  }

  pageDisplaySettingSaving.value = true;
  try {
    const data = {
      code,
      domain: payload.scope.domain || null,
      name: `${props.config.title}页面展示设置`,
      orgCategory: payload.scope.orgCategory || null,
      orgType: payload.scope.orgType || null,
      userCategory: payload.scope.userCategory || null,
      tenantId: payload.scope.tenantId || null,
      type: 'PageDisplay',
      userType: payload.scope.userType || null,
      valueContent: { pageDisplay: payload.displayDefaultOverride ?? saveDisplayRem(payload.config) },
    };
    verify?.();
    const saved = await saveUiSettingWithCandidates(
      data,
      async (candidates, total) => { const chosen = await selectPageDisplaySettingCandidate(candidates, total); verify?.(); return chosen; },
    );
    verify?.();
    let verified = false;
    // 写入返回值不含最新时间，按实际保存 ID 回查，不使用当前用户适配记录。
    try {
      const retrieved = await requestClient.get<UiSettingRuntimeRecord>(
        UI_SETTING_RETRIEVE_PATH, { params: { id: saved.id } },
      );
      verify?.();
      pageDisplayTitleRecord.value = retrieved;
      verified = verifySavedPageDisplay({ id: String(saved.id), code, config: data.valueContent.pageDisplay, scope: payload.scope }, pageDisplayTitleRecord.value);
    } catch (error) {
      // 上传已成功但回查失败，清除旧时间并明确提示，避免误报上传失败。
      verify?.();
      pageDisplayTitleRecord.value = { ...saved, lastUpdateTime: undefined };
      notifyApiErrorOnce(error);
    }
    // 保存目标可不同于当前登录人，重新解析当前上下文，避免把目标配置错误套用到当前页面。
    verify?.();
    await loadPageDisplaySettings(true, false, verify);
    message.success('当前配置已上传');
    return { verified, message: verified ? '页面配置已上传，保存目标及作用范围回读一致' : '页面配置已上传，但保存目标回读未核验一致；请先检查，不要重复上传' };
  } catch (error) {
    console.error('上传当前页面展示配置失败。', error);
    notifyApiErrorOnce(error);
    return { verified: false, message: '页面配置上传结果未确定；请先检查保存记录，不要重复上传' };
  } finally {
    pageDisplaySettingSaving.value = false;
  }
}

async function selectPageDisplaySettingCandidate(
  candidates: PageDisplaySettingCandidate[],
  total: number,
): Promise<PageDisplaySettingCandidate | undefined> {
  return new Promise((resolve) => {
    let selectedId: string | undefined;
    const options = candidates.map((item) => ({
      label: `${item.code || '页面展示设置'} · ${item.id || ''}`,
      value: item.id,
    }));
    Modal.confirm({
      width: '26rem',
      cancelText: '新建记录',
      content: h('div', { class: 'grid gap-3' }, [
        h(
          'div',
          `找到 ${total} 条完全匹配的配置，请选择一条更新；不选择将新建记录。`,
        ),
        h(
          'select',
          {
            class: 'border-border rounded border px-3 py-2',
            onChange: (event: Event) => {
              selectedId =
                (event.target as HTMLSelectElement).value || undefined;
            },
          },
          [
            h('option', { value: '' }, '不选择，改为新建记录'),
            ...options.map((option) =>
              h('option', { value: option.value }, option.label),
            ),
          ],
        ),
      ]),
      okButtonProps: { disabled: false },
      okText: '更新所选记录',
      onCancel: () => resolve(undefined),
      onOk: () => {
        const selected = candidates.find((item) => item.id === selectedId);
        if (!selected) {
          message.warning('未选择已有配置，将新建记录');
        }
        resolve(selected);
      },
      title: '选择页面展示设置',
    });
  });
}
const hasStoredTableColumnPreference = ref(false);
const hoveredImageUploadTarget = ref<null | {
  field: CrudFieldConfig;
  mode: 'append' | 'replace';
  url?: string;
}>(null);
const uploadPasteTipPosition = reactive({
  x: 0,
  y: 0,
});
const listTableTabsPosition = reactive({
  x: LIST_TABLE_TABS_INITIAL_LEFT,
  y: LIST_TABLE_TABS_INITIAL_TOP,
});
const listTableStates = reactive<Record<string, ListTableRuntimeState>>({});

const pagination = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
});
const tableSorterState = reactive<TableSorterState>({});
const searchPanelRef = ref<HTMLElement | null>(null);
const searchPanelWidth = ref(
  typeof window === 'undefined' ? 1440 : window.innerWidth,
);
const viewportWidth = ref(
  typeof window === 'undefined' ? 1440 : window.innerWidth / interfaceZoom(),
);
const viewportHeight = ref(
  typeof window === 'undefined' ? 900 : window.innerHeight / interfaceZoom(),
);
const recordKey = computed(() => props.config.recordKey || 'id');
const listTables = computed(() => props.config.listTables || []);
const hasListTableTabs = computed(() => listTables.value.length > 1);
const activeListTableStateKey = computed(
  () => activeListTableKey.value || listTables.value[0]?.key || 'default',
);
// 游标按实际列表隔离，查询错误和请求代际由当前组件统一管理。
const cursorMode = computed(() => props.config.paginationMode === 'cursor');
const cursorStates = reactive<Record<string, CrudCursorState>>({});
const listError = ref('');
const sortFailed = ref(false);
let listRequestGeneration = 0;
let listUnmounted = false;
let listRefreshOnActivate = false;
watch(
  activeListTableStateKey,
  (key) => {
    cursorStates[key] ||= createCrudCursorState();
  },
  { immediate: true, flush: 'sync' },
);
const activeCursorState = computed(
  () => cursorStates[activeListTableStateKey.value]!,
);
function resetCursorPage() {
  if (cursorMode.value) {
    cursorStates[activeListTableStateKey.value] = createCrudCursorState();
  }
  pagination.current = 1;
}
function changeCursorPage(direction: 'next' | 'previous') {
  if (loading.value || !moveCrudCursor(activeCursorState.value, direction))
    return;
  pagination.current = activeCursorState.value.index + 1;
  void loadList();
}
const activeListTable = computed(() =>
  listTables.value.find((table) => table.key === activeListTableStateKey.value),
);
const activeListPath = computed(
  () =>
    activeListTable.value?.listPath ||
    props.config.listPath ||
    `${props.config.apiBase}/list`,
);
const dataAttrAccess = useCrudDataAttrAccess(
  () => props.config,
  () => activeListPath.value,
  () => JSON.stringify([userStore.userInfo, accessStore.accessCodes]),
  (operation) =>
    pageActive.value &&
    isCrudDataAttrOperationEnabled(
      props.config,
      operation,
      hasPermission,
      canShowActiveBuiltinAction,
    ),
);
// 契约切换时先隐藏输入，只有解析完成且不再允许时才丢弃当前页的旧条件。
watch(
  [dataAttrAccess.supportsNameIdQuery, dataAttrAccess.listPolicyReady],
  ([supported, ready]) => {
    nameIdAvailable.value = supported && !isFixedCrudQueryField(
      { key: nameIdKey, label: '名称或 ID' }, menuFixedQuery,
    );
    if (ready && !nameIdAvailable.value) {
      delete searchState[nameIdKey];
      const saved = listTableStates[activeListTableStateKey.value];
      if (saved) delete saved.searchState[nameIdKey];
    }
  },
  { immediate: true, flush: 'sync' },
);
const visibleDataSource = computed(
  () => dataAttrAccess.viewOutput('list', dataSource.value) || [],
);
const visibleActionResultData = computed(() =>
  actionResultUsesRetrievePolicy.value
    ? dataAttrAccess.viewOutput('retrieve', actionResultData.value)
    : actionResultData.value,
);
const activeListTableName = computed(() => {
  const tableName =
    activeListTable.value?.tableName || props.config.tableName || 'default';

  return String(tableName || 'default').trim() || 'default';
});
const listTableTabsFloatStyle = computed(() => ({
  left: `${listTableTabsPosition.x}px`,
  top: `${listTableTabsPosition.y}px`,
}));
const listTableTabsPositionStorageKey = computed(() => {
  const routeKey = pageEntryPath || route.name || 'crud-page';
  const tableKeys = listTables.value.map((table) => table.key).join(',');

  return [
    'levin',
    'crud-list-tabs-position',
    String(routeKey),
    props.config.apiBase,
    tableKeys,
  ].join(':');
});
const listTableTabsHandleName = computed(() =>
  listTables.value.length > 0
    ? getListTableTitle(listTables.value[0], 0)
    : '列表切换',
);
const listTableTabsHandleActionLabel = computed(() =>
  listTableTabsCollapsed.value
    ? '点击可展开，按住可拖动'
    : '点击可收缩，按住可拖动',
);
const listTableTabsHandleLabel = computed(
  () =>
    `${listTableTabsHandleName.value}：${listTableTabsHandleActionLabel.value}`,
);

let listTableTabsDragState: null | {
  moved: boolean;
  startLeft: number;
  startTop: number;
  startX: number;
  startY: number;
} = null;

const isPlatformUser = computed(() => resolvePlatformUser(userStore.userInfo));

// 身份限制先于角色、显示脚本和个人列设置，历史配置不能放宽源字段限制。
const platformFieldKeys = computed(() => new Set(
  [...effectiveFields.value, ...effectiveDetailFields.value]
    .filter((field) => field.visibleForPlatformUser)
    .map((field) => field.key),
));

function platformAllows(view: 'create' | 'edit' | 'detail' | 'query' | 'list', key: string) {
  if (isPlatformUser.value) return true;
  if (isTenantOwnershipKey(key) || platformFieldKeys.value.has(key)) return false;
  const item = view === 'list'
    ? pageDisplayHeaderMap.value.get(key)
    : pageDisplayConfig.value[view]?.fields.find((field) => field.key === key);
  return item?.visibleForPlatformUser !== true;
}

function isFieldVisible(field: CrudFieldConfig) {
  if (field.key === 'editable') {
    return isEditableCrudFieldVisible(field, userStore.userInfo);
  }
  if (
    isTenantOwnershipKey(field.key) ||
    field.visibleForPlatformUser ||
    platformFieldKeys.value.has(field.key)
  ) {
    return isPlatformUser.value;
  }

  return true;
}

function isFieldDisabledOnEdit(field: CrudFieldConfig) {
  if (!editingRecord.value) {
    return false;
  }
  if (field.key === 'editable' && isSuperAdminUser(userStore.userInfo)) {
    return false;
  }

  if (typeof field.disabledOnEdit === 'function') {
    return field.disabledOnEdit({ userInfo: userStore.userInfo });
  }

  return field.disabledOnEdit === true;
}

// 平台用户的租户字段明确存在时，关联选择必须使用当前表单租户。
function isTenantDependentField(field: CrudFieldConfig) {
  return (
    isPlatformUser.value &&
    props.config.fields.some((item) => item.key === 'tenantId') &&
    (field.tenantDependent === true ||
      field.type === 'org-tree-select' ||
      field.type === 'user-tree-select')
  );
}

function formTenantId(field: CrudFieldConfig): string | undefined {
  if (!isTenantDependentField(field)) return undefined;
  return String(formState.tenantId || '').trim() || undefined;
}

// 查询租户只收窄当前组织候选；是否有权查询目标范围仍由服务端校验。
function queryTenantId(field: CrudFieldConfig): string | undefined {
  if (
    !isPlatformUser.value ||
    (field.type !== 'org-tree-select' && field.type !== 'user-tree-select') ||
    !props.config.fields.some((item) => item.key === 'tenantId' && item.search)
  ) {
    return undefined;
  }
  return String(searchState.tenantId || '').trim() || undefined;
}

function requiresFormTenant(field: CrudFieldConfig) {
  return isTenantDependentField(field) && !field.allowWithoutTenant;
}

function isFormFieldInteractionDisabled(field: CrudFieldConfig) {
  return (
    (!editingRecord.value && Object.hasOwn(lockedCreateValues.value, field.key)) ||
    (requiresFormTenant(field) && !formTenantId(field)) ||
    (!editingRecord.value && isFixedCrudFormField(field, menuFixedQuery)) ||
    isFieldDisabledOnEdit(field) ||
    getPageDisplayField(editingRecord.value ? 'edit' : 'create', field.key)
      .disabled === true
  );
}

function isSearchFieldInteractionDisabled(field: Pick<CrudFieldConfig, 'key'>) {
  return getPageDisplayField('query', field.key).disabled === true;
}

function getInteractionModelValue(value: any, disabled: boolean) {
  return disabled && value !== null && typeof value === 'object'
    ? readonly(value)
    : value;
}

function clearFieldOptions(field: CrudFieldConfig) {
  optionRequestVersions[field.key] =
    (optionRequestVersions[field.key] || 0) + 1;
  optionState[field.key] = [];
  optionLoadedState[field.key] = false;
  optionLoadingState[field.key] = false;
}

function updateFormFieldInput(field: CrudFieldConfig, value: any) {
  const tenantChanged =
    field.key === 'tenantId' &&
    formState.tenantId !== value &&
    !isFormFieldInteractionDisabled(field);
  if (tenantChanged) {
    for (const dependent of props.config.fields.filter((item) =>
      isTenantDependentField(item),
    )) {
      formState[dependent.key] = undefined;
      clearFieldOptions(dependent);
    }
  }
  updateCrudFieldInput(
    formState,
    field.key,
    value,
    isFormFieldInteractionDisabled(field),
  );
}

function updateSearchFieldInput(field: CrudFieldConfig, value: any) {
  if (
    field.key === 'tenantId' &&
    searchState.tenantId !== value &&
    !isSearchFieldInteractionDisabled(field)
  ) {
    for (const dependent of props.config.fields.filter(
      (item) => item.search && (item.type === 'org-tree-select' || item.type === 'user-tree-select'),
    )) {
      searchState[dependent.key] = undefined;
    }
  }
  updateCrudFieldInput(
    searchState,
    field.key,
    value,
    isSearchFieldInteractionDisabled(field),
  );
}

function getSearchRangeDisabled(
  item: Extract<SearchFieldItem, { kind: 'range' }>,
): [boolean, boolean] {
  if (item.queryKey && isSearchFieldInteractionDisabled({ key: item.queryKey })) return [true, true];
  return [
    isSearchFieldInteractionDisabled({ key: item.startKey }),
    isSearchFieldInteractionDisabled({ key: item.endKey }),
  ];
}

function updateSearchRangeInput(
  item: Extract<SearchFieldItem, { kind: 'range' }>,
  value: any,
) {
  const previous = searchState[item.key] || [];
  const next = Array.isArray(value) ? value : [];
  searchState[item.key] = getSearchRangeDisabled(item).map((disabled, index) =>
    disabled ? previous[index] : next[index],
  );
}

function trimSearchTextInput(item: SearchFieldItem) {
  if (
    item.kind !== 'field' ||
    !isCrudSingleLineTextInputField(item.field) ||
    !getSearchTrimTextInputEnabled(item.field)
  ) {
    return;
  }
  const value = searchState[item.field.key];
  if (typeof value !== 'string') return;
  const trimmed = trimCrudSingleLineInputValue(value);
  if (trimmed !== value) searchState[item.field.key] = trimmed;
}

function handleSearchFormFocusOut(event: FocusEvent) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const key = target.closest<HTMLElement>('[data-query-item]')?.dataset
    .queryItem;
  if (!key) return;
  const item = renderedSearchFieldItems.value.find((entry) => entry.key === key);
  if (item) trimSearchTextInput(item);
}

function trimSearchTextParams(params: GenericRecord) {
  for (const field of submittableSearchFields.value) {
    if (
      !isCrudSingleLineTextInputField(field) ||
      !getSearchTrimTextInputEnabled(field)
    ) {
      continue;
    }
    const value = params[field.key];
    if (typeof value !== 'string') continue;
    const trimmed = trimCrudSingleLineInputValue(value);
    if (trimmed) params[field.key] = trimmed;
    else delete params[field.key];
  }
  return params;
}

function shouldUseJsonSchemaEditor(field: CrudFieldConfig, value?: any) {
  return (
    field.type === 'json' &&
    hasCrudFieldJsonSchema(
      field,
      value,
      focusedJsonFieldKey.value
        ? editingRecord.value || {}
        : { ...editingRecord.value, ...formState },
    )
  );
}

function handleJsonEditorReady(key: string, ready: boolean) {
  if (focusedJsonFieldKey.value === key) focusedSchemaReady.value = ready;
}

function handleJsonEditorValidity(key: string, valid: boolean) {
  if (focusedJsonFieldKey.value === key) focusedJsonValid.value = valid;
}

function getFormJsonSchemaSource(field: CrudFieldConfig, value?: any) {
  return getJsonSchemaSourceInput(
    field,
    value,
    focusedJsonFieldKey.value
      ? editingRecord.value || {}
      : { ...editingRecord.value, ...formState },
  );
}

function getRowJsonSchemaFields(record: GenericRecord) {
  return getCrudJsonSchemaEditFields(effectiveFields.value, record, {
    canEditRecord: canShowBuiltinEdit(record),
    recordKey: recordKey.value,
    userInfo: userStore.userInfo,
    canEditField: (field) =>
      dataAttrAccess.allowed('update', 'input', field) &&
      isFieldVisible(field) &&
      shouldShowCrudFormField(field, 'edit', userStore.userInfo) &&
      shouldSubmitCrudFormField(field, 'edit') &&
      !isFixedCrudFormField(field, menuFixedQuery) &&
      !getPageDisplayField('edit', field.key).hidden &&
      !getPageDisplayField('edit', field.key).disabled,
  });
}

function getPageDisplayField(
  view: 'create' | 'detail' | 'edit' | 'query',
  key: string,
): CrudPageDisplayFieldConfig {
  const configured = pageDisplayConfig.value[view]?.fields.find(
    (item) => item.key === key,
  );
  const sourceField = effectiveFields.value.find((item) => item.key === key);
  if (key === 'editable' && sourceField && view !== 'detail') {
    const resolved = resolveRuntimeDisplayField(
      { ...configured, hidden: false, key },
      { view },
    );
    return {
      ...resolved,
      disabled: false,
      hidden: !isSuperAdminUser(userStore.userInfo),
      visibility: undefined,
      visibleRoleCodes: [],
    };
  }
  if (view === 'detail' && sourceField?.hasBackingField === false) {
    return resolveRuntimeDisplayField(
      { ...configured, hidden: true, inputDisplay: 'default', key },
      { view },
    );
  }
  if (configured) {
    return resolveRuntimeDisplayField(
      {
        hidden: getDefaultFieldHidden(sourceField || { key }, { view }),
        visibleRoleCodes: getDefaultVisibleRoleCodes(sourceField || { key }),
        ...configured,
      },
      { view },
    );
  }

  return resolveRuntimeDisplayField({
    hidden: getDefaultFieldHidden(
      effectiveFields.value.find((item) => item.key === key) || { key },
      {
        hideDomainId: props.config.domainObject === true,
        view,
      },
    ),
    inputDisplay: 'default',
    visibleRoleCodes: getDefaultVisibleRoleCodes(sourceField || { key }),
    key,
    order: effectiveFields.value.findIndex((item) => item.key === key),
  });
}

function getPageDisplayGroup(
  view: 'create' | 'detail' | 'edit' | 'query',
  key?: string,
) {
  if (!key) return undefined;
  return pageDisplayConfig.value[view]?.groups?.find(
    (item) => item.key === key,
  );
}

function isPageDisplayGroupVisible(
  group: CrudPageDisplayGroupConfig | undefined,
  values: GenericRecord,
) {
  if (!group) return true;
  let expressionResult = true;
  const expression = group.visibility?.expression?.trim();
  if (expression) {
    try {
      expressionResult = Boolean(
        evaluateJavaScriptExpression(expression, {
          form: values,
          org: buildOrganizationScriptContext(
            userStore.userInfo as Record<string, any> | undefined,
          ),
          tenant: getTenantScriptContext(),
          user: userStore.userInfo || {},
        }),
      );
    } catch {
      expressionResult = false;
    }
  }
  return isDisplayGroupVisible(
    group,
    expressionResult,
    collectUserRoleIdentityValues(
      (userStore.userInfo as Record<string, unknown> | undefined) || {},
    ),
  );
}

function getTenantScriptContext() {
  return buildTenantScriptContext(
    getCurrentTenantSiteInfo() as Record<string, any> | undefined,
    userStore.userInfo as Record<string, any> | undefined,
  );
}

function getPageDisplayHeader(
  key: string,
): CrudPageDisplayHeaderConfig | undefined {
  const configured = pageDisplayHeaderMap.value.get(key);
  const editable = key === 'editable' && effectiveFields.value.find(field => field.key === key);
  if (editable) {
    return resolveRuntimeDisplayHeader({
      ...configured,
      key,
      width: configured?.width ?? resolveDefaultTableColumnWidth(editable) * designScale.value,
      visible: {
        mode: isSuperAdminUser(userStore.userInfo) ? 'always' : 'hidden',
      },
      visibleRoleCodes: [],
    });
  }
  if (configured) {
    const source = effectiveFields.value.find((field) => field.key === key);
    return resolveRuntimeDisplayHeader({
      visible: initializeHeaderVisibility(source || { key }),
      visibleRoleCodes: getDefaultVisibleRoleCodes(source || { key }),
      ...configured,
    });
  }

  if (key === CRUD_OPERATION_COLUMN_KEY) {
    return resolveRuntimeDisplayHeader({
      key,
      label: '操作',
      order: Number.MAX_SAFE_INTEGER,
      valueDisplay: { mode: 'default' },
      width: 'auto',
    });
  }

  const field = effectiveFields.value.find((item) => item.key === key);
  if (!field) return undefined;

  return resolveRuntimeDisplayHeader({
    key,
    label: field.label,
    order: effectiveFields.value
      .filter((item) => item.table && isFieldVisible(item))
      .findIndex((item) => item.key === key),
    valueDisplay: { mode: 'default' },
    visible: initializeHeaderVisibility(field, {
      hideDomainId: props.config.domainObject === true,
    }),
    visibleRoleCodes: getDefaultVisibleRoleCodes(field),
    width: resolveDefaultTableColumnWidth(field) * designScale.value,
  });
}

function getPageDisplayInputDisplay(
  view: 'create' | 'edit' | 'query',
  key: string,
) {
  return getPageDisplayField(view, key)?.inputDisplay || 'default';
}

function searchFieldName(item: SearchFieldItem) {
  return item.kind === 'range' ? item.label : item.field.label;
}

function getSearchFieldLabel(item: SearchFieldItem) {
  const visibility = getPageDisplayField('query', item.key)?.titleVisibility;
  const visible = visibility === 'visible' ||
    (visibility !== 'hidden' && pageDisplayConfig.value.query?.defaultHideFieldTitle === false);
  return visible ? searchFieldName(item) : undefined;
}

function getSearchFieldContent(item: SearchFieldItem) {
  return item.kind === 'range'
    ? searchState[item.key]
    : searchState[item.field.key];
}

function getSearchFieldHoverTitle(item: SearchFieldItem) {
  return crudQueryFieldHoverTitle(
    searchFieldName(item),
    Boolean(getSearchFieldLabel(item)),
    getSearchFieldContent(item),
  );
}

function getSearchTrimTextInputEnabled(field: CrudFieldConfig) {
  return resolveCrudTextInputSetting(
    getPageDisplayField('query', field.key).trimTextInput,
    pageDisplayConfig.value.query?.trimTextInput,
  );
}

function getFormTrimTextInputEnabled(
  view: 'create' | 'edit',
  field: CrudFieldConfig,
) {
  return resolveCrudTextInputSetting(
    getPageDisplayField(view, field.key).trimTextInput,
    pageDisplayConfig.value[view]?.trimTextInput,
  );
}

function getFormEmptyTextAsNullEnabled(
  view: 'create' | 'edit',
  field: CrudFieldConfig,
) {
  return resolveCrudTextInputSetting(
    getPageDisplayField(view, field.key).emptyTextAsNull,
    pageDisplayConfig.value[view]?.emptyTextAsNull,
  );
}

// 字段级标题独立于总开关，placeholder 始终由自身配置解析。
function queryChoiceField(field: CrudFieldConfig) {
  return { ...field, emptyQueryLabel: getPageDisplayField('query', field.key).emptyQueryLabel?.trim() || field.emptyQueryLabel };
}
function queryAllTitle(field: CrudFieldConfig) {
  const effective = queryChoiceField(field);
  return hasQueryAllOption(effective, pageDisplayConfig.value.query?.addAllOption === true)
    ? allQueryLabel(effective) : undefined;
}

function searchOptions(field: CrudFieldConfig) {
  const options = field.type === 'switch'
    ? [{ label: '是', value: 'true' }, { label: '否', value: 'false' }]
    : getFieldOptions(field, searchState);
  return queryOptions(queryChoiceField(field), options, pageDisplayConfig.value.query?.addAllOption === true);
}

function isPageDisplayRoleVisible(
  view: 'create' | 'detail' | 'edit' | 'query',
  key: string,
) {
  if (!platformAllows(view, key)) return false;
  // 归属租户的详情也要遵守手动指定的可见角色，其他详情字段沿用原有策略。
  if (view === 'detail' && !isTenantOwnershipKey(key)) return true;
  const userInfo = userStore.userInfo as Record<string, unknown> | undefined;
  return isRoleVisibilitySatisfied(
    getPageDisplayField(view, key)?.visibleRoleCodes,
    collectUserRoleIdentityValues(userInfo || {}),
  );
}

function shouldUseInlineChoiceOptions(
  field: CrudFieldConfig,
  view: 'create' | 'edit' | 'query',
) {
  return (
    getPageDisplayInputDisplay(view, field.key) === 'inline-options' &&
    supportsInlineChoiceOptions(field)
  );
}

function getInlineChoiceOptions(
  field: CrudFieldConfig,
  view: 'create' | 'edit' | 'query',
) {
  if (isCrudBooleanField(field)) {
    return [
      {
        label: getCrudBooleanDisplayText(field, true) || '是',
        value: view === 'query' ? 'true' : true,
      },
      {
        label: getCrudBooleanDisplayText(field, false) || '否',
        value: view === 'query' ? 'false' : false,
      },
    ];
  }
  return view === 'query' ? getFieldOptions(field) : getFormFieldOptions(field);
}

function headerRoleAllows(header?: CrudPageDisplayHeaderConfig) {
  return isRoleVisibilitySatisfied(
    header?.visibleRoleCodes,
    collectUserRoleIdentityValues(userStore.userInfo || {}),
  );
}

function isPageDisplayHeaderVisible(key: string) {
  if (!platformAllows('list', key)) return false;
  const header = getPageDisplayHeader(key);
  if (!headerRoleAllows(header)) return false;
  const visible = header?.visible;
  if (!visible || visible.mode === 'always') return true;
  if (visible.mode === 'hidden') return false;
  try {
    return Boolean(
      evaluateJavaScriptExpression(visible.expression || 'true', {
        org: buildOrganizationScriptContext(
          userStore.userInfo as Record<string, any> | undefined,
        ),
        tenant: getTenantScriptContext(),
        user: userStore.userInfo || {},
      }),
    );
  } catch {
    return false;
  }
}

function resolveStaticLayoutGroupTitle(field: CrudFieldConfig) {
  return field.layoutGroupTitle;
}

function applyPageDisplayFields(
  fields: CrudFieldConfig[],
  view: 'create' | 'detail' | 'edit' | 'query',
  includeHiddenSubmit = false,
): CrudFieldConfig[] {
  // 复杂对象的实际分组由对象标识决定，避免历史普通分组覆盖其归属。
  const groupKeyFor = (field: CrudFieldConfig) =>
    field.complexGroupKey && view !== 'query'
      ? getComplexObjectDisplayGroupKey(field.complexGroupKey)
      : getPageDisplayField(view, field.key).layoutGroup || field.layoutGroup;
  const configuredFields = fields.map((field) => {
    const configured = getPageDisplayField(view, field.key);
    // 历史必填不提交仍进入受权限和条件约束的校验集合，保存时明确阻止漏传。
    return includeHiddenSubmit && isRequiredSubmitField(field, view) && configured.hidden && !configured.submitWhenHidden
      ? { ...configured, submitWhenHidden: true } : configured;
  });
  let values = formState;
  if (view === 'query') values = searchState;
  else if (view === 'detail') values = visibleActionResultData.value ?? {};
  const expressionResults: Record<string, boolean> = {};
  for (const item of configuredFields) {
    if (!item.visibility?.expression?.trim()) {
      expressionResults[item.key] = true;
      continue;
    }
    try {
      expressionResults[item.key] = Boolean(
        evaluateJavaScriptExpression(item.visibility.expression, {
          form: values,
          org: buildOrganizationScriptContext(
            userStore.userInfo as Record<string, any> | undefined,
          ),
          tenant: getTenantScriptContext(),
          user: userStore.userInfo || {},
        }),
      );
    } catch {
      expressionResults[item.key] = false;
    }
  }
  const candidateKeys = new Set(fields.map((field) => field.key));
  const unavailableGroupKeys = new Set(
    (pageDisplayConfig.value[view]?.groups || [])
      .filter((group) => !isPageDisplayGroupVisible(group, values))
      .map((group) => group.key),
  );
  const excludedKeys = new Set([
    ...effectiveFields.value
      .filter((field) => !candidateKeys.has(field.key))
      .map((field) => field.key),
    ...fields
      .filter((field) => !isPageDisplayRoleVisible(view, field.key))
      .map((field) => field.key),
    ...fields
      .filter(
        (field) =>
          field.key !== 'editable' &&
          unavailableGroupKeys.has(groupKeyFor(field) || ''),
      )
      .map((field) => field.key),
  ]);
  const displayStates = resolveDisplayStates(
    configuredFields,
    expressionResults,
    excludedKeys,
  );
  const submitKeys = resolveDisplaySubmitKeys(
    configuredFields,
    expressionResults,
    excludedKeys,
  );
  const hasStoredFieldOrder =
    (pageDisplayConfig.value[view]?.fields?.length || 0) > 0;
  const staticFieldOrder = new Map(
    (view === 'query' ? fields : sortFormLayoutFields([...fields])).map(
      (field, index) => [field.key, index],
    ),
  );
  return [...fields]
    .filter((field) =>
      includeHiddenSubmit
        ? submitKeys.has(field.key)
        : displayStates[field.key] !== 'HIDDEN',
    )
    .filter((field) => isPageDisplayRoleVisible(view, field.key))
    .sort((left, right) => {
      if (!hasStoredFieldOrder) {
        return (
          (staticFieldOrder.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
          (staticFieldOrder.get(right.key) ?? Number.MAX_SAFE_INTEGER)
        );
      }
      const leftConfigured = getPageDisplayField(view, left.key);
      const rightConfigured = getPageDisplayField(view, right.key);
      const groupOrder =
        resolveDisplayGroupOrder(
          pageDisplayConfig.value[view]?.groups,
          groupKeyFor(left),
          pageDisplayConfig.value[view]?.unassignedOrder,
        ) -
        resolveDisplayGroupOrder(
          pageDisplayConfig.value[view]?.groups,
          groupKeyFor(right),
          pageDisplayConfig.value[view]?.unassignedOrder,
        );
      if (groupOrder) return groupOrder;
      return (
        (leftConfigured?.order ?? Number.MAX_SAFE_INTEGER) -
        (rightConfigured?.order ?? Number.MAX_SAFE_INTEGER)
      );
    })
    .map((field) => {
      const configured = getPageDisplayField(view, field.key);
      const groupKey =
        field.complexGroupKey && view !== 'query'
          ? getComplexObjectDisplayGroupKey(field.complexGroupKey)
          : configured?.layoutGroupExcluded === true
            ? undefined
            : configured?.layoutGroup || field.layoutGroup;
      const group =
        getPageDisplayGroup(view, groupKey) ||
        (field.complexGroupKey && view !== 'query'
          ? {
              key: groupKey!,
              title: getComplexGroup(field.complexGroupKey)?.title,
            }
          : resolveStaticDisplayGroup(fields, groupKey));
      return {
        ...field,
        // 页面展示设置只能加严前端校验，原始字段的必填约束始终保留。
        required: field.required || configured?.required === true,
        label: resolvePageDisplayViewTitle(configured, field.label),
        displayGroup: group,
        layoutGroup: groupKey,
        layoutGroupTitle:
          configured?.layoutGroupExcluded === true
            ? undefined
            : group?.title || resolveStaticLayoutGroupTitle(field),
        // 仅保存过的UI顺序才能覆盖开发默认，解析器的缺省字段索引不是用户设置。
        layoutOrder:
          pageDisplayConfig.value[view]?.fields.find(
            (item) => item.key === field.key,
          )?.order ?? field.layoutOrder,
      };
    });
}

const submittableSearchFields = computed(() =>
  applyPageDisplayFields(
    effectiveFields.value
      .map((field, index) => ({ field, index }))
      .filter(
        ({ field }) =>
          field.search &&
          isFieldVisible(field) &&
          !isFixedCrudQueryField(field, menuFixedQuery),
      )
      .sort(
        (left, right) =>
          (left.field.searchOrder ?? left.index) -
          (right.field.searchOrder ?? right.index),
      )
      .map(({ field }) => field),
    'query',
    true,
  ),
);

const searchFields = computed(() =>
  submittableSearchFields.value.filter(
    (field) =>
      !getPageDisplayField('query', field.key).hidden &&
      dataAttrAccess.allowed('list', 'input', field),
  ),
);

const searchFieldItems = computed(() =>
  buildCrudQueryItems(searchFields.value),
);

const formFields = computed(() =>
  effectiveFields.value.filter(
    (field) =>
      field.form !== false &&
      isFieldVisible(field) &&
      dataAttrAccess.allowed(
        editingRecord.value ? 'update' : 'create',
        'input',
        field,
      ) &&
      (!focusedJsonFieldKey.value || field.key === focusedJsonFieldKey.value),
  ),
);

const initialFormFields = computed(() =>
  sortFormLayoutFields(
    formFields.value
      .filter((field) =>
        shouldShowCrudFormField(
          field,
          editingRecord.value ? 'edit' : 'create',
          userStore.userInfo,
        ),
      )
      .map((field) => ({
        ...field,
        required: isCrudFormFieldRequired(
          field,
          editingRecord.value ? 'edit' : 'create',
        ),
      })),
  ),
);
const singlePageForm = computed(() =>
  focusedJsonFieldKey.value ? undefined : props.config.singlePageForm,
);
const lockedCreateValues = ref<GenericRecord>({});
const activeFormFields = computed(() => {
  const fields = applyPageDisplayFields(
    initialFormFields.value,
    editingRecord.value ? 'edit' : 'create',
    true,
  );
  const layout = singlePageForm.value;
  if (!layout) return fields;
  // 先执行授权与展示规则，再按单页顺序排列。缺少权限的字段不能从配置补回。
  const byKey = new Map(fields.map((field) => [field.key, field]));
  return layout.fields.flatMap((key) => {
    const field = byKey.get(key);
    return field ? [{
      ...field,
      displayGroup: undefined,
      layoutGroup: undefined,
      layoutGroupTitle: undefined,
      layoutNewRow: false,
    }] : [];
  });
});
const visibleFormFields = computed(() =>
  activeFormFields.value.filter(
    (field) =>
      isCrudFormFieldConditionMet(field, formState) &&
      !requiredSubmitHidden(effectiveFields.value.find(source => source.key === field.key) || field, getPageDisplayField(editingRecord.value ? 'edit' : 'create', field.key), editingRecord.value ? 'edit' : 'create') &&
      !(editingRecord.value && isFixedCrudFormField(field, menuFixedQuery)) &&
      !getPageDisplayField(editingRecord.value ? 'edit' : 'create', field.key)
        .hidden,
  ),
);
const submittableFormFields = computed(() =>
  activeFormFields.value.filter(
    (field) =>
      isCrudFormFieldConditionMet(field, formState) &&
      shouldSubmitCrudFormField(
        field,
        editingRecord.value ? 'edit' : 'create',
      ) &&
      !(editingRecord.value && isFixedCrudFormField(field, menuFixedQuery)) &&
      !isFieldDisabledOnEdit(field) &&
      isComplexGroupEnabled(field) &&
      !unsubmittedGroupKeys.value.has(field.key),
  ),
);

const quickFillRequested = ref(false);
const briefRequested = ref(false);
const fullFormLayout = ref<'normal' | 'wizard'>('normal');
const wizardStep = ref(0);
const validatedSteps = ref(new Set<string>());
const briefPlan = computed(() => {
  const view = editingRecord.value ? 'edit' : 'create';
  const requested = props.config.briefFields?.[view] || [];
  const fields = visibleFormFields.value.filter(
    (field) =>
      !unsubmittedGroupKeys.value.has(field.key) &&
      isComplexGroupEnabled(field),
  );
  return resolveCrudBriefFill(
    fields,
    requested,
    props.config.briefRequiredFields?.[view] || [],
  );
});
const briefActive = computed(
  () =>
    briefRequested.value &&
    briefPlan.value.eligible &&
    !focusedJsonFieldKey.value,
);
const quickFillPlan = computed(() => {
  const fields = visibleFormFields.value.filter(
    (field) =>
      !unsubmittedGroupKeys.value.has(field.key) &&
      isComplexGroupEnabled(field),
  );
  // 必填候选仅因尚未选择租户而暂不可交互时，同时展示可选的租户前置项。
  const tenant = fields.find((field) => field.key === 'tenantId');
  const canChooseTenant = tenant && !isFormFieldInteractionDisabled(tenant);
  const canFillAfterTenant = (field: CrudFieldConfig) =>
    field.required === true &&
    requiresFormTenant(field) &&
    !(!editingRecord.value && isFixedCrudFormField(field, menuFixedQuery)) &&
    !isFieldDisabledOnEdit(field) &&
    getPageDisplayField(editingRecord.value ? 'edit' : 'create', field.key)
      .disabled !== true;
  const needsTenant = Boolean(
    canChooseTenant && fields.some(canFillAfterTenant),
  );
  return resolveCrudQuickFill(
    fields,
    new Set(
      visibleFormFields.value
        .filter(
          (field) =>
            !isFormFieldInteractionDisabled(field) ||
            (needsTenant && canFillAfterTenant(field)),
        )
        .map((field) => field.key),
    ),
    new Set(
      (props.config.complexGroups || []).flatMap((group) =>
        Object.keys(group.fieldMappings),
      ),
    ),
    needsTenant ? new Set(['tenantId']) : new Set(),
  );
});
const quickFillActive = computed(
  () =>
    !briefActive.value &&
    !focusedJsonFieldKey.value &&
    quickFillRequested.value &&
    quickFillPlan.value.eligible,
);
const compactFormActive = computed(
  () => briefActive.value || quickFillActive.value,
);
// 步骤保留未提交字段的操作入口；校验和提交仍使用独立的可提交字段集合。
const wizardSteps = computed(() =>
  buildCrudWizardSteps(visibleFormFields.value),
);
const wizardActive = computed(
  () =>
    !focusedJsonFieldKey.value &&
    !compactFormActive.value &&
    fullFormLayout.value === 'wizard' &&
    wizardSteps.value.length >= 3,
);
const displayedFormFields = computed(() => {
  if (briefActive.value) return briefPlan.value.orderedFields;
  if (quickFillActive.value) return quickFillPlan.value.orderedFields;
  if (wizardActive.value)
    return wizardSteps.value[wizardStep.value]?.fields || [];
  return visibleFormFields.value;
});

/** 初始模式只在打开表单时选择；手动切换不写回展示设置。 */
function initializeFormMode(view: 'create' | 'edit') {
  const settings = singlePageForm.value
    ? { initialMode: 'normal' as const }
    : pageDisplayConfig.value[view];
  const plan = resolveCrudFormMode(settings, {
    view,
    brief: briefPlan.value.eligible,
    wizard: wizardSteps.value.length >= 3,
    autoQuickFill: props.config.autoQuickFill,
    quick: quickFillPlan.value.eligible,
  });
  fullFormLayout.value = plan.layout;
  wizardStep.value = 0;
  validatedSteps.value.clear();
  briefRequested.value = plan.compact === 'brief';
  quickFillRequested.value = plan.compact === 'quick';
  if (plan.reason) message.info(plan.reason);
}

function setBriefRequested(value: boolean) {
  if (briefActive.value && !value) {
    try {
      props.config.briefOnExit?.(formState, editingRecord.value);
    } catch (error) {
      message.warning(error instanceof Error ? error.message : '登录账号无效');
      return false;
    }
  }
  if (!briefActive.value && value)
    props.config.briefOnEnter?.(formState, editingRecord.value);
  briefRequested.value = value;
  if (value) quickFillRequested.value = false;
  return true;
}

function setQuickFillRequested(value: boolean) {
  if (value && !setBriefRequested(false)) return;
  quickFillRequested.value = value;
}

function setWizardRequested(value: boolean) {
  if (!setBriefRequested(false)) return;
  quickFillRequested.value = false;
  fullFormLayout.value = value ? 'wizard' : 'normal';
}

// 手动导航只切换展示；下一步校验本步，保存校验全部可提交字段。
async function selectWizardStep(index: number) {
  const step = wizardSteps.value[index];
  if (!wizardActive.value || submitting.value || !step) return;
  validatedSteps.value.delete(step.key);
  wizardStep.value = index;
  await nextTick();
  const body = formFieldsContainer.value?.closest('.ant-modal-body');
  if (body) body.scrollTop = 0;
}


function previousWizardStep() {
  void selectWizardStep(wizardStep.value - 1);
}

function showCompleteForm() {
  if (briefActive.value) {
    setBriefRequested(false);
  } else {
    setQuickFillRequested(false);
  }
}

// 将连续复杂对象字段收拢为对象区块，普通字段继续参与原有表单网格。
const displayedFormBlocks = computed(() => {
  const blocks: Array<{
    complexGroupKey?: string;
    fields: CrudFieldConfig[];
  }> = [];
  const complexBlocks = new Map<
    string,
    {
      complexGroupKey?: string;
      fields: CrudFieldConfig[];
    }
  >();

  for (const field of displayedFormFields.value) {
    const existingBlock = field.complexGroupKey
      ? complexBlocks.get(field.complexGroupKey)
      : undefined;
    if (existingBlock) {
      existingBlock.fields.push(field);
      continue;
    }

    const block = {
      complexGroupKey: field.complexGroupKey,
      fields: [field],
    };
    blocks.push(block);
    if (field.complexGroupKey) {
      complexBlocks.set(field.complexGroupKey, block);
    }
  }

  return nestCrudFormBlocks(blocks, props.config.complexGroups || []);
});

const unsubmittedGroupFields = computed(() =>
  getUnsubmittedCrudGroupFields(activeFormFields.value, groupSubmitChecked),
);
const unsubmittedGroupKeys = computed(
  () => new Set(unsubmittedGroupFields.value.map((field) => field.key)),
);
watch(wizardSteps, (steps) => {
  wizardStep.value = Math.min(wizardStep.value, Math.max(0, steps.length - 1));
});

function changeGroupSubmitChecked(field: CrudFieldConfig, checked: boolean) {
  const group = field.displayGroup;
  if (!group || submitting.value) return;
  if (checked) {
    groupSubmitChecked[group.key] = true;
    return;
  }
  Modal.confirm(
    buildGroupSubmitConfirmation(group.title || group.key, () => {
      groupSubmitChecked[group.key] = false;
      pageDisplayGroupExpandedRows[group.key] = 0;
    }),
  );
}

function getComplexGroup(key?: string) {
  return props.config.complexGroups?.find((group) => group.key === key);
}

function getComplexGroupTitle(key: string) {
  return (
    getPageDisplayGroup(
      editingRecord.value ? 'edit' : 'create',
      getComplexObjectDisplayGroupKey(key),
    )?.title || getComplexGroup(key)?.title
  );
}

function getComplexGroupDepth(key?: string) {
  const groupsByKey = new Map(
    (props.config.complexGroups || []).map((group) => [group.key, group]),
  );
  let depth = 0;
  let group = key ? groupsByKey.get(key) : undefined;
  const ancestors = new Set<string>();
  while (group?.parentKey && !ancestors.has(group.parentKey)) {
    ancestors.add(group.parentKey);
    depth++;
    group = groupsByKey.get(group.parentKey);
  }
  return depth;
}

function changeComplexGroupEnabled(key: string, checked: boolean) {
  if (checked) {
    complexGroupEnabled[key] = true;
    return;
  }
  const group = getComplexGroup(key);
  const clear = getComplexGroupDepth(key) > 0;
  Modal.confirm({
    width: '26rem',
    title: '操作确认',
    content: `取消将${clear ? '清除' : '不提交'}${
      group?.title || key
    }${(group?.title || key).endsWith('信息') ? '' : '信息'}`,
    onOk: () => {
      complexGroupEnabled[key] = false;
    },
  });
}

function toggleComplexGroupFromHeader(key: string, event: MouseEvent) {
  const target = event.target as HTMLElement;
  if (target.closest('button, input, label')) {
    return;
  }
  toggleComplexGroup(key);
}

function isComplexGroupFieldVisible(field: CrudFieldConfig) {
  return (
    !field.complexGroupKey || !complexGroupCollapsed[field.complexGroupKey]
  );
}

function isComplexGroupEnabled(field: CrudFieldConfig) {
  return (
    !field.complexGroupKey ||
    isCrudComplexGroupEnabled(
      field.complexGroupKey,
      props.config.complexGroups,
      complexGroupEnabled,
    )
  );
}

function isFirstComplexGroupField(field: CrudFieldConfig) {
  if (!field.complexGroupKey) {
    return false;
  }
  return (
    visibleFormFields.value.find(
      (item) => item.complexGroupKey === field.complexGroupKey,
    ) === field
  );
}

function toggleComplexGroup(groupKey: string) {
  complexGroupCollapsed[groupKey] = !complexGroupCollapsed[groupKey];
}

function isPageDisplayGroupFieldVisible(field: CrudFieldConfig) {
  if (field.complexGroupKey) return true;
  const key = field.displayGroup?.key;
  const activeView = editingRecord.value ? 'edit' : 'create';
  const activeConfig = pageDisplayConfig.value[activeView];
  if (!key || !activeConfig) return true;
  const groupFields = visibleFormFields.value.filter(
    (item) => !item.complexGroupKey && item.displayGroup?.key === key,
  );
  const index = groupFields.indexOf(field as (typeof groupFields)[number]);
  const expandedRows = pageDisplayGroupExpandedRows[key] ?? 'all';
  return (
    index !== -1 &&
    index <
      resolveDisplayGroupExpandedFieldCount(
        groupFields.length,
        formColumnCount.value,
        expandedRows,
      )
  );
}

function togglePageDisplayGroup(groupKey: string) {
  pageDisplayGroupExpandedRows[groupKey] = isPageDisplayGroupExpanded(groupKey)
    ? 0
    : 'all';
}

function isPageDisplayGroupExpanded(groupKey: string) {
  return (pageDisplayGroupExpandedRows[groupKey] ?? 'all') === 'all';
}

function getPageDisplayGroupToggleLabel(groupKey: string) {
  return isPageDisplayGroupExpanded(groupKey) ? '收起' : '展开';
}

function shouldShowFormGroupTitle(field: CrudFieldConfig) {
  if (field.complexGroupKey || !field.layoutGroup || !field.layoutGroupTitle) {
    return false;
  }
  if (!field.displayGroup) {
    const staticFields = displayedFormFields.value.filter(
      (item) => !item.complexGroupKey,
    );
    const staticGroupFields = staticFields.filter(
      (item) => !item.complexGroupKey && item.layoutGroup === field.layoutGroup,
    );
    if (
      staticFields.length < 7 ||
      !isEligibleStaticDisplayGroup(staticGroupFields)
    ) {
      return false;
    }
  }
  return (
    visibleFormFields.value.findIndex(
      (item) => item.layoutGroup === field.layoutGroup && !item.complexGroupKey,
    ) ===
    visibleFormFields.value.indexOf(
      field as (typeof visibleFormFields.value)[number],
    )
  );
}

function getFormGroupTitleClass(field: CrudFieldConfig) {
  return getCrudGroupTitleClass(field.displayGroup?.displayStyle);
}

const virtualTableFields = computed<CrudFieldConfig[]>(() =>
  (pageDisplayConfig.value.list?.headers || [])
    .filter((header) => header.virtual === true)
    .filter((header) => isPageDisplayHeaderVisible(header.key))
    .map((header) => ({
      export: false,
      key: header.key,
      label: header.title || header.label || '虚拟字段',
      table: true,
      type: 'text',
      valueType: 'string',
      width: header.width || 180,
    })),
);

const tableFields = computed(() =>
  [...effectiveFields.value]
    .filter((field) => field.table && isFieldVisible(field))
    .filter((field) => isPageDisplayHeaderVisible(field.key))
    .concat(virtualTableFields.value)
    .filter((field) => dataAttrAccess.allowed('list', 'output', field))
    .sort(
      (left, right) =>
        (getPageDisplayHeader(left.key)?.order ?? Number.MAX_SAFE_INTEGER) -
        (getPageDisplayHeader(right.key)?.order ?? Number.MAX_SAFE_INTEGER),
    ),
);

const orderedTableFields = computed(() => {
  const order = new Map(
    orderedTableColumnKeys.value.map((key, index) => [key, index]),
  );
  return tableFields.value.toSorted(
    (left, right) =>
      (order.get(getTableFieldKey(left)) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(getTableFieldKey(right)) ?? Number.MAX_SAFE_INTEGER),
  );
});

const visibleTableFields = computed(() =>
  orderedTableFields.value.filter(
    (field) =>
      (field.key === 'editable' && isSuperAdminUser(userStore.userInfo)) ||
      !hiddenTableColumnKeys.value.includes(String(field.key)),
  ),
);

const effectiveTableColumnFixedMap = computed(() =>
  normalizeLeftFixedTableColumns(
    visibleTableFields.value,
    resolveConfiguredTableColumnFixed,
    getTableFieldKey,
  ),
);

const orderedVisibleTableFields = computed(() => {
  const leftFixedFields: CrudFieldConfig[] = [];
  const normalFields: CrudFieldConfig[] = [];
  const rightFixedFields: CrudFieldConfig[] = [];

  for (const field of visibleTableFields.value) {
    const fixedMode = getEffectiveTableColumnFixed(field);

    if (fixedMode === 'left') {
      leftFixedFields.push(field);
      continue;
    }

    if (fixedMode === 'right') {
      rightFixedFields.push(field);
      continue;
    }

    normalFields.push(field);
  }

  return [...leftFixedFields, ...normalFields, ...rightFixedFields];
});

const hasLeftFixedGroup = computed(() =>
  orderedVisibleTableFields.value.some(
    (field) => getEffectiveTableColumnFixed(field) === 'left',
  ),
);

watch(isCompactTable, (compact) => {
  // 离开紧凑布局时清除临时收展状态，不改用户保存的固定列配置。
  if (!compact) compactExpandedFixedSide.value = null;
});

function toggleCompactFixedSide(side: Exclude<CompactTableExpandedSide, null>) {
  compactExpandedFixedSide.value =
    compactExpandedFixedSide.value === side ? null : side;
}

function renderCompactFixedHeaderToggle(
  side: Exclude<CompactTableExpandedSide, null>,
) {
  const expanded = compactExpandedFixedSide.value === side;
  const label = `${expanded ? '收起' : '展开'}${side === 'left' ? '左' : '右'}固定列`;

  return h(
    Tooltip,
    { title: label },
    {
      default: () =>
        h(
          Button,
          {
            'aria-label': label,
            'aria-pressed': expanded,
            class: 'vben-crud-table-header-fixed-toggle',
            'data-testid': `compact-${side}-fixed-toggle`,
            size: 'small',
            type: 'text',
            onClick: (event: MouseEvent) => {
              event.stopPropagation();
              toggleCompactFixedSide(side);
            },
          },
          {
            default: () =>
              h(IconifyIcon, { class: 'size-4', icon: 'lucide:pin' }),
          },
        ),
    },
  );
}

function isExportableField(field: CrudFieldConfig) {
  return (
    isFieldVisible(field) &&
    platformAllows('list', field.key) &&
    (!isTenantOwnershipKey(field.key) || headerRoleAllows(getPageDisplayHeader(field.key))) &&
    dataAttrAccess.allowed('list', 'output', field) &&
    field.type !== 'password' &&
    field.export !== false &&
    (field.table || field.export === true)
  );
}

const exportableFields = computed(() => {
  const orderedKeys = new Set<string>();
  const fieldsInCurrentOrder: CrudFieldConfig[] = [];

  for (const field of [
    ...orderedVisibleTableFields.value,
    ...orderedTableFields.value,
  ]) {
    const key = String(field.key);
    if (isExportableField(field) && !orderedKeys.has(key)) {
      orderedKeys.add(key);
      fieldsInCurrentOrder.push(field);
    }
  }

  const remainingFields = effectiveFields.value.filter(
    (field) => isExportableField(field) && !orderedKeys.has(String(field.key)),
  );

  return [...fieldsInCurrentOrder, ...remainingFields];
});

const orderedExportFields = computed(() => {
  const fieldMap = new Map(
    exportableFields.value.map((field) => [String(field.key), field]),
  );
  const seenKeys = new Set<string>();
  const fields: CrudFieldConfig[] = [];

  for (const key of exportFieldOrderKeys.value.map(String)) {
    const field = fieldMap.get(key);
    if (field && !seenKeys.has(key)) {
      fields.push(field);
      seenKeys.add(key);
    }
  }

  for (const field of exportableFields.value) {
    const key = String(field.key);
    if (!seenKeys.has(key)) {
      fields.push(field);
      seenKeys.add(key);
    }
  }

  return fields;
});

const selectedExportFields = computed(() =>
  orderedExportFields.value.filter((field) =>
    exportSelectedFieldKeys.value.includes(String(field.key)),
  ),
);

const allExportFieldsSelected = computed(
  () =>
    exportableFields.value.length > 0 &&
    exportableFields.value.every((field) =>
      exportSelectedFieldKeys.value.includes(String(field.key)),
    ),
);

const exportFieldsIndeterminate = computed(
  () =>
    !allExportFieldsSelected.value &&
    exportableFields.value.some((field) =>
      exportSelectedFieldKeys.value.includes(String(field.key)),
    ),
);

const exportTemplateContext = computed<CrudExportTemplateContext>(() => {
  const activeIndex = activeListTable.value
    ? Math.max(0, listTables.value.indexOf(activeListTable.value))
    : 0;
  const listTitle = activeListTable.value
    ? getListTableTitle(activeListTable.value, activeIndex)
    : '列表';
  // 首段使用模块编码而非 URL 根路径；后续接口路径保持前导斜杠。
  const targetParts = [
    String(props.config.apiModuleBase || '').replace(/^\/+/, ''),
    props.config.apiBase,
    activeListPath.value,
  ].filter(Boolean);

  return {
    apiBase: props.config.apiBase,
    apiModuleBase: props.config.apiModuleBase,
    // code 使用地址栏路由加 ListTable 名，避免同一路由多表格复用模板。
    code: [pageEntryPath, activeListTableName.value].filter(Boolean).join(':'),
    listPath: activeListPath.value,
    listTableName: activeListTableName.value,
    listTitle,
    targetType: targetParts.join(':'),
    title: props.config.title,
  };
});

const exportTemplateOptions = computed(() =>
  exportTemplates.value
    .map((item) => ({
      // 返回记录的归属字段决定模板来源，优先展示个人、组织、租户。
      label: [getCrudTemplateOwnershipLabel(item), item.name]
        .filter(Boolean)
        .join(' · '),
      value: getCrudTemplateValue(item),
    }))
    .filter((item) => item.value !== undefined),
);

const importTemplateOptions = computed(() =>
  importTemplates.value
    .map((item) => ({
      // 返回记录的归属字段决定模板来源，优先展示个人、组织、租户。
      label: [getCrudTemplateOwnershipLabel(item), item.name]
        .filter(Boolean)
        .join(' · '),
      value: getCrudTemplateValue(item),
    }))
    .filter((item) => item.value !== undefined),
);

const selectedExportTemplate = computed(() =>
  exportTemplates.value.find(
    (item) => getCrudTemplateValue(item) === selectedExportTemplateId.value,
  ),
);

const selectedImportTemplate = computed(() =>
  importTemplates.value.find(
    (item) => getCrudTemplateValue(item) === selectedImportTemplateId.value,
  ),
);

const selectedExportTemplateCanDelete = computed(() =>
  selectedExportTemplate.value
    ? canShowTemplateDelete(selectedExportTemplate.value)
    : false,
);

const selectedImportTemplateCanDelete = computed(() =>
  selectedImportTemplate.value
    ? canShowTemplateDelete(selectedImportTemplate.value)
    : false,
);

const importableFields = computed(() =>
  effectiveFields.value.filter(
    (field) =>
      field.key &&
      field.form !== false &&
      field.formCreate !== false &&
      dataAttrAccess.allowed('batchCreate', 'input', field) &&
      field.allowInput !== false &&
      field.type !== 'image' &&
      field.type !== 'file' &&
      shouldShowCrudFormField(field, 'create', userStore.userInfo),
  ),
);

const importHeaderOptions = computed(() =>
  (importSheet.value?.headers || []).map((header) => ({
    label: header,
    value: header,
  })),
);

const importPreviewResult = computed(() =>
  importSheet.value
    ? buildImportRecords(importSheet.value, importMappings.value)
    : { records: [], rowErrors: [] },
);

const missingRequiredImportMappings = computed(() => {
  const sheet = importSheet.value;

  // 小于十万行时在浏览器内完整校验必填字段的来源列或默认值。
  if (
    !sheet ||
    sheet.rows.length >= CRUD_IMPORT_REQUIRED_FIELD_PRECHECK_MAX_ROWS
  ) {
    return [];
  }

  return getMissingRequiredImportMappings(sheet, importMappings.value);
});

const missingRequiredImportFieldLabels = computed(() =>
  missingRequiredImportMappings.value.map((mapping) => {
    const field = importableFields.value.find(
      (item) => String(item.key) === mapping.fieldKey,
    );

    return field?.label || mapping.fieldKey;
  }),
);

const importCanStart = computed(
  () =>
    Boolean(importSheet.value) &&
    importPreviewResult.value.records.length > 0 &&
    missingRequiredImportMappings.value.length === 0,
);

const importPreviewRows = computed(() =>
  importPreviewResult.value.records.slice(0, 20),
);

const importPreviewColumns = computed<TableColumnsType>(() =>
  importMappings.value
    .filter((mapping) => mapping.header)
    .map((mapping) => {
      const field = importableFields.value.find(
        (item) => String(item.key) === String(mapping.fieldKey),
      );

      return {
        dataIndex: mapping.fieldKey,
        key: mapping.fieldKey,
        title: field?.label || mapping.fieldKey,
        width: 140,
      };
    }),
);

const importTemplateDeletePermission = computed(() => {
  const methodPermissions = buildApiMethodPermissions(
    props.config.exportTemplateService,
    'delete',
  );

  return methodPermissions.length > 0
    ? methodPermissions
    : [
        'com.levin.oak.base:系统数据-导入导出模板::删除',
        '/ImportExportTemplate/delete',
      ];
});

const tableColumnPreferenceStorageKey = computed(() => {
  const routeKey =
    props.config.pageDisplaySettingCode ||
    pageEntryPath ||
    `${props.config.apiModuleBase || ''}${props.config.apiBase || ''}`;

  return getTableColumnPreferenceStorageKey(
    routeKey,
    activeListTableName.value,
  );
});

const allTableColumnsVisible = computed(
  () =>
    tableFields.value.length > 0 &&
    tableFields.value.every((field) =>
      isTableColumnVisible(String(field.key)),
    ),
);

const tableColumnsIndeterminate = computed(
  () =>
    !allTableColumnsVisible.value &&
    tableFields.value.some((field) =>
      isTableColumnVisible(String(field.key)),
    ),
);
const canCustomizeTableColumnsLocally = computed(() =>
  canUseLocalTableColumnSettings(
    pageDisplayConfig.value,
    tableFields.value.length,
    Boolean(pageDisplaySettingRecord.value),
  ),
);

const hasRowActionSlot = computed(() => Boolean(slots['row-actions']));
const pageDisplaySettingCode = computed(
  () =>
    props.config.pageDisplaySettingCode ||
    resolvePageDisplaySettingCode(pageEntryPath),
);
const displayDerived = computed(() => Boolean((route.meta as any).displayDerived));
const displayBaseSettingCode = computed(
  () => String((route.meta as any).displayBaseSettingCode || pageDisplaySettingCode.value || ''),
);
const pageDisplayScriptTestContext = computed(() => {
  // 脚本工作台复用列表运行时上下文；无列表数据时显式保留空 row/form。
  const firstRecord = dataSource.value[0] || {};
  return {
    form: firstRecord,
    org: buildOrganizationScriptContext(
      userStore.userInfo as Record<string, any> | undefined,
    ),
    row: firstRecord,
    tenant: getTenantScriptContext(),
    user: userStore.userInfo || {},
  };
});
const canManagePageDisplaySettings = computed(
  () =>
    isSuperAdminUser(userStore.userInfo) &&
    Boolean(pageDisplaySettingCode.value),
);
const pageDisplayAgentContext = {
  path: pageEntryPath,
  authorized: () => canManagePageDisplaySettings.value && isSuperAdminUser(userStore.userInfo) && pageActive.value &&
    (route.matched?.at(-1)?.aliasOf?.path || route.path) === pageEntryPath,
  save: async (payload: { config: CrudPageDisplayConfig; displayBaseOverride?: Record<string, any>; displayDefaultOverride?: Record<string, any>; scope: Record<string, unknown> }) => {
    const identity = JSON.stringify([userStore.userInfo?.id, pageDisplayContextKey.value]);
    const verify = () => {
      if (!pageDisplayAgentContext.authorized() || identity !== JSON.stringify([userStore.userInfo?.id, pageDisplayContextKey.value])) throw Error('页面配置账号或权限已变化，停止操作');
    };
    verify();
    const result = await savePageDisplaySettings(payload, verify);
    verify();
    return result;
  },
};

watch(
  [pageDisplaySettingCode, pageDisplayContextKey, canManagePageDisplaySettings, () => userStore.userInfo?.id],
  closePageDisplay,
);

const hasAvailableOperationColumn = computed(() =>
  shouldShowCrudOperationColumn({
    hasBuiltinDelete: dataSource.value.some(canShowBuiltinDelete),
    hasBuiltinDetail: dataSource.value.some(canShowBuiltinDetail),
    hasBuiltinEdit: dataSource.value.some(canShowBuiltinEdit),
    hasRowActionSlot: hasRowActionSlot.value,
    hasRowActions: dataSource.value.some(
      (record) => getRowActions(record).length > 0,
    ),
  }),
);
const hasConfiguredActionColumn = computed(
  () =>
    hasAvailableOperationColumn.value &&
    isPageDisplayHeaderVisible(CRUD_OPERATION_COLUMN_KEY),
);
const hasRightFixedGroup = computed(
  () =>
    hasConfiguredActionColumn.value ||
    orderedVisibleTableFields.value.some(
      (field) => getEffectiveTableColumnFixed(field) === 'right',
    ),
);
const showActionColumn = computed(() => hasConfiguredActionColumn.value);

const tableColumns = computed<TableColumnsType>(() => {
  const leftFixedHeaderKey =
    isCompactTable.value && hasLeftFixedGroup.value
      ? getTableFieldKey(
          orderedVisibleTableFields.value.find(
            (field) => getEffectiveTableColumnFixed(field) === 'left',
          )!,
        )
      : undefined;
  const rightFixedHeaderKey =
    isCompactTable.value && hasRightFixedGroup.value && !showActionColumn.value
      ? getTableFieldKey(
          orderedVisibleTableFields.value.findLast(
            (field) => getEffectiveTableColumnFixed(field) === 'right',
          )!,
        )
      : undefined;
  const renderFieldFixedToggle = (field: CrudFieldConfig) => {
    const key = getTableFieldKey(field);
    if (key === leftFixedHeaderKey)
      return renderCompactFixedHeaderToggle('left');
    if (key === rightFixedHeaderKey)
      return renderCompactFixedHeaderToggle('right');
    return null;
  };
  const defaultMaxColumnWidth = Number(
    pageDisplayConfig.value.list?.defaultMaxColumnWidth,
  );
  const defaultMinColumnWidth = Number(
    pageDisplayConfig.value.list?.defaultMinColumnWidth,
  );
  const minimumWidths = orderedVisibleTableFields.value.map((field) => {
    const header = getPageDisplayHeader(field.key);
    const configuredWidth = header?.width;
    const configuredMinWidth = header?.minWidth;
    return configuredWidth === 'auto' || !configuredWidth
      ? configuredMinWidth ||
          (Number.isFinite(defaultMinColumnWidth) && defaultMinColumnWidth > 0
            ? defaultMinColumnWidth
            : resolveDefaultTableColumnWidth(field) * designScale.value)
      : Math.max(configuredWidth, configuredMinWidth || 0);
  });
  const actionHeader = getPageDisplayHeader(CRUD_OPERATION_COLUMN_KEY);
  const actionMaxWidth =
    actionHeader?.maxWidth ||
    (Number.isFinite(defaultMaxColumnWidth) && defaultMaxColumnWidth > 0
      ? defaultMaxColumnWidth
      : Number.POSITIVE_INFINITY);
  const actionBaseWidth = operationWidth(
    actionHeader?.width,
    (actionFontSize.value * 16) / 14,
    tableAvailableWidth.value,
  );
  const actionWidth = showActionColumn.value
    ? Math.max(
        actionHeader?.minWidth || 0,
        Math.min(actionBaseWidth, actionMaxWidth),
      )
    : 0;
  const distributedWidths = distributeExtraTableWidth(
    minimumWidths,
    Math.max(tableAvailableWidth.value - actionWidth, 0),
  );
  const columns: TableColumnsType = orderedVisibleTableFields.value.map(
    (field, index) => {
      const header = getPageDisplayHeader(field.key);
      const maximumWidth =
        (field.tableMaxWidth && field.tableMaxWidth * designScale.value) ||
        header?.maxWidth ||
        (Number.isFinite(defaultMaxColumnWidth) && defaultMaxColumnWidth > 0
          ? defaultMaxColumnWidth
          : Number.POSITIVE_INFINITY);
      const defaultWidth = Math.min(
        distributedWidths[index] ?? resolveDefaultTableColumnWidth(field) * designScale.value,
        maximumWidth,
      );
      const width =
        temporaryTableColumnWidths.value[getTableFieldKey(field)] ??
        defaultWidth;
      const configuredMinimum =
        header?.minWidth ||
        (Number.isFinite(defaultMinColumnWidth) && defaultMinColumnWidth > 0
          ? defaultMinColumnWidth
          : 80);

      const sortable = isTableFieldSortable(field);
      const sortField = getTableSortField(field);
      const sortOrder = sortable &&
        (tableSorterState.columnKey ?? tableSorterState.field) === field.key &&
        tableSorterState.field === sortField ? tableSorterState.order : undefined;
      return {
        align: isNumericField(field) ? 'right' : undefined,
        dataIndex: field.key,
        fixed: resolveCompactTableColumnFixed(
          getEffectiveTableColumnFixed(field),
          isCompactTable.value,
          compactExpandedFixedSide.value,
        ),
        key: field.key,
        maxWidth: maximumWidth,
        minWidth: Math.min(configuredMinimum, width),
        resizable: index < orderedVisibleTableFields.value.length - 1,
        sorter: sortable,
        showSorterTooltip: false,
        sortField,
        sortOrder,
        // 重复首项让 Ant 按降序和升序循环，重置操作负责清除排序。
        sortDirections: sortable ? ['descend', 'ascend', 'descend'] as TableSortOrder[] : undefined,
        title: () =>
          h('span', { class: 'vben-crud-table-header-content' }, [
            h(CrudHeaderLabel, {
              label: field.label,
              text: getPageDisplayHeader(field.key)?.title || field.label,
            }),
            sortable && h(Tooltip, { title: sortOrder === 'descend' ? '点击升序' : '点击降序' }, {
              default: () => h('span', { class: 'inline-flex shrink-0 items-center', 'aria-hidden': true }, [
                sortOrder
                  ? h('span', { class: 'crud-sort-arrow' }, sortOrder === 'ascend' ? '↑' : '↓')
                  : h(IconifyIcon, { icon: 'lucide:arrow-up-down', class: 'crud-sort-idle' }),
              ]),
            }),
            renderFieldFixedToggle(field),
          ]),
        width,
      };
    },
  );

  if (showActionColumn.value) {
    columns.push({
      // 操作入口始终贴靠列表右侧，避免多列左固定调整后操作列落入普通滚动区。
      fixed: resolveCompactTableColumnFixed(
        'right',
        isCompactTable.value,
        compactExpandedFixedSide.value,
      ),
      key: CRUD_OPERATION_COLUMN_KEY,
      title:
        isCompactTable.value && hasRightFixedGroup.value
          ? () =>
              h('span', { class: 'vben-crud-table-header-content' }, [
                h('span', actionHeader?.title || '操作'),
                renderCompactFixedHeaderToggle('right'),
              ])
          : actionHeader?.title || '操作',
      width: actionWidth,
    });
  }

  // 普通列已完成服务端及本地排序，操作区只追加在最后。
  return columns;
});

// Ant 用表头的可视宽度和指针位移计算拖动值，最大值也必须使用同一坐标系。
const resizeColumns = computed(() => {
  const zoom = selectViewport.value.zoom;
  if (zoom === 1) return tableColumns.value;
  return tableColumns.value.map(column => {
    if (!column.resizable) return column;
    return {
      ...column,
      minWidth: typeof column.minWidth === 'number' ? column.minWidth * zoom : column.minWidth,
      maxWidth: typeof column.maxWidth === 'number' ? column.maxWidth * zoom : column.maxWidth,
    };
  });
});

function handleTableColumnResize(
  requestedWidth: number,
  column: { key?: number | string },
) {
  const fields = orderedVisibleTableFields.value;
  const targetIndex = fields.findIndex(
    (field) => getTableFieldKey(field) === String(column.key || ''),
  );
  if (targetIndex === -1 || targetIndex >= fields.length - 1) return;

  // 拖动只覆盖当前页面内存；列设置的本地存储和服务端展示设置均不参与。
  const visibleColumns = tableColumns.value.slice(0, fields.length);
  const renderedHeaders = [
    ...(listSectionRef.value?.querySelectorAll<HTMLTableCellElement>(
      '.vben-crud-table .ant-table-thead th:not(.ant-table-selection-column):not(.ant-table-cell-scrollbar)',
    ) || []),
  ];
  const currentWidths = visibleColumns.map((item, index) => {
    const field = fields[index];
    const savedWidth = field
      ? temporaryTableColumnWidths.value[getTableFieldKey(field)]
      : undefined;
    if (savedWidth !== undefined) return savedWidth;
    return (
      renderedHeaders[index]?.offsetWidth ||
      Number(item.width)
    );
  });
  const targetKey = getTableFieldKey(fields[targetIndex]!);
  if (temporaryResizeBaseline.value?.targetKey !== targetKey) {
    temporaryResizeBaseline.value = {
      targetKey,
      widths: currentWidths,
    };
  }
  const nextWidths = resizeTemporaryTableColumns(
    temporaryResizeBaseline.value.widths,
    visibleColumns.map((item) => Number(item.minWidth || 80)),
    visibleColumns.map((item) =>
      Number(item.maxWidth || Number.POSITIVE_INFINITY),
    ),
    targetIndex,
    viewportToLayout(requestedWidth),
  );
  temporaryTableColumnWidths.value = Object.fromEntries(
    fields.map((field, index) => [getTableFieldKey(field), nextWidths[index]!]),
  );
}

const tableFieldMap = computed(() =>
  Object.fromEntries(tableFields.value.map((field) => [field.key, field])),
);

const actionGroups = computed(() =>
  groupCrudOperationsByRecordRef(
    filterCrudOperationsByListTable(
      props.config.rowActions || [],
      activeListTableName.value,
    ),
  ),
);

const hasBatchActions = computed(() => actionGroups.value.batch.length > 0);

// 左右列表按钮统一登记稳定标识；插槽扩展显式接入，不扫描 DOM 或猜测按钮名称。
const listOperationCandidates = computed(() =>
  buildListOperationCandidates(
    actionGroups.value.toolbar,
    actionGroups.value.batch,
    props.config.listOperations,
  ),
);
function isListOperationVisible(key: string, baseVisible = true) {
  return resolveListOperationVisible({
    key,
    baseVisible,
    config: pageDisplayConfig.value.listOperations,
    isSuperAdmin: isSuperAdminUser(userStore.userInfo),
    context: {
      user: userStore.userInfo || {},
      org: buildOrganizationScriptContext(
        userStore.userInfo as Record<string, any> | undefined,
      ),
      tenant: getTenantScriptContext(),
    },
  });
}

function isCustomListOperationVisible(
  action: CrudRowAction,
  kind: 'batch' | 'toolbar',
) {
  const key = getListOperationKey(action, kind);
  return !key || isListOperationVisible(key);
}

function resolveCrudPath(
  path: CrudPathConfig | undefined,
  fallback: string,
  values: GenericRecord,
  editingRecordValue: GenericRecord | null,
) {
  return typeof path === 'function'
    ? path(values, editingRecordValue)
    : path || fallback;
}

const rowSelection = computed(() => {
  if (!hasBatchActions.value) {
    return undefined;
  }

  return {
    selectedRowKeys: selectedRowKeys.value,
    onChange: (
      nextSelectedRowKeys: Array<number | string>,
      nextSelectedRows: GenericRecord[],
    ) => {
      selectedRowKeys.value = nextSelectedRowKeys;
      selectedRows.value = nextSelectedRows;
      captureListTableState();
    },
  };
});

const canQuery = computed(
  () =>
    props.config.allowQuery !== false &&
    hasPermission(
      props.config.queryPermission ||
        buildCrudOperationPermissions(props.config, 'list'),
    ),
);

const loadedTables = reactive(new Set<string>());
const listPending = computed(() => pageActive.value && canQuery.value && (loading.value || !autoSearchReady.value));
// 普通查询失败时限制旧行操作，允许通过表头、分页或刷新恢复。
const listLocked = computed(() => listPending.value || (!!listError.value && !sortFailed.value));
const showListLoading = ref(false);
watch(listPending, (pending, _, cleanup) => {
  showListLoading.value = false;
  if (!pending) return;
  const timer = setTimeout(() => { showListLoading.value = true; }, 150);
  cleanup(() => clearTimeout(timer));
}, { immediate: true });

// 账号或授权变化时同步废弃当前请求和各页签缓存，避免旧行进入下一次加载。
function clearListContext() {
  listRequestGeneration++;
  loading.value = false;
  dataSource.value = [];
  selectedRowKeys.value = [];
  selectedRows.value = [];
  pagination.current = 1;
  pagination.total = 0;
  loadedTables.clear();
  for (const key of Object.keys(listTableStates)) delete listTableStates[key];
  for (const key of Object.keys(cursorStates)) cursorStates[key] = createCrudCursorState();
}
function reloadListContext() {
  const started = loading.value || autoSearchReady.value;
  clearListContext();
  const generation = listRequestGeneration;
  if (!started) return;
  void nextTick(() => {
    if (!listUnmounted && generation === listRequestGeneration && canQuery.value) void loadList();
  });
}
watch(
  [() => userStore.userInfo?.id, () => userStore.userInfo?.tenantId,
    () => JSON.stringify(accessStore.accessCodes), canQuery],
  reloadListContext,
  { flush: 'sync' },
);
let listPolicyEpoch = getDataAttrPolicyEpoch();
onUnmounted(subscribeDataAttrPolicyInvalidation(() => {
  if (listPolicyEpoch === getDataAttrPolicyEpoch()) return;
  listPolicyEpoch = getDataAttrPolicyEpoch();
  reloadListContext();
}));

// HTTP 路径只用于发送请求；按钮授权只采用 API 声明，避免菜单域通配符误匹配路径。
const canCreate = computed(
  () =>
    props.config.allowCreate !== false &&
    canShowActiveBuiltinAction('create') &&
    hasPermission(
      props.config.createPermission ||
        buildCrudOperationPermissions(props.config, 'create'),
    ),
);

const showCreateButton = computed(
  () =>
    props.config.createButtonVisible !== false &&
    canCreate.value &&
    isListOperationVisible('builtin:create'),
);

const canImport = computed(() => {
  const apiService = props.config.apiService;

  if (!apiService || typeof apiService.batchCreate !== 'function') {
    return false;
  }

  return hasPermission(buildApiMethodPermissions(apiService, 'batchCreate'));
});

const canRetrieve = computed(
  () =>
    props.config.allowRetrieve !== false &&
    canShowActiveBuiltinAction('retrieve') &&
    hasPermission(
      props.config.detailPermission ||
        buildCrudOperationPermissions(props.config, 'retrieve'),
    ),
);

const canDelete = computed(
  () =>
    props.config.allowDelete !== false &&
    canShowActiveBuiltinAction('delete') &&
    hasPermission(
      props.config.deletePermission ||
        buildCrudOperationPermissions(props.config, 'delete'),
    ),
);

const canEdit = computed(
  () =>
    props.config.allowEdit !== false &&
    canShowActiveBuiltinAction('edit') &&
    hasPermission(
      props.config.editPermission ||
        buildCrudOperationPermissions(props.config, 'update'),
    ),
);

const actionDisplayCandidates = computed<CrudPageDisplayActionCandidate[]>(
  () => {
    const candidates: CrudPageDisplayActionCandidate[] = [];
    if (canRetrieve.value) {
      candidates.push({
        key: CRUD_ROW_ACTION_DETAIL_KEY,
        label: props.config.retrieveLabel || '详情',
      });
    }
    if (canEdit.value) {
      candidates.push({ key: CRUD_ROW_ACTION_EDIT_KEY, label: '编辑' });
    }
    if (canDelete.value) {
      candidates.push({ key: CRUD_ROW_ACTION_DELETE_KEY, label: '删除' });
    }
    for (const action of actionGroups.value.row) {
      candidates.push({
        key: getCrudRowActionDisplayKey(action),
        label: action.label,
      });
    }
    return candidates;
  },
);

const autoSearchEnabled = computed(() => {
  const value = pageDisplayConfig.value.query?.autoSearch as unknown;
  return value === true || value === 'true';
});
const singleTextQueryAutoSearchEnabled = computed(() =>
  shouldUseSingleTextQueryAutoSearch(
    searchFields.value,
    autoSearchEnabled.value,
  ),
);
const queryCollapsedRows = computed(() =>
  resolveQueryCollapsedRows(pageDisplayConfig.value),
);

const naturalQuery = computed(() => inlineQuery.value ||
  (!searchExpanded.value && queryCollapsedRows.value === 1) ||
  pageDisplayConfig.value.query?.multiRowLayout === 'natural');
watch(pageDisplayConfig, () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event('levin:form-presentation-reset')); }, { deep: true, flush: 'post' });
const queryNativeWidths = ref<Record<string, number>>({});
const queryActionWidth = ref(96);
const queryDisclosureWidth = ref(32);
const searchActionsRef = ref<HTMLElement>();
const queryPanelPlan = computed(() => queryPanelLayout(
  searchPanelWidth.value / designScale.value / 16,
  searchFieldItems.value.map(item=>item.kind==='range'?2:1),
));
const effectiveSearchCollapsedCount = computed(() => {
  if(!naturalQuery.value || (!inlineQuery.value && queryCollapsedRows.value !== 1))return queryCollapsedRows.value==='all'?searchFieldItems.value.length:queryPanelPlan.value.visible;
  return inlineQueryVisibleCount(
    searchFieldItems.value.map(item=>queryNativeWidths.value[item.key]??(stableSearchWidth(item))),
    searchPanelWidth.value/designScale.value,queryActionWidth.value,queryDisclosureWidth.value);
});
const showAdvancedSearchToggle = computed(() => searchExpanded.value ||
  searchFieldItems.value.length>effectiveSearchCollapsedCount.value);
const visibleSearchFieldItems = computed(() => searchExpanded.value || (!inlineQuery.value && queryCollapsedRows.value==='all')
  ? searchFieldItems.value : searchFieldItems.value.slice(0,effectiveSearchCollapsedCount.value));
const renderedSearchFieldItems = computed(()=>inlineQuery.value?searchFieldItems.value:visibleSearchFieldItems.value);

// 只有当前列表的实体映射可以成为排序目标。配置中的表达式不会直接进入请求。
const sortTargets = computed(() => {
  const fields = new Map(
    effectiveFields.value.map((field) => [field.key, field]),
  );
  return Object.entries(dataAttrAccess.listSortFields() ?? {}).flatMap(
    ([key, meta]) => {
      const field = fields.get(key);
      if (
        !field ||
        field.sortable === false ||
        field.hasBackingField === false ||
        !isFieldVisible(field) ||
        !platformAllows('list', key) ||
        !headerRoleAllows(getPageDisplayHeader(key)) ||
        !(meta.permissionFields?.length ? meta.permissionFields : [key]).every((path) => dataAttrAccess.allowed('list', 'input', path) && dataAttrAccess.allowed('list', 'output', path)) ||
        !dataAttrAccess.allowed('list', 'output', field) ||
        !dataAttrAccess.allowed('list', 'output', key)
      )
        return [];
      return [
        {
          value: key,
          label: field.label || key,
          stringLength: meta.stringLength,
          permissionFields: meta.permissionFields,
        },
      ];
    },
  );
});
const sortTargetMap = computed(
  () => new Map(sortTargets.value.map((target) => [target.value, target])),
);

function getTableSortField(field: CrudFieldConfig) {
  const header = getPageDisplayHeader(field.key);
  if (header?.virtual)
    return header.sortField
      ? `${props.config.sortFieldPrefix || ''}${header.sortField}`
      : '';
  return field.sortField || `${props.config.sortFieldPrefix || ''}${field.key}`;
}

function isTableFieldSortable(field: CrudFieldConfig) {
  const header = getPageDisplayHeader(field.key);
  const name = getTableSortField(field);
  const prefix = props.config.sortFieldPrefix;
  const target = sortTargetMap.value.get(
    prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name,
  );
  if (!target || !(target.permissionFields?.length ? target.permissionFields : [name]).every((path) => dataAttrAccess.allowed('list', 'input', path) && dataAttrAccess.allowed('list', 'output', path))) return false;
  return header?.virtual
    ? header.sortable === true
    : isCrudTableFieldSortable(field, header?.sortable, target);
}

// 表单列数和推荐宽度按设计单位计算，DOM 测量值只在边界处转换一次。

const logicalViewport=computed(()=>({width:viewportWidth.value,height:viewportHeight.value}));
function modalHeightLimit(value?:string) {
  const limit = getConfiguredModalMaxWidthPx(value || DEFAULT_CONTENT_MODAL_MAX_HEIGHT,
    effectiveFontSize.value,logicalViewport.value,'height');
  return Math.min(limit || viewportHeight.value * .9,viewportHeight.value * .9)+'px';
}
function getModalAvailableWidth() {
  const configuredMaxWidth =
    getConfiguredModalMaxWidthPx(configuredFormModalWidth.value, effectiveFontSize.value,logicalViewport.value) || 1280 * designScale.value;

  return Math.min(viewportWidth.value * 0.8, configuredMaxWidth);
}

// 初次展示后缓存控件尺寸；输入和动态提示只改文案，不改变已确定的宽度。
const stableControlWidths = new Map<string, number>();
const presentationWidthRevision = ref(0);
watch([pageDisplayConfig, effectiveFontSize, actionFontSize, viewportWidth, searchPanelWidth, activeListTableKey], () => {
  stableControlWidths.clear();
  presentationWidthRevision.value++;
}, { deep: true, flush: 'sync' });
watch(modalOpen, (open) => {
  if (open) {
    for (const key of stableControlWidths.keys()) if (!key.startsWith('query:')) stableControlWidths.delete(key);
    presentationWidthRevision.value++;
  }
}, { flush: 'sync' });
function stableControlWidth(view: string, key: string, measure: () => number) {
  void presentationWidthRevision.value;
  const identity = `${view}:${key}`;
  if (!stableControlWidths.has(identity)) stableControlWidths.set(identity, measure());
  return stableControlWidths.get(identity)!;
}
function stableSearchWidth(item: SearchFieldItem) {
  if (item.kind === 'field' && hasSearchFieldSlot(item.field) && queryNativeWidths.value[item.key]) return queryNativeWidths.value[item.key]!;
  const base = stableControlWidth('query', item.key, () => {
    const text = item.kind === 'field' ? getPlaceholder(item.field, 'query') || searchFieldName(item) : getRangePlaceholders(item).join(' 至 ');
    return measureQueryText(text) + (getSearchFieldLabel(item) ? measureQueryText(searchFieldName(item)) : 0) + 52;
  });
  if (item.kind === 'range') {
    return Math.max(base, naturalQueryRangeWidth(item.format, measureQueryText));
  }
  if (
    item.kind === 'field' &&
    (item.field.type === 'date' ||
      item.field.type === 'datetime' ||
      item.field.type === 'time')
  ) {
    return Math.max(
      base,
      naturalQuerySingleWidth(item.field.type, measureQueryText),
    );
  }
  return base;
}

let queryTextCanvas: HTMLCanvasElement | undefined;
function measureQueryText(text: string) {
  if (typeof document === 'undefined') return text.length * 14;
  queryTextCanvas ??= document.createElement('canvas');
  const context = queryTextCanvas.getContext('2d');
  if (!context) return text.length * 14;
  const input = searchPanelRef.value?.querySelector('input');
  const style = getComputedStyle(input || searchPanelRef.value || document.body);
  // Canvas 字形测量使用当前主题的布局像素，界面尺寸仍按 rem 输出。
  const measurementFont = `${style.fontWeight} ${toFixedPx(actionFontSize.value)} ${style.fontFamily}`;
  context.font = measurementFont;
  return Math.ceil(context.measureText(text).width / designScale.value);
}
const queryActionsStyle = computed(() => {
  if (naturalQuery.value) return undefined;
  const columns = searchColumnCount.value;
  const used = visibleSearchFieldItems.value.reduce((total, item) => {
    const span = Math.min(columns, item.kind === 'range' ? 2 : 1);
    if (total % columns + span > columns) total += columns - total % columns;
    return total + span;
  }, 0);
  return { gridColumn: `span ${columns - used % columns}` };
});
const searchColumnCount = computed(() => {
  const minimum = Math.max(1, ...visibleSearchFieldItems.value.map(item => {
    return stableSearchWidth(item) / (item.kind === 'range' ? 2 : 1);
  }));
  const fitting = Math.max(1, Math.floor((searchPanelWidth.value / designScale.value + 16) / (minimum + 16)));
  return Math.min(queryPanelPlan.value.columns, fitting);
});
const searchGridStyle = computed(()=>({gridTemplateColumns:`repeat(${searchColumnCount.value}, minmax(0, 1fr))`}));
// 用稳定的自然宽度分配单行余量，不读取放大后的 DOM 作为下一轮基准。
const singleRowSearchScale = computed(() => {
  if (!naturalQuery.value) return 1;
  return singleRowQueryScale(
    visibleSearchFieldItems.value.map(item => ({
      width: Math.max(80, stableSearchWidth(item)),
      fixed: item.kind === 'field' && hasSearchFieldSlot(item.field),
    })),
    searchPanelWidth.value / designScale.value,
    queryActionWidth.value + (showAdvancedSearchToggle.value ? queryDisclosureWidth.value : 0),
  );
});

function getSearchItemStyle(item:SearchFieldItem) {
  if(naturalQuery.value) {
    const grow = visibleSearchFieldItems.value.includes(item) && !(item.kind === 'field' && hasSearchFieldSlot(item.field));
    return { width: `${Math.max(80, stableSearchWidth(item)) * (grow ? singleRowSearchScale.value : 1) / 16}rem`, maxWidth: '100%' };
  }
  const style:Record<string,string|number>={};
  if(item.kind==='range')style.gridColumn=`span ${Math.min(2,searchColumnCount.value)}`;
  if(searchExpanded.value && item.kind==='field'){
    const group=getPageDisplayField('query',item.field.key)?.layoutGroup;
    const index=visibleSearchFieldItems.value.indexOf(item),prev=visibleSearchFieldItems.value[index-1];
    const previousGroup=prev?.kind==='field'?getPageDisplayField('query',prev.field.key)?.layoutGroup:undefined;
    if(group&&shouldStartQueryGroupOnNewLine(group,previousGroup))style.gridColumnStart=1;
  }
  return style;
}

const wizardNavigationWidth = computed(() =>
  getWizardNavigationWidth(wizardActive.value, viewportWidth.value),
);

const formColumnCount = computed(() => {
  // 先按普通表单计算列数，再仅在视口不足以容纳导航时安全回落。
  const normalWidth = getModalAvailableWidth() / designScale.value;
  const availableWidth = viewportWidth.value / designScale.value;
  const normalColumns = resolveFormColumnCount({
    configuredMaxColumns: singlePageForm.value?.columns ?? props.config.formMaxColumns,
    minimumItemCount: singlePageForm.value?.fields.length,
    fields: visibleFormFields.value,
    modalAvailableWidth: normalWidth,
    viewportHeight: viewportHeight.value / designScale.value,
    viewportWidth: availableWidth,
  });
  const minimum = Math.max(1, ...visibleFormFields.value.map(field => {
    const base = stableControlWidth(
      editingRecord.value ? 'edit' : 'create',
      field.key,
      () => measureQueryText(getPlaceholder(field) || getFormFieldLabel(field)) + 52,
    );
    const dateMinimum =
      field.type === 'date' ||
      field.type === 'datetime' ||
      field.type === 'time'
        ? naturalQuerySingleWidth(field.type, measureQueryText)
        : 0;
    return Math.max(base, dateMinimum) / getFormFieldColumnSpan(field, normalColumns);
  }));
  const fitting = Math.max(1, Math.floor((normalWidth + 16) / (minimum + 16)));
  return resolveWizardFormColumns(
    Math.min(normalColumns, fitting),
    normalWidth,
    availableWidth,
    wizardNavigationWidth.value,
  );
});

const formGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${formColumnCount.value}, minmax(0, 1fr))`,
  margin: '0 auto',
  maxWidth: toDesignRem(getFormGridContentMaxWidth(formColumnCount.value)),
  width: '100%',
}));

const formContainerStyle = computed(() => ({
  maxWidth: '100%',
  width: '100%',
}));

function getFormItemStyle(field: CrudFieldConfig) {
  const columns = formColumnCount.value;
  const span = getFormFieldColumnSpan(field, columns);
  const style: Record<string, number | string> = {};

  if (span > 1) {
    style.gridColumn = field.layoutNewRow
      ? `1 / span ${span}`
      : `span ${span} / span ${span}`;
  } else if (field.layoutNewRow) {
    style.gridColumnStart = 1;
  }

  return Object.keys(style).length > 0 ? style : undefined;
}

function shouldFormItemSpanFullRow(field: CrudFieldConfig) {
  return shouldFormFieldSpanFullRow(field);
}

function shouldFormItemSpanTwoColumns(field: CrudFieldConfig) {
  return (
    getFormFieldColumnSpan(field, formColumnCount.value) === 2 &&
    !shouldFormFieldSpanFullRow(field)
  );
}

function isDefaultCrudModalWidth(configuredWidth: number | string | undefined) {
  return (
    configuredWidth === undefined ||
    String(configuredWidth).trim() === DEFAULT_CRUD_MODAL_WIDTH
  );
}

const activeFormModalConfig = computed(
  () => pageDisplayConfig.value[editingRecord.value ? 'edit' : 'create'],
);
const configuredFormModalWidth = computed(
  () => activeFormModalConfig.value?.modalMaxWidth || props.config.modalWidth,
);

const resolvedModalMaxWidthPx = computed(() => {
  const recommendedWidth = getFormModalRecommendedMaxWidth(
    formColumnCount.value,
  );
  const configuredWidth = configuredFormModalWidth.value;

  // 配置宽度约束原表单；分步导航作为额外空间，外层仍受视口约束。
  return (
    resolveFormModalMaxWidth({
      configuredMaxWidth: isDefaultCrudModalWidth(configuredWidth)
        ? undefined
        : getConfiguredModalMaxWidthPx(configuredWidth, effectiveFontSize.value,logicalViewport.value),
      recommendedWidth: recommendedWidth * designScale.value,
      strict:
        activeFormModalConfig.value?.modalMaxWidth === undefined &&
        props.config.modalWidthStrict,
    }) + wizardNavigationWidth.value * designScale.value
  );
});

const modalMaxWidth = computed(() => {
  // 左侧导航使用额外屏幕空间，留出两侧安全边距；普通表单保留原上限。
  if (wizardNavigationWidth.value > 0) {
    return `min(calc(var(--admin-interface-viewport-width, 100vw) - 2rem), ${resolvedModalMaxWidthPx.value}px)`;
  }
  return `min(calc(var(--admin-interface-viewport-width, 100vw) * 0.8), ${resolvedModalMaxWidthPx.value}px)`;
});

const formHeightLimit = computed(() => modalHeightLimit(activeFormModalConfig.value?.modalMaxHeight));
const modalStyle = computed(() => ({
  // 头尾保留在可见区域，正文只使用外框内余下的高度。
  top: modalLength('min(6.25rem, 5vh)'),
  maxHeight: formHeightLimit.value,
  '--crud-shell-height': formHeightLimit.value,
  maxWidth: modalMaxWidth.value,
}));
const fittedBodyStyle = { minHeight: 0, overflowY: 'auto' } as const;
const modalBodyStyle = {
  ...DEFAULT_CONTENT_MODAL_BODY_STYLE,
  maxHeight: modalLength(DEFAULT_CONTENT_MODAL_BODY_STYLE.maxHeight),
};
const modalGradientVariables = computed(() => {
  const navigation = preferences.navigation;
  const endColor = navigation.gradientEndColor || '#fff4f5';

  return {
    '--crud-gradient-end-color': endColor,
    '--crud-gradient-transition-color':
      navigation.gradientTransitionColorEnabled
        ? navigation.gradientTransitionColor || endColor
        : endColor,
  };
});
// 模式来自各表单的独立区域配置，不再检查总渐变开关。
function hasBackground(target: 'crudCreateForm' | 'crudEditForm' | 'crudDetailForm') {
  const value = surfaceGradientValue(preferences, target);
  return !isDark.value && (value.enabled || value.solidEnabled);
}
const formModalWrapClass = computed(() => editingRecord.value
  ? hasBackground('crudEditForm') ? 'vben-crud-form-modal--edit' : undefined
  : hasBackground('crudCreateForm') ? 'vben-crud-form-modal--create' : undefined);
const detailModalWrapClass = computed(() => hasBackground('crudDetailForm') && actionResultMode.value === 'showForm' ? 'vben-crud-detail-form-modal' : undefined);
function formBackground(wrapClass?: string) {
  const target = wrapClass?.includes('detail') ? 'crudDetailForm' : wrapClass?.includes('--edit') ? 'crudEditForm' : 'crudCreateForm';
  return { backgroundColor: 'hsl(var(--background))', backgroundImage: surfaceBackgroundImage(surfaceGradientValue(preferences, target), target) };
}
const modalGradientBackground = computed(() => formBackground(formModalWrapClass.value));
const detailGradientBackground = computed(() => formBackground(detailModalWrapClass.value));
const formModalBodyStyle = computed(() => ({
  ...fittedBodyStyle,
  ...(formModalWrapClass.value ? modalGradientBackground.value : {}),
}));
const detailModalBodyStyle = computed(() => ({
  ...(actionResultMode.value === 'showForm' ? fittedBodyStyle : modalBodyStyle),
  ...(detailModalWrapClass.value ? detailGradientBackground.value : {}),
}));
function renderGradientModal(
  wrapClass: string | undefined,
  originVNode: VNode,
) {
  return wrapClass
    ? cloneVNode(originVNode, {
        class: [originVNode.props?.class, wrapClass],
        style: [originVNode.props?.style, formBackground(wrapClass)],
      })
    : originVNode;
}
function renderFormModal({ originVNode }: { originVNode: VNode }) {
  return renderGradientModal(formModalWrapClass.value, originVNode);
}
function renderDetailModal({ originVNode }: { originVNode: VNode }) {
  return renderGradientModal(detailModalWrapClass.value, originVNode);
}
function applyGradientModalBackground(wrapClass: string | undefined) {
  if (!wrapClass || typeof document === 'undefined') {
    return;
  }

  nextTick(() => {
    const modalContents = document.querySelectorAll<HTMLElement>(
      `.${wrapClass} .ant-modal-content, .ant-modal-content.${wrapClass}`,
    );
    const { backgroundColor, backgroundImage } = formBackground(wrapClass);

    for (const content of modalContents) {
      content.style.backgroundColor = backgroundColor;
      content.style.backgroundImage = backgroundImage;

      for (const section of content.querySelectorAll<HTMLElement>(
        '.ant-modal-header, .ant-modal-body, .ant-modal-footer',
      )) {
        section.style.background = 'transparent';
      }
    }
  });
}
watch([modalOpen, formModalWrapClass], ([isOpen, wrapClass]) => {
  if (isOpen) {
    applyGradientModalBackground(wrapClass);
  }
});
watch([actionResultOpen, detailModalWrapClass], ([isOpen, wrapClass]) => {
  if (isOpen) {
    applyGradientModalBackground(wrapClass);
  }
});

const modalWidth = computed(() => modalMaxWidth.value);

function handleViewportResize() {
  viewportWidth.value = window.innerWidth / interfaceZoom();
  viewportHeight.value = window.innerHeight / interfaceZoom();
  updateSearchPanelWidth();
  setListTableTabsPosition(listTableTabsPosition.x, listTableTabsPosition.y);
  updateTableScrollY();
}

function handleInterfaceScaleChange() {
  temporaryResizeBaseline.value = null;
  handleViewportResize();
}

let listSectionResizeObserver: null | ResizeObserver = null;
let searchPanelResizeObserver: null | ResizeObserver = null;

function updateSearchPanelWidth() {
  // 工具栏内按外层可用宽度算折叠列数，避免在两个容器之间反复切换。
  const panel = searchPanelRef.value || listSectionRef.value;
  if (!panel || !panel.clientWidth) {
    searchPanelWidth.value = viewportWidth.value;
    return;
  }
  const style = getComputedStyle(panel);
  searchPanelWidth.value = getSearchContentWidth(
    panel.clientWidth,
    Number.parseFloat(style.paddingLeft) || 0,
    Number.parseFloat(style.paddingRight) || 0,
  );
  if(inlineQuery.value){
    const scale=interfaceZoom()*designScale.value;
    const measured:Record<string,number>={};
    for(const el of panel.querySelectorAll<HTMLElement>('[data-query-item]')){
      const outer=(el.closest('.ant-form-item')||el) as HTMLElement;
      const declared = el.querySelector<HTMLElement>('[data-query-inline-width]')?.dataset.queryInlineWidth;
      measured[el.dataset.queryItem!]=Number(declared)||Number(el.dataset.queryBaseWidth)||outer.getBoundingClientRect().width/scale;
    }
    if(JSON.stringify(measured)!==JSON.stringify(queryNativeWidths.value))queryNativeWidths.value=measured;
  }
  const controls = searchActionsRef.value?.firstElementChild;
  if (controls) {
    const style = getComputedStyle(controls);
    const gap = /flex|grid/.test(style.display) ? Number.parseFloat(style.columnGap) || 0 : 0;
    const buttons = [...controls.children].filter(el => el.getClientRects().length).map(el => {
      const css = getComputedStyle(el);
      return {
        width: el.getBoundingClientRect().width,
        margin: (Number.parseFloat(css.marginLeft) || 0) + (Number.parseFloat(css.marginRight) || 0),
        toggle: el.classList.contains('crud-query-toggle'),
      };
    });
    const sizes = queryActionSizes(buttons, gap, interfaceZoom(), designScale.value);
    if (sizes.disclosure !== undefined) queryDisclosureWidth.value = sizes.disclosure;
    if (Math.abs(queryActionWidth.value - sizes.base) > 0.5) queryActionWidth.value = sizes.base;
  }
  if (inlineQuery.value) scheduleInlineQueryFitCheck();
}

let inlineQueryLayoutCheckScheduled = false;

function fallbackInlineQueryToPanel() {
  inlineQueryFallback.value = true;
}

function scheduleInlineQueryFitCheck() {
  if (!inlineQuery.value || inlineQueryLayoutCheckScheduled) return;
  inlineQueryLayoutCheckScheduled = true;
  void nextTick(() => {
    inlineQueryLayoutCheckScheduled = false;
    if (!inlineQuery.value || !inlineQueryLayoutNeedsFallback()) return;
    fallbackInlineQueryToPanel();
  });
}

/** 获取当前行内查询区域里真正可见的文字和控件矩形，排除收起后仍离屏参与测宽的字段。 */
function collectInlineQueryVisibleRects(panel: HTMLElement) {
  const textRects: QueryRowRect[] = [];
  const controlRects: QueryRowRect[] = [];
  const add = (target: QueryRowRect[], rect: DOMRect) => {
    if (rect.width > 0.5 && rect.height > 0.5)
      target.push({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left });
  };
  const hidden = (element: Element) => {
    const style = getComputedStyle(element);
    return style.display === 'none' || style.visibility === 'hidden';
  };
  const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.textContent?.trim()) continue;
    const parent = node.parentElement;
    if (!parent || hidden(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) add(textRects, rect);
  }
  for (const element of panel.querySelectorAll<HTMLElement>(
    'input, textarea, select, button, .ant-select-selector, .ant-picker, .ant-input-number, .ant-checkbox-wrapper, .ant-radio-wrapper, .ant-switch',
  )) {
    if (hidden(element)) continue;
    add(controlRects, element.getBoundingClientRect());
  }
  return { textRects, controlRects };
}

function inlineQueryLayoutNeedsFallback() {
  const panel = searchPanelRef.value;
  if (!panel) return false;
  const { textRects, controlRects } = collectInlineQueryVisibleRects(panel);
  if (!textRects.length && !controlRects.length) return false;
  if (inlineQueryRectsSpanMultipleRows([...textRects, ...controlRects])) return true;
  return inlineQueryRectsOverflowHorizontally(controlRects, panel.getBoundingClientRect());
}

function getElementOuterHeight(element: Element | null) {
  if (!(element instanceof HTMLElement)) {
    return 0;
  }

  const style = window.getComputedStyle(element);
  const marginTop = Number.parseFloat(style.marginTop) || 0;
  const marginBottom = Number.parseFloat(style.marginBottom) || 0;

  return element.getBoundingClientRect().height / interfaceZoom() + marginTop + marginBottom;
}

const fitPagedList = computed(() =>
  !tableFullscreen.value && !listHeightPolicy.value.showAllPageRows,
);

const remainingHeight = ref<number>();
const pageHeightStyle = computed(() => remainingHeight.value === undefined ? undefined : {
  minHeight: 0,
  [CSS_VARIABLE_LAYOUT_CONTENT_HEIGHT]: `${remainingHeight.value / effectiveFontSize.value}rem`,
});

const fittedPage = computed(() =>
  pageActive.value && fitPagedList.value && !props.embedded && !props.fitParent
    ? crudPageRef.value : null,
);
watch(
  [fittedPage, effectiveFontSize, viewportHeight],
  ([page], _, onCleanup) => {
    remainingHeight.value = undefined;
    if (!page || typeof ResizeObserver === 'undefined') return;
    const stop = observeListViewport(page, (height) => {
      remainingHeight.value = height;
    }, interfaceZoom);
    if (stop) onCleanup(stop);
  },
  { flush: 'post' },
);

function availableBodyHeight(table: HTMLElement) {
  const zoom = interfaceZoom();
  const rect = table.getBoundingClientRect();
  const header = table.querySelector('.ant-table-header') || table.querySelector('.ant-table-thead');
  let bottom = listHeightPolicy.value.showAllPageRows
    ? crudPageRef.value?.getBoundingClientRect().bottom ?? rect.bottom
    : rect.bottom;
  // 短页卡片会随行数收缩，不能用它的当前高度限制下一页或首次分页测量。
  if (fitPagedList.value && crudPageRef.value && listSectionRef.value) {
    const style = getComputedStyle(listSectionRef.value);
    const inset = parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth);
    const page = crudPageRef.value;
    const pageStyle = getComputedStyle(page);
    const pageInset = parseFloat(pageStyle.paddingBottom) + parseFloat(pageStyle.borderBottomWidth);
    // 主工作区短卡片不能用自身自然高度当表体上限，否则分页高度被重复扣除。
    const main = page.closest<HTMLElement>('main');
    const mainBottom = main?.getBoundingClientRect().bottom || window.innerHeight;
    bottom = Math.max(page.getBoundingClientRect().bottom, mainBottom) - (pageInset + inset) * zoom;
  }
  const bodyTop = table.querySelector('.ant-table-body, .ant-table-tbody')?.getBoundingClientRect().top ??
    rect.top + (getElementOuterHeight(header) || TABLE_HEADER_HEIGHT) * zoom;
  // Ant 在首次请求前没有总数，分页栏尚未挂载，按标准控件高度和 0.5rem 上边距预留。
  const footer = getElementOuterHeight(cursorMode.value
    ? listSectionRef.value?.querySelector('.crud-cursor-footer') ?? null
    : table.querySelector('.ant-pagination')) ||
    antTypography(effectiveFontSize.value, preferences.theme?.antBodyMin).controlHeight + effectiveFontSize.value * 0.5;
  return (Math.min(bottom, window.innerHeight) - bodyTop) / zoom - footer;
}

function updateTableScrollY() {
  nextTick(() => {
    const section = listSectionRef.value;
    if (!section) {
      return;
    }

    const table = section.querySelector<HTMLElement>('.vben-crud-table');
    if (!table || !table.clientWidth) return;
    const rect = table.getBoundingClientRect();
    // 只在视觉坐标进入布局时除以 zoom；Ant 的 scroll.y 和 CSS 外边距使用布局像素。
    const zoom = interfaceZoom();
    const visibleWidth = window.innerWidth - Math.max(0, rect.left);
    tableAvailableWidth.value = Math.max(0, Math.min(rect.width, visibleWidth)) / zoom;
    if (listHeightPolicy.value.showAllPageRows) return;

    const independentQuery = fitPagedList.value &&
      crudPageRef.value?.querySelector(':scope > .vben-crud-search-section');
    // 查询条件超出可用高度时，至少保留一行及滚动条，避免表体缩为一条线。
    const minBody = independentQuery ? effectiveFontSize.value * 4.25 : 1;
    tableScrollY.value = Math.max(minBody, Math.floor(availableBodyHeight(table)));
  });
}

function renderPaginationTotal(total: number, range: [number, number]) {
  if (total <= 0) {
    return '共 0 条';
  }

  return `第 ${range[0]}-${range[1]} 条 / 共 ${total} 条`;
}

function getListTableTitle(
  table: CrudListTableConfig | undefined,
  index: number,
) {
  const title =
    table?.title ||
    table?.name ||
    table?.label ||
    table?.key ||
    `列表${index + 1}`;

  return String(title).trim() || `列表${index + 1}`;
}

function getListTableBuiltinActionFlag(
  table: CrudListTableConfig | undefined,
  action: CrudBuiltinAction,
) {
  if (!table) {
    return undefined;
  }

  if (action === 'create') {
    return table.allowCreate;
  }

  if (action === 'retrieve') {
    return table.allowRetrieve;
  }

  if (action === 'edit') {
    return table.allowEdit;
  }

  return table.allowDelete;
}

function isDefaultListTable(table: CrudListTableConfig | undefined) {
  return (
    !table ||
    table.key === 'default' ||
    table.key === 'list' ||
    (table.tableName || 'default') === 'default'
  );
}

function canShowActiveBuiltinAction(action: CrudBuiltinAction) {
  if (!hasListTableTabs.value) {
    return true;
  }

  const configured = getListTableBuiltinActionFlag(
    activeListTable.value,
    action,
  );

  if (configured !== undefined) {
    return configured;
  }

  return isDefaultListTable(activeListTable.value);
}

function clampListTableTabsPosition(x: number, y: number) {
  const page = crudPageRef.value;
  const tabs = listTableTabsRef.value;

  if (!page || !tabs) {
    return {
      x: Math.max(LIST_TABLE_TABS_EDGE_PADDING, x),
      y: Math.max(LIST_TABLE_TABS_EDGE_PADDING, y),
    };
  }

  const pageRect = page.getBoundingClientRect();
  const tabsRect = tabs.getBoundingClientRect();
  const maxX = Math.max(
    LIST_TABLE_TABS_EDGE_PADDING,
    (pageRect.width - tabsRect.width) / interfaceZoom() - LIST_TABLE_TABS_EDGE_PADDING,
  );
  const maxY = Math.max(
    LIST_TABLE_TABS_EDGE_PADDING,
    (pageRect.height - tabsRect.height) / interfaceZoom() - LIST_TABLE_TABS_EDGE_PADDING,
  );

  return {
    x: Math.min(Math.max(LIST_TABLE_TABS_EDGE_PADDING, x), maxX),
    y: Math.min(Math.max(LIST_TABLE_TABS_EDGE_PADDING, y), maxY),
  };
}

function setListTableTabsPosition(x: number, y: number) {
  const nextPosition = clampListTableTabsPosition(x, y);

  listTableTabsPosition.x = nextPosition.x;
  listTableTabsPosition.y = nextPosition.y;
}

function getStoredListTableTabsPosition() {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const parsed = JSON.parse(
      localStorage.getItem(listTableTabsPositionStorageKey.value) || '',
    );

    if (
      parsed &&
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number'
    ) {
      return parsed as { x: number; y: number };
    }
  } catch {
    return null;
  }

  return null;
}

function saveListTableTabsPosition() {
  if (typeof window === 'undefined') {
    return;
  }

  localStorage.setItem(
    listTableTabsPositionStorageKey.value,
    JSON.stringify({
      x: listTableTabsPosition.x,
      y: listTableTabsPosition.y,
    }),
  );
}

function restoreListTableTabsPosition() {
  const storedPosition = getStoredListTableTabsPosition();

  if (!storedPosition) {
    setListTableTabsPosition(
      LIST_TABLE_TABS_INITIAL_LEFT,
      LIST_TABLE_TABS_INITIAL_TOP,
    );
    return;
  }

  setListTableTabsPosition(storedPosition.x, storedPosition.y);
}

function handleListTableTabsPointerMove(event: PointerEvent) {
  if (!listTableTabsDragState) {
    return;
  }

  const deltaX = event.clientX - listTableTabsDragState.startX;
  const deltaY = event.clientY - listTableTabsDragState.startY;

  if (
    !listTableTabsDragState.moved &&
    Math.hypot(deltaX, deltaY) < LIST_TABLE_TABS_DRAG_THRESHOLD
  ) {
    return;
  }

  listTableTabsDragState.moved = true;
  isDraggingListTableTabs.value = true;
  setListTableTabsPosition(
    listTableTabsDragState.startLeft + deltaX / interfaceZoom(),
    listTableTabsDragState.startTop + deltaY / interfaceZoom(),
  );
  event.preventDefault();
}

function stopListTableTabsDrag() {
  window.removeEventListener('pointermove', handleListTableTabsPointerMove);
  window.removeEventListener('pointerup', handleListTableTabsPointerUp);
  window.removeEventListener('pointercancel', handleListTableTabsPointerUp);
}

// 失活仅终止拖动，不触发点击折叠或保存未完成的拖动。
function cancelListTableTabsDrag() {
  listTableTabsDragState = null;
  isDraggingListTableTabs.value = false;
  stopListTableTabsDrag();
}

function handleListTableTabsPointerUp() {
  const shouldToggleCollapsed = !listTableTabsDragState?.moved;

  listTableTabsDragState = null;
  isDraggingListTableTabs.value = false;
  stopListTableTabsDrag();
  saveListTableTabsPosition();

  if (shouldToggleCollapsed) {
    toggleListTableTabsCollapsed();
  }
}

function handleListTableTabsPointerDown(event: PointerEvent) {
  if (event.button !== 0) {
    return;
  }

  listTableTabsDragState = {
    moved: false,
    startLeft: listTableTabsPosition.x,
    startTop: listTableTabsPosition.y,
    startX: event.clientX,
    startY: event.clientY,
  };
  listTableTabsHandleTooltipOpen.value = false;
  window.addEventListener('pointermove', handleListTableTabsPointerMove);
  window.addEventListener('pointerup', handleListTableTabsPointerUp);
  window.addEventListener('pointercancel', handleListTableTabsPointerUp);
  event.preventDefault();
}

function toggleListTableTabsCollapsed() {
  listTableTabsCollapsed.value = !listTableTabsCollapsed.value;
  nextTick(() => {
    setListTableTabsPosition(listTableTabsPosition.x, listTableTabsPosition.y);
  });
}

function handleListTableTabsTooltipOpenChange(open: boolean) {
  listTableTabsHandleTooltipOpen.value =
    listTableTabsDragState || isDraggingListTableTabs.value ? false : open;
}

function getInitialListTablePageSize() {
  const pageSize = Number(props.config.defaultQuery?.pageSize || 10);

  if (!cursorMode.value && !CRUD_PAGE_SIZES.includes(String(pageSize))) return 10;
  return Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 10;
}

function ensureListTableState(key = activeListTableStateKey.value) {
  const normalizedKey = key || 'default';

  if (!listTableStates[normalizedKey]) {
    listTableStates[normalizedKey] = {
      dataSource: [],
      pagination: {
        current: 1,
        pageSize: getInitialListTablePageSize(),
        total: 0,
      },
      searchState: {},
      selectedRowKeys: [],
      selectedRows: [],
      sorter: {},
    };
  }

  return listTableStates[normalizedKey]!;
}

function captureListTableState(key = activeListTableStateKey.value) {
  const state = ensureListTableState(key);

  state.dataSource = [...dataSource.value];
  state.pagination = {
    current: pagination.current,
    pageSize: pagination.pageSize,
    total: pagination.total,
  };
  state.searchState = { ...searchState };
  state.selectedRowKeys = [...selectedRowKeys.value];
  state.selectedRows = [...selectedRows.value];
  state.sorter = { ...tableSorterState };
}

function restoreListTableState(key = activeListTableStateKey.value) {
  const state = ensureListTableState(key);

  dataSource.value = [...state.dataSource];
  pagination.current = state.pagination.current;
  pagination.pageSize = state.pagination.pageSize;
  pagination.total = state.pagination.total;
  copyReactiveRecord(searchState, state.searchState);
  selectedRowKeys.value = [...state.selectedRowKeys];
  selectedRows.value = [...state.selectedRows];
  copyReactiveRecord<any>(tableSorterState, state.sorter || {});
}

function getBusinessTitle(title: string) {
  return (
    String(title || '')
      .replace(/管理$/, '')
      .trim() || String(title || '')
  );
}

function getDefaultValue(field: CrudFieldConfig) {
  if (field.defaultValue !== undefined) {
    return field.defaultValue;
  }

  if (field.type === 'switch') {
    return false;
  }

  if (
    field.type === 'area-cascader' ||
    field.multiple ||
    field.type === 'string-array' ||
    field.type === 'tags'
  ) {
    return [];
  }

  return undefined;
}

function getDefaultOptionsLoader(field: CrudFieldConfig) {
  if (field.type === 'org-tree-select') {
    return () =>
      rbacService.fetchAuthorizedOrgOptions({
        assembleTree: true,
      });
  }

  if (field.type === 'role-select') {
    return (keyword?: string) =>
      loadPageRoleOptions(
        keyword,
        pageEntryPath,
        props.config.apiModuleBase ?? '',
      );
  }
}

function buildEmptyState() {
  const result: GenericRecord = {
    ...props.config.defaultFormValues,
  };

  for (const field of initialFormFields.value) {
    const configuredDefault = getPageDisplayField(
      editingRecord.value ? 'edit' : 'create',
      field.key,
    )?.defaultValue;
    result[field.key] =
      configuredDefault && 'value' in configuredDefault
        ? normalizeFormValue(field, configuredDefault.value)
        : field.key in result
          ? normalizeFormValue(field, result[field.key])
          : getDefaultValue(field);
  }

  return result;
}

function normalizeFormValue(field: CrudFieldConfig, value: any) {
  if (value === null || value === undefined) {
    return getDefaultValue(field);
  }

  if (field.type === 'area-cascader') {
    if (Array.isArray(value)) return value.map(String).filter(Boolean);
    return getAreaCascaderValueFromRecord(
      {
        ...field,
        areaCascader: { ...field.areaCascader, valueKey: field.key },
      },
      { [field.key]: value },
    );
  }

  if (field.type === 'json') {
    if (typeof value !== 'string') {
      return value;
    }

    const trimmedValue = value.trim();
    if (!trimmedValue) {
      return getDefaultValue(field);
    }

    try {
      return JSON.parse(trimmedValue);
    } catch {
      return value;
    }
  }

  if (field.type === 'tags') {
    return Array.isArray(value) ? value : getTagValues(value);
  }

  if (field.type === 'string-array') {
    return Array.isArray(value) ? value.join('\n') : value;
  }

  return normalizeCrudChoiceFormValue(field, value, getFieldOptions(field));
}

function serializeFormValue(
  field: CrudFieldConfig,
  value: any,
  preserveEmptyValue = false,
) {
  if (field.type === 'json') {
    if (value === null || value === undefined || value === '') {
      return preserveEmptyValue ? null : undefined;
    }

    if (typeof value !== 'string') {
      return value;
    }

    const trimmedValue = value.trim();
    if (!trimmedValue) {
      return preserveEmptyValue ? null : undefined;
    }

    try {
      return JSON.parse(trimmedValue);
    } catch {
      throw new TypeError(`${field.label}不是有效的 JSON`);
    }
  }

  if (field.type === 'string-array' || field.type === 'tags') {
    if (Array.isArray(value)) {
      return value;
    }

    if (!value || !String(value).trim()) {
      return [];
    }

    return String(value)
      .split(/\r?\n|,/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (value === null || value === undefined) {
    return preserveEmptyValue ? null : undefined;
  }

  if (value === '' && preserveEmptyValue) {
    return '';
  }

  return serializeCrudFieldValue(field, value);
}

function isChoiceFormField(field: CrudFieldConfig) {
  return (
    field.type === 'area-cascader' ||
    field.type === 'org-tree-select' ||
    field.type === 'user-tree-select' ||
    field.type === 'role-select' ||
    field.type === 'select' ||
    field.type === 'tags' ||
    field.type === 'tenant'
  );
}

function isEmptyChoiceValue(value: any) {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

function shouldOmitEmptyChoiceFormField(field: CrudFieldConfig, value: any) {
  return isChoiceFormField(field) && isEmptyChoiceValue(value);
}

function buildSearchParams() {
  const params: GenericRecord = { ...props.config.defaultQuery };
  // 列表和导出共用此入口，组合字段只从当前获准输入或菜单固定条件产生。
  if (!nameIdAvailable.value) delete params[nameIdKey];
  const hiddenItems: SearchFieldItem[] = submittableSearchFields.value
    .filter((field) => getPageDisplayField('query', field.key).hidden)
    .map((field) => ({ key: field.key, kind: 'field', field }));

  for (const item of [...searchFieldItems.value, ...hiddenItems]) {
    if (item.kind === 'range') {
      const value = searchState[item.key];
      if (item.queryKey) {
        const between = serializeCrudBetweenRange(value);
        if (between !== undefined) params[item.queryKey] = between;
        continue;
      }
      const [startValue, endValue] = Array.isArray(value) ? value : [];

      if (startValue) {
        params[item.startKey] = startValue;
      }

      if (endValue) {
        params[item.endKey] = endValue;
      }

      continue;
    }

    const { field } = item;
    if (field.key === nameIdKey) {
      const values = nameIdValues(searchState[field.key]);
      if (values.length) params[field.key] = values;
      continue;
    }
    if (field.type === 'area-cascader') {
      const value = searchState[field.key];
      if (Array.isArray(value) && value.length > 0) {
        applyAreaCascaderValueToRecord(
          params,
          field,
          value,
          getFieldOptions(field),
        );
      }
      continue;
    }

    const value =
      field.type === 'string-array' || field.type === 'tags'
        ? serializeFormValue(field, searchState[field.key])
        : serializeCrudFieldValue(field, searchState[field.key]);
    if (value === undefined || (Array.isArray(value) && value.length === 0)) {
      continue;
    }

    params[field.key] = value;
  }

  for (const item of buildCrudQueryItems(submittableSearchFields.value)) {
    if (item.kind === 'range') {
      const values = searchState[item.key];
      if (!Array.isArray(values)) continue;
      if (item.queryKey) {
        const between = serializeCrudBetweenRange(values);
        if (!dataAttrAccess.allowed('list', 'input', item.queryKey) && between !== undefined)
          params[item.queryKey] = between;
        for (const [index, key] of [item.startKey, item.endKey].entries()) {
          if (!dataAttrAccess.allowed('list', 'input', key)
              && values[index] !== undefined && values[index] !== null && values[index] !== '')
            params[key] = values[index];
        }
        continue;
      }
      for (const [index, key] of [item.startKey, item.endKey].entries()) {
        if (
          !dataAttrAccess.allowed('list', 'input', key) &&
          values[index] !== undefined &&
          values[index] !== null &&
          values[index] !== ''
        )
          params[key] = values[index];
      }
    } else if (!dataAttrAccess.allowed('list', 'input', item.field)) {
      const value = searchState[item.field.key];
      if (
        value !== undefined &&
        value !== null &&
        value !== '' &&
        (!Array.isArray(value) || value.length > 0)
      ) {
        if (item.field.type === 'area-cascader') {
          applyAreaCascaderValueToRecord(
            params,
            item.field,
            value,
            getFieldOptions(item.field),
          );
        } else {
          params[item.field.key] = serializeCrudFieldValue(item.field, value);
        }
      }
    }
  }

  dataAttrAccess.assertInput('list', params);
  normalizeCrudBetweenParams(params, submittableSearchFields.value);
  dataAttrAccess.assertInput('list', params);
  const eligible = new Set(
    submittableSearchFields.value.map((field) => field.key),
  );
  return trimSearchTextParams(omitExcludedCrudFields(
    params,
    effectiveFields.value.filter(
      (field) => field.search && !eligible.has(field.key),
    ),
  ));
}

const formFieldsContainer = ref<HTMLElement>();

async function revealInvalidFormField(field: CrudFieldConfig) {
  if (
    !visibleFormFields.value.some((item) => item.key === field.key) ||
    isFormFieldInteractionDisabled(field)
  )
    return;
  if (briefActive.value && !briefPlan.value.selectedKeys.has(field.key)) {
    setBriefRequested(false);
  }
  if (quickFillActive.value) setQuickFillRequested(false);
  if (fullFormLayout.value === 'wizard') {
    const step = findCrudWizardStep(wizardSteps.value, field.key);
    if (step >= 0) wizardStep.value = step;
  }
  if (!compactFormActive.value) {
    if (field.displayGroup?.key)
      pageDisplayGroupExpandedRows[field.displayGroup.key] = 'all';
    if (field.complexGroupKey)
      complexGroupCollapsed[field.complexGroupKey] = false;
  }
  await nextTick();
  const element = [
    ...(formFieldsContainer.value?.querySelectorAll<HTMLElement>(
      '[data-crud-form-field]',
    ) || []),
  ].find((item) => item.dataset.crudFormField === field.key);
  element?.scrollIntoView({ block: 'nearest' });
  element
    ?.querySelector<HTMLElement>(
      'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex="0"]',
    )
    ?.focus({ preventScroll: true });
}

function initializeFormGroupCollapse() {
  const state = resolveCrudFormGroupCollapse(
    visibleFormFields.value,
    complexGroupEnabled,
    { rows: pageDisplayGroupExpandedRows, collapsed: complexGroupCollapsed },
  );
  Object.assign(pageDisplayGroupExpandedRows, state.rows);
  Object.assign(complexGroupCollapsed, state.collapsed);
  // 显式默认展开设置优先于自动折叠，不覆盖用户随后手动切换。
  const view = editingRecord.value ? 'edit' : 'create';
  for (const group of pageDisplayConfig.value[view]?.groups || []) {
    if (group.defaultExpandedRows !== undefined) {
      pageDisplayGroupExpandedRows[group.key] = group.defaultExpandedRows;
    } else if (group.defaultExpanded !== undefined) {
      pageDisplayGroupExpandedRows[group.key] = group.defaultExpanded ? 'all' : 1;
    }
  }
  for (const group of props.config.complexGroups || []) {
    const configured = getPageDisplayGroup(
      view,
      getComplexObjectDisplayGroupKey(group.key),
    );
    if (configured?.defaultExpandedRows !== undefined) {
      complexGroupCollapsed[group.key] =
        configured.defaultExpandedRows !== 'all';
    } else if (configured?.defaultExpanded !== undefined) {
      complexGroupCollapsed[group.key] = configured.defaultExpanded === false;
    }
  }
}

function getFormValidationMessage(field: CrudFieldConfig, reason: string) {
  if (!visibleFormFields.value.some((item) => item.key === field.key))
    return `隐藏提交字段“${getFormFieldLabel(field)}”：${reason}，请检查默认值或字段设置`;
  if (isFormFieldInteractionDisabled(field))
    return `置灰提交字段“${getFormFieldLabel(field)}”不可直接修改：${reason}，请检查默认值或字段设置`;
  return reason;
}

function serializeSubmittableFormValue(
  field: CrudFieldConfig,
  value: any,
  preserveEmptyValue: boolean,
) {
  try {
    const serialized = serializeFormValue(field, value, preserveEmptyValue);
    if (
      isCrudTextValueField(field) &&
      getFormEmptyTextAsNullEnabled(
        preserveEmptyValue ? 'edit' : 'create',
        field,
      ) &&
      (serialized === undefined || serialized === null || serialized === '')
    ) {
      return null;
    }
    return serialized;
  } catch (error) {
    throw new TypeError(
      getFormValidationMessage(
        field,
        getCrudErrorMessage(error, '字段格式不正确'),
      ),
    );
  }
}

function trimFormTextInputOnBlur(field: CrudFieldConfig) {
  const view = editingRecord.value ? 'edit' : 'create';
  if (
    !isCrudSingleLineTextInputField(field) ||
    !getFormTrimTextInputEnabled(view, field)
  ) {
    return;
  }
  const value = formState[field.key];
  if (typeof value !== 'string') return;
  const trimmed = trimCrudSingleLineInputValue(value);
  if (trimmed !== value) formState[field.key] = trimmed;
}

function trimFormTextInputs(keys?: ReadonlySet<string>) {
  const view = editingRecord.value ? 'edit' : 'create';
  for (const field of submittableFormFields.value) {
    if (keys && !keys.has(field.key)) continue;
    if (
      !isCrudSingleLineTextInputField(field) ||
      !getFormTrimTextInputEnabled(view, field)
    ) {
      continue;
    }
    const value = formState[field.key];
    if (typeof value !== 'string') continue;
    const trimmed = trimCrudSingleLineInputValue(value);
    if (trimmed !== value) formState[field.key] = trimmed;
  }
}

function handleFormFieldsFocusOut(event: FocusEvent) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const key = target.closest<HTMLElement>('[data-crud-form-field]')?.dataset
    .crudFormField;
  if (!key) return;
  const field = effectiveFields.value.find((entry) => entry.key === key);
  if (field) trimFormTextInputOnBlur(field);
}

function validateFormFields(keys?: ReadonlySet<string>, invalid?: (field:CrudFieldConfig, reason:string)=>void) {
  trimFormTextInputs(keys);
  for (const field of submittableFormFields.value) {
    if (keys && !keys.has(field.key)) continue;
    if (
      !isComplexGroupEnabled(field) ||
      unsubmittedGroupKeys.value.has(field.key)
    ) {
      continue;
    }

    const view = editingRecord.value ? 'edit' : 'create';
    const source = effectiveFields.value.find(item => item.key === field.key);
    const configured = getPageDisplayField(view, field.key);
    const configuredSource = pageDisplayConfig.value[view]?.fields.find(item => item.key === field.key);
    const modeError = configuredSource ? requiredSubmitModeError(source, configured, view, formState) : undefined;
    const valueError = isRequiredSubmitField(source, view)
      ? requiredSubmitValueError(field, formState[field.key], formState) : undefined;
    if (modeError || valueError) {
      invalid?.(field, modeError || valueError!);
      if (valueError && !modeError) void revealInvalidFormField(field);
      message.warning(getFormValidationMessage(field, modeError || valueError!));
      return false;
    }

    const maxUploadCount = getUploadMaxCount(field);
    if (
      isFileUploadField(field) &&
      maxUploadCount !== undefined &&
      getUploadUrls(field).length > maxUploadCount
    ) {
      void revealInvalidFormField(field);
      message.warning(
        getFormValidationMessage(
          field,
          `${getFormFieldLabel(field)}最多上传${maxUploadCount}个文件`,
        ),
      );
      return false;
    }

    const validationMessage = field.validator?.(
      formState[field.key],
      formState,
    );
    if (validationMessage) {
      invalid?.(field, '格式或取值不符合要求');
      void revealInvalidFormField(field);
      message.warning(getFormValidationMessage(field, validationMessage));
      return false;
    }

    if (!field.required) {
      continue;
    }

    const value = formState[field.key];
    const isEmptyArray = Array.isArray(value) && value.length === 0;
    const isEmptyScalar =
      value === null || value === undefined || String(value).trim() === '';

    if (isEmptyArray || isEmptyScalar) {
      invalid?.(field, '缺少必填值');
      void revealInvalidFormField(field);
      message.warning(
        getFormValidationMessage(field, `请填写${getFormFieldLabel(field)}`),
      );
      return false;
    }
  }

  return true;
}

function initializeComplexFormValues(
  flatValues: GenericRecord,
  editing: boolean,
) {
  for (const field of initialFormFields.value) {
    if (!field.complexGroupKey) continue;
    const originalValue = flatValues[field.key];
    const configuredDefault = getPageDisplayField(
      editing ? 'edit' : 'create',
      field.key,
    ).defaultValue;
    const value =
      originalValue === undefined ||
      originalValue === null ||
      originalValue === ''
        ? configuredDefault && 'value' in configuredDefault
          ? configuredDefault.value
          : formState[field.key]
        : originalValue;
    formState[field.key] = normalizeFormValue(field, value);
  }
}

function resetForm(record?: GenericRecord) {
  briefRequested.value = false;
  quickFillRequested.value = false;
  fullFormLayout.value = 'normal';
  wizardStep.value = 0;
  validatedSteps.value.clear();
  for (const key of Object.keys(groupSubmitChecked))
    delete groupSubmitChecked[key];
  const nextState = buildEmptyState();
  // 每次打开表单清除租户相关候选缓存，避免沿用上一条记录的范围。
  for (const field of props.config.fields.filter((item) =>
    isTenantDependentField(item),
  )) {
    clearFieldOptions(field);
  }

  for (const key of Object.keys(formState)) {
    delete formState[key];
  }

  for (const [key, value] of Object.entries(nextState)) {
    formState[key] = value;
  }

  for (const key of Object.keys(pageDisplayGroupExpandedRows)) {
    delete pageDisplayGroupExpandedRows[key];
  }
  for (const group of pageDisplayConfig.value[record ? 'edit' : 'create']
    ?.groups || []) {
    pageDisplayGroupExpandedRows[group.key] =
      group.defaultExpandedRows ??
      (group.defaultExpanded === false ? 1 : 'all');
  }
  if (!record) {
    const groupState = buildCrudComplexGroupInitialState(
      props.config.complexGroups,
    );
    Object.assign(complexGroupEnabled, groupState.enabled);
    Object.assign(complexGroupCollapsed, groupState.collapsed);
    initializeComplexFormValues(groupState.flatValues, false);
    for (const field of initialFormFields.value) {
      if (!isFixedCrudFormField(field, menuFixedQuery)) continue;
      formState[field.key] = normalizeFormValue(
        field,
        getFixedCrudFormValue(field, menuFixedQuery),
      );
    }
    initializeFormGroupCollapse();
    return;
  }

  const groupState = buildCrudComplexGroupInitialState(
    props.config.complexGroups,
    record,
  );
  Object.assign(complexGroupEnabled, groupState.enabled);
  Object.assign(complexGroupCollapsed, groupState.collapsed);
  initializeComplexFormValues(groupState.flatValues, true);

  for (const field of initialFormFields.value) {
    if (field.complexGroupKey) {
      continue;
    }

    if (field.type === 'area-cascader') {
      const originalPath = getAreaCascaderValueFromRecord(field, record);
      if (originalPath.length > 0) formState[field.key] = originalPath;
      continue;
    }

    const originalValue = getRecordValue(record, field.key);
    const configuredDefault = getPageDisplayField(
      'edit',
      field.key,
    )?.defaultValue;
    formState[field.key] = normalizeFormValue(
      field,
      (originalValue === null ||
        originalValue === undefined ||
        originalValue === '') &&
        configuredDefault &&
        'value' in configuredDefault
        ? configuredDefault.value
        : originalValue,
    );
  }
  initializeFormGroupCollapse();
}

async function loadFieldOptions(
  field: CrudFieldConfig,
  keyword = '',
  forForm = false,
) {
  const tenantId = forForm ? formTenantId(field) : undefined;
  if (forForm && requiresFormTenant(field) && !tenantId) return undefined;
  const tenantLoader = field.tenantLoadOptions;
  const loader =
    tenantId && tenantLoader
      ? (value?: string) => tenantLoader(tenantId, value)
      : field.loadOptions || getDefaultOptionsLoader(field);

  if (!loader) {
    return undefined;
  }

  const requestVersion = (optionRequestVersions[field.key] || 0) + 1;
  optionRequestVersions[field.key] = requestVersion;
  optionLoadingState[field.key] = true;

  try {
    const options = await loader(keyword);

    if (
      shouldApplyFieldOptionsRequest(
        requestVersion,
        optionRequestVersions[field.key],
      )
    ) {
      optionState[field.key] = normalizeCrudChoiceOptions(field, options);
      if (!keyword.trim()) optionLoadedState[field.key] = true;
      return optionState[field.key];
    }
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    if (
      shouldApplyFieldOptionsRequest(
        requestVersion,
        optionRequestVersions[field.key],
      )
    ) {
      optionLoadingState[field.key] = false;
    }
  }
}

// 仅为已有初始值加载候选；响应回来前用户修改字段时不覆盖其输入。
async function hydrateInitialChoiceValue(
  field: CrudFieldConfig,
  state: GenericRecord,
  isCurrent: () => boolean = () => true,
) {
  if (
    field.type === 'org-tree-select' ||
    field.type === 'user-tree-select' ||
    !isChoiceFormField(field) ||
    isEmptyChoiceValue(state[field.key]) ||
    !(field.loadOptions || getDefaultOptionsLoader(field))
  )
    return;

  const initialValue = state[field.key];
  const cachedOptions = getFieldOptions(field, state);
  const options =
    optionLoadedState[field.key] &&
    findMatchingCrudChoiceOption(field, initialValue, cachedOptions)
      ? cachedOptions
      : await loadFieldOptions(field, '', state === formState);
  if (!options || !isCurrent()) return;

  const nextValue = reconcileInitialChoiceValue(
    field,
    initialValue,
    state[field.key],
    options,
  );
  if (nextValue === state[field.key]) return;

  const unchangedSnapshot =
    state === formState && initialFormSnapshot === currentFormSnapshot();
  const isSearchState = state === searchState;
  if (isSearchState) initialChoiceValueChange = true;
  state[field.key] = nextValue;
  if (unchangedSnapshot) captureFormSnapshot();
  if (isSearchState)
    void nextTick(() => {
      initialChoiceValueChange = false;
    });
}

async function loadTableDisplayOptions(field: CrudFieldConfig) {
  if (summaryKind(field)) return;
  // 仅为当前展示的列加载一次选项；表格缓存独立于下拉搜索结果。
  const loader = field.loadOptions || getDefaultOptionsLoader(field);
  const contextKey = JSON.stringify([
    userStore.userInfo,
    accessStore.accessCodes,
  ]);
  if (
    !pageActive.value ||
    !loader ||
    (tableDisplayOptionContexts[field.key] === contextKey &&
      (tableDisplayOptionLoadedState[field.key] ||
        tableDisplayOptionLoadingState[field.key]))
  ) {
    return;
  }

  if (tableDisplayOptionContexts[field.key] !== contextKey) {
    tableDisplayOptionState[field.key] = [];
    tableDisplayOptionLoadedState[field.key] = false;
  }
  tableDisplayOptionLoadingState[field.key] = true;
  tableDisplayOptionContexts[field.key] = contextKey;
  const isCurrent = () =>
    tableDisplayOptionContexts[field.key] === contextKey &&
    contextKey ===
      JSON.stringify([userStore.userInfo, accessStore.accessCodes]);

  try {
    const options = await loader('');
    if (!isCurrent() || !pageActive.value) return;
    tableDisplayOptionState[field.key] = normalizeCrudChoiceOptions(
      field,
      options,
    );
    tableDisplayOptionLoadedState[field.key] = true;
  } catch (error) {
    if (!isCurrent()) return;
    // 当前授权上下文失败只提示一次；字段策略失效不能自动重试同一个无权字典形成循环。
    tableDisplayOptionLoadedState[field.key] = true;
    console.error(error);
    if (pageActive.value)
      message.warning(
        `${field.label}选项加载失败，暂显示原始值；请检查选项读取权限`,
      );
  } finally {
    if (isCurrent()) tableDisplayOptionLoadingState[field.key] = false;
  }
}

function buildSortParams(sorter = tableSorterState) {
  if (!sorter.field || !sorter.order) {
    return {};
  }

  // 展示设置关闭排序后，旧的排序状态也不能继续进入列表请求。
  if (
    !tableFields.value.some(
      (field) =>
        (sorter.columnKey === undefined || sorter.columnKey === field.key) &&
        getTableSortField(field) === sorter.field &&
        isTableFieldSortable(field),
    )
  ) {
    return {};
  }

  return {
    orderBy: sorter.field,
    orderDir: sorter.order === 'ascend' ? 'Asc' : 'Desc',
  };
}

function getDefaultExportFieldOrder() {
  return exportableFields.value.map((field) => String(field.key));
}

function getDefaultSelectedExportFieldKeys() {
  return orderedVisibleTableFields.value
    .filter(isExportableField)
    .map((field) => String(field.key));
}

function getDefaultExportFieldAliases() {
  return {};
}

function getDefaultExportFieldConverters() {
  return {};
}

function getDefaultExportFieldWidths() {
  return {};
}

function resetExportFieldConfig() {
  // 未选择模板时，导出配置始终以当前列表的实时可见列为准。
  exportFieldOrderKeys.value = getDefaultExportFieldOrder();
  exportSelectedFieldKeys.value = getDefaultSelectedExportFieldKeys();
  exportFieldAliases.value = getDefaultExportFieldAliases();
  exportFieldConverters.value = getDefaultExportFieldConverters();
  exportFieldWidths.value = getDefaultExportFieldWidths();
}

function findExportTemplate(target: CrudExportTemplateRecord) {
  return exportTemplates.value.find((item) => isSameCrudTemplate(item, target));
}

function upsertExportTemplate(template: CrudExportTemplateRecord) {
  const existingIndex = exportTemplates.value.findIndex((item) =>
    isSameCrudTemplate(item, template),
  );

  if (existingIndex !== -1) {
    exportTemplates.value.splice(existingIndex, 1, {
      ...exportTemplates.value[existingIndex],
      ...template,
    });
    return;
  }

  exportTemplates.value = [template, ...exportTemplates.value];
}

function getExportTemplateNameSeed() {
  const context = exportTemplateContext.value;

  return `${context.title}${context.listTitle}导出模板`;
}

function buildExportTemplateConfig(): CrudExportTemplateConfig {
  const selectedKeys = exportSelectedFieldKeys.value.map(String);
  const aliasEntries = Object.entries(exportFieldAliases.value)
    .map(([key, value]) => [key, String(value || '').trim()] as const)
    .filter(([, value]) => value);
  const fieldAliases = Object.fromEntries(aliasEntries);
  const fieldConverters = exportFieldConverters.value;
  const fieldWidths = exportFieldWidths.value;
  const orderedFields = orderedExportFields.value;

  return {
    fieldAliases,
    fieldOrderKeys: orderedFields.map((field) => String(field.key)),
    fieldWidths,
    fields: orderedFields.map((field, index) => {
      const key = String(field.key);

      return {
        alias: fieldAliases[key] || '',
        converter: fieldConverters[key],
        key,
        label: field.label,
        order: index,
        selected: selectedKeys.includes(key),
        width: fieldWidths[key],
      };
    }),
    selectedFieldKeys: selectedKeys,
    version: 3,
  };
}

function applyExportTemplateConfig(config: CrudExportTemplateConfig) {
  const availableKeys = new Set(
    exportableFields.value.map((field) => String(field.key)),
  );
  const templateFields = Array.isArray(config.fields) ? config.fields : [];
  const orderedFieldKeys = [...templateFields]
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    .map((field) => String(field.key));
  const orderKeys = (
    Array.isArray(config.fieldOrderKeys)
      ? config.fieldOrderKeys
      : orderedFieldKeys
  )
    .map(String)
    .filter((key) => availableKeys.has(key));
  const selectedKeys = (
    Array.isArray(config.selectedFieldKeys)
      ? config.selectedFieldKeys
      : templateFields
          .filter((field) => field.selected !== false)
          .map((field) => field.key)
  )
    .map(String)
    .filter((key) => availableKeys.has(key));
  const fieldAliases = templateFields.reduce<Record<string, string>>(
    (aliases, field) => {
      const key = String(field.key);
      const alias = String(field.alias || '').trim();

      if (availableKeys.has(key) && alias) {
        aliases[key] = alias;
      }

      return aliases;
    },
    {},
  );
  const aliases = {
    ...fieldAliases,
    ...config.fieldAliases,
  };
  const converters = templateFields.reduce<Record<string, CrudExportConverter>>(
    (result, field) => {
      const key = String(field.key);

      if (availableKeys.has(key) && field.converter) {
        result[key] = field.converter;
      }

      return result;
    },
    {},
  );
  // 列宽同时兼容新版顶层映射和字段数组中的配置。
  const fieldWidths = templateFields.reduce<Record<string, number>>(
    (result, field) => {
      const key = String(field.key);
      const width = Number(field.width);

      if (
        availableKeys.has(key) &&
        Number.isFinite(width) &&
        width >= 1 &&
        width <= 255
      ) {
        result[key] = width;
      }

      return result;
    },
    {},
  );

  for (const [key, value] of Object.entries(config.fieldWidths || {})) {
    const width = Number(value);

    if (
      availableKeys.has(key) &&
      Number.isFinite(width) &&
      width >= 1 &&
      width <= 255
    ) {
      fieldWidths[key] = width;
    }
  }

  exportFieldOrderKeys.value =
    orderKeys.length > 0 ? orderKeys : getDefaultExportFieldOrder();
  exportSelectedFieldKeys.value = selectedKeys;
  exportFieldAliases.value = Object.fromEntries(
    Object.entries(aliases)
      .map(([key, value]) => [key, String(value || '').trim()] as const)
      .filter(([key, value]) => availableKeys.has(key) && value),
  );
  exportFieldConverters.value = converters;
  exportFieldWidths.value = fieldWidths;
}

function getTemplateIdentityParams(context: CrudExportTemplateContext) {
  // 查询和保存共用同一份列表身份，避免 targetType 与 code 出现不一致。
  return {
    code: context.code,
    targetType: context.targetType,
  };
}

function mayUseTemplate(action: 'list'|'create') {
  const adapter=props.config.exportTemplateService;
  if(!adapter?.[action])return false;
  if(!adapter.permissionService)return true;
  const permissions=buildApiMethodPermissions(adapter.permissionService,action);
  return permissions.length>0&&hasPermission(permissions);
}
async function loadExportTemplates() {
  const list = props.config.exportTemplateService?.list;

  if (!list || !mayUseTemplate('list')) {
    exportTemplates.value = [];
    return;
  }

  exportTemplateLoading.value = true;

  try {
    const context = exportTemplateContext.value;
    // 使用当前精确目标和共享范围一次性加载，避免兼容范围组合造成重复请求。
    const result = await list(
      {
        ...getTemplateIdentityParams(context),
        enable: true,
        fileType: EXPORT_TEMPLATE_FILE_TYPE,
        orgShared: true,
        orderBy: 'lastUpdateTime',
        orderDir: 'Desc',
        pageIndex: 1,
        pageSize: 200,
        tenantShared: true,
        type: EXPORT_TEMPLATE_TYPE,
      },
      context,
    );

    exportTemplates.value = dedupeCrudTemplates(
      normalizeCrudTemplateList(result),
    );
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    exportTemplateLoading.value = false;
  }
}

async function loadImportTemplates() {
  const list = props.config.exportTemplateService?.list;

  if (!list || !mayUseTemplate('list')) {
    importTemplates.value = [];
    return;
  }

  importTemplateLoading.value = true;

  try {
    const context = exportTemplateContext.value;
    // 使用当前精确目标和共享范围一次性加载，避免兼容范围组合造成重复请求。
    const result = await list(
      {
        ...getTemplateIdentityParams(context),
        enable: true,
        fileType: EXPORT_TEMPLATE_FILE_TYPE,
        orgShared: true,
        orderBy: 'lastUpdateTime',
        orderDir: 'Desc',
        pageIndex: 1,
        pageSize: 200,
        tenantShared: true,
        type: IMPORT_TEMPLATE_TYPE,
      },
      context,
    );

    importTemplates.value = dedupeCrudTemplates(
      normalizeCrudTemplateList(result),
    );
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
  } finally {
    importTemplateLoading.value = false;
  }
}

function handleExportTemplateChange(value?: number | string) {
  selectedExportTemplateId.value =
    value === undefined || value === null ? undefined : String(value);

  if (!selectedExportTemplateId.value) {
    resetExportFieldConfig();
    return;
  }

  const template = exportTemplates.value.find(
    (item) => getCrudTemplateValue(item) === selectedExportTemplateId.value,
  );

  if (!template) {
    return;
  }

  applyExportTemplateConfig(normalizeCrudTemplateConfig(template.config));
  message.success(`已应用导出模板：${template.name}`);
}

function canShowTemplateDelete(template: CrudExportTemplateRecord) {
  const deleteAction = props.config.exportTemplateService?.delete;
  const deleteParams = getCrudTemplateDeleteParams(template);

  return Boolean(
    deleteAction &&
    deleteParams &&
    canShowCrudTemplateDelete({
      hasDeletePermission: hasPermission(importTemplateDeletePermission.value),
      template,
      userInfo: userStore.userInfo as Record<string, any> | undefined,
    }),
  );
}

async function deleteTemplate(
  template: CrudExportTemplateRecord,
  kind: 'export' | 'import',
) {
  const deleteAction = props.config.exportTemplateService?.delete;

  if (!deleteAction || !canShowTemplateDelete(template)) {
    return;
  }

  const deleteParams = getCrudTemplateDeleteParams(template);

  if (!deleteParams) {
    return;
  }

  await deleteAction(deleteParams, exportTemplateContext.value);

  if (kind === 'export') {
    exportTemplates.value = removeCrudTemplateFromList(
      exportTemplates.value,
      template,
    );
    if (selectedExportTemplateId.value === getCrudTemplateValue(template)) {
      selectedExportTemplateId.value = undefined;
    }
  } else {
    importTemplates.value = removeCrudTemplateFromList(
      importTemplates.value,
      template,
    );
    if (selectedImportTemplateId.value === getCrudTemplateValue(template)) {
      selectedImportTemplateId.value = undefined;
    }
  }

  message.success('模板已删除');
}

async function saveExportTemplate(
  name: string,
  scope: ExportTemplateSaveScope,
) {
  const create = props.config.exportTemplateService?.create;

  if (!create || !mayUseTemplate('create')) {
    message.warning('当前页面没有保存导出模板的权限或接口');
    return;
  }

  if (selectedExportFields.value.length === 0) {
    message.warning('请至少选择一个导出字段');
    return;
  }

  exportTemplateSaving.value = true;

  try {
    const context = exportTemplateContext.value;
    const payload = {
      // code 使用地址栏路由和 ListTable 名；targetType 标识当前列表接口。
      ...getTemplateIdentityParams(context),
      config: buildExportTemplateConfig(),
      editable: true,
      enable: true,
      fileType: EXPORT_TEMPLATE_FILE_TYPE,
      groupName: context.title,
      name,
      ...buildCrudTemplateScopePayload(
        scope,
        userStore.userInfo as Record<string, any> | undefined,
      ),
      type: EXPORT_TEMPLATE_TYPE,
    };
    const created = normalizeCreatedCrudTemplate(
      await create(payload, context),
    );
    const savedTemplate = {
      ...payload,
      ...created,
      config: payload.config,
      name: String(created.name || payload.name),
    } as CrudExportTemplateRecord;

    message.success('导出模板已保存');
    await loadExportTemplates();
    const refreshedTemplate =
      findExportTemplate(savedTemplate) || savedTemplate;

    upsertExportTemplate(refreshedTemplate);
    selectedExportTemplateId.value = getCrudTemplateValue(refreshedTemplate);
    applyExportTemplateConfig(
      normalizeCrudTemplateConfig(refreshedTemplate.config),
    );
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
    throw error;
  } finally {
    exportTemplateSaving.value = false;
  }
}

function promptSaveExportTemplate() {
  if (selectedExportFields.value.length === 0) {
    message.warning('请至少选择一个导出字段');
    return;
  }

  let templateName = getExportTemplateNameSeed();
  let templateScope: ExportTemplateSaveScope = 'personal';
  const templateScopeName = `export-template-scope-${Date.now()}`;

  Modal.confirm({
    bodyStyle: {
      minHeight: '18.75rem',
    },
    class: 'vben-crud-export-save-template-modal',
    content: () =>
      h('div', { class: 'vben-crud-export-save-template-form' }, [
        h('label', { class: 'vben-crud-export-save-template-field' }, [
          h('span', { class: 'vben-crud-export-save-template-label' }, [
            h(
              'span',
              { class: 'vben-crud-export-save-template-required' },
              '*',
            ),
            '模板名称',
          ]),
          h(Input, {
            autofocus: true,
            maxlength: 128,
            placeholder: '请输入模板名称',
            value: templateName,
            'onUpdate:value': (value: string) => {
              templateName = value;
            },
            onChange: (event: Event) => {
              templateName = (event.target as HTMLInputElement).value;
            },
          }),
        ]),
        h(
          'div',
          { class: 'vben-crud-export-save-template-scope' },
          EXPORT_TEMPLATE_SCOPE_OPTIONS.map((option) =>
            h(
              'label',
              {
                class: 'vben-crud-export-save-template-scope-option',
                key: option.value,
              },
              [
                h('input', {
                  checked: option.value === templateScope,
                  name: templateScopeName,
                  type: 'radio',
                  value: option.value,
                  onChange: (event: Event) => {
                    const input = event.target as HTMLInputElement;

                    if (input.checked) {
                      templateScope =
                        (input.value as ExportTemplateSaveScope) || 'personal';
                    }
                  },
                }),
                h('span', option.label),
              ],
            ),
          ),
        ),
      ]),
    okText: '保存',
    onOk: async () => {
      const name = templateName.trim();

      if (!name) {
        message.warning('请输入模板名称');
        throw new Error('EMPTY_EXPORT_TEMPLATE_NAME');
      }

      await saveExportTemplate(name, templateScope);
    },
    title: '另存为导出模板',
    width: designModalWidth('46.875rem'),
  });
}

function setExportFieldSelected(key: string, selected: boolean) {
  const fieldKey = String(key);
  const nextKeys = exportSelectedFieldKeys.value.filter(
    (selectedKey) => selectedKey !== fieldKey,
  );

  if (selected) {
    nextKeys.push(fieldKey);
  }

  exportSelectedFieldKeys.value = nextKeys;
}

function setAllExportFieldsSelected(selected: boolean) {
  exportSelectedFieldKeys.value = selected
    ? exportableFields.value.map((field) => String(field.key))
    : [];
}

function updateExportFieldAlias(key: string, value: string) {
  exportFieldAliases.value[String(key)] = value;
}

function updateExportFieldConverter(
  key: string,
  converter: CrudExportConverter,
) {
  exportFieldConverters.value[String(key)] = converter;
}

function updateExportFieldWidth(key: string, value?: number | string) {
  const fieldKey = String(key);
  const width = Number(value);

  // 只保留 Excel 可接受的正数列宽；清空后使用 Excel 自动宽度。
  if (!Number.isFinite(width) || width < 1 || width > 255) {
    delete exportFieldWidths.value[fieldKey];
    return;
  }

  exportFieldWidths.value[fieldKey] = Math.round(width);
}

function moveExportField(field: CrudFieldConfig, offset: -1 | 1) {
  const fieldKey = String(field.key);
  const orderedKeys = orderedExportFields.value.map((item) => String(item.key));
  const currentIndex = orderedKeys.indexOf(fieldKey);
  const nextIndex = currentIndex + offset;

  if (currentIndex < 0 || nextIndex < 0 || nextIndex >= orderedKeys.length) {
    return;
  }

  const [movedKey] = orderedKeys.splice(currentIndex, 1);
  orderedKeys.splice(nextIndex, 0, movedKey!);
  exportFieldOrderKeys.value = orderedKeys;
}

function getExportFieldHeader(field: CrudFieldConfig) {
  const alias = exportFieldAliases.value[String(field.key)]?.trim();

  return alias || field.label || field.key;
}

function getDefaultExportFieldWidth(field: CrudFieldConfig) {
  // 默认列宽以最终导出表头为准，中文和英文字符均按一个字符计算。
  const headerLength = [...String(getExportFieldHeader(field))].length;

  return Math.min(Math.max(headerLength * 2 + 6, 1), 255);
}

function getExportFieldWidth(field: CrudFieldConfig) {
  return (
    exportFieldWidths.value[String(field.key)] ??
    getDefaultExportFieldWidth(field)
  );
}

const displayedExportFieldWidths = computed(() =>
  Object.fromEntries(
    orderedExportFields.value.map((field) => [
      String(field.key),
      getExportFieldWidth(field),
    ]),
  ),
);

function getExportFileName() {
  const now = new Date();
  const timestamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const listTitle = activeListTable.value
    ? getListTableTitle(
        activeListTable.value,
        Math.max(0, listTables.value.indexOf(activeListTable.value)),
      )
    : '列表';

  return `${props.config.title}_${listTitle}_${timestamp}.xlsx`;
}

function formatExportCellValue(field: CrudFieldConfig, record: GenericRecord) {
  const value = getTableFieldValue(field, record);

  if (value === null || value === undefined || value === '') {
    return '';
  }

  let displayValue: string;

  if (field.type === 'tenant') {
    const tenant = getTenantDisplay(record);
    displayValue = tenant.id ? `${tenant.name} (${tenant.id})` : tenant.name;
  } else if (isStatusLikeField(field)) {
    displayValue = getStatusTagText(field, value);
  } else if (isNumericField(field)) {
    displayValue = formatNumericValue(field, value);
  } else {
    displayValue = String(getCellDisplayText(field, value)).replace(/^-$/, '');
  }

  return formatCrudExportValue(
    value,
    exportFieldConverters.value[String(field.key)],
    displayValue,
  );
}

function buildListQueryParams(
  pageIndex: number, pageSize: number, sorter = tableSorterState,
  cursorState = activeCursorState.value,
) {
  const params = mergeFixedQuery(
    {
      ...buildSearchParams(),
      ...buildSortParams(sorter),
      pageIndex,
      pageSize,
    },
    menuFixedQuery,
  );
  if (cursorMode.value) {
    const cursor = prepareCrudCursor(cursorState, params);
    delete params.pageIndex;
    delete params.pageSize;
    delete params.cursor;
    params.size = getInitialListTablePageSize();
    if (cursor !== undefined) params.cursor = cursor;
    if (cursorState === activeCursorState.value) pagination.current = cursorState.index + 1;
  }
  dataAttrAccess.assertInput('list', params);
  return params;
}

function showExportLimitWarning() {
  message.warning('最多只能导出5万条记录，请缩小导出范围');
}

const canExportPage = computed(() => {
  if (!canQuery.value || props.config.allowExport === false || cursorMode.value ||
      !isListOperationVisible('tool:export') || !pageEntryPath) return false;
  const moduleId = String(route.meta?.moduleId || 'com.levin.oak.base');
  return hasPermission(moduleId + ':系统数据-页面操作:' + toPathRouteName(pageEntryPath) + ':export');
});
function requireExportPage() {
  if (!pageActive.value || !canExportPage.value) throw new Error('当前页面未授权导出');
}
async function checkExportRecordLimit() {
  requireExportPage();
  await dataAttrAccess.ensure('list');
  const result = await requestList(buildListQueryParams(1, 1), true);
  const total = Number(result.totals || 0);

  if (Number.isFinite(total) && total > EXPORT_MAX_RECORDS) {
    showExportLimitWarning();
    return false;
  }

  return true;
}

async function openExportModal() {
  if (exportLimitChecking.value) {
    return;
  }

  exportLimitChecking.value = true;

  try {
    const canExport = await checkExportRecordLimit();
    if (!canExport) {
      return;
    }

    resetExportFieldConfig();
    selectedExportTemplateId.value = undefined;
    await loadExportTemplates();
    exportModalOpen.value = true;
  } catch (error) {
    console.error(error);
    showCrudError(error, '导出前检查失败');
  } finally {
    exportLimitChecking.value = false;
  }
}

function resetImportState() {
  importSheet.value = null;
  importMappings.value = [];
  importFileName.value = '';
  selectedImportTemplateId.value = undefined;
}

async function openImportModal() {
  if (!canImport.value) {
    return;
  }

  try {
    await dataAttrAccess.ensure('batchCreate');
  } catch (error) {
    showCrudError(error, '属性权限加载失败');
    return;
  }
  resetImportState();
  await loadImportTemplates();
  importModalOpen.value = true;
}

async function handleImportFileChange(file: File) {
  try {
    const sheet = await parseImportFile(file);

    if (sheet.headers.length === 0) {
      message.warning('文件中没有可导入的数据');
      return;
    }

    importFileName.value = file.name;
    importSheet.value = sheet;
    importMappings.value = buildDefaultImportMappings(
      sheet.headers,
      importableFields.value,
    );
    selectedImportTemplateId.value = undefined;
    message.success(`已读取 ${sheet.rows.length} 行数据`);
  } catch (error) {
    console.error(error);
    message.error(getCrudErrorMessage(error, '导入文件解析失败'));
  }
}

function updateImportMapping(
  fieldKey: string,
  patch: Partial<CrudImportMapping>,
) {
  importMappings.value = importMappings.value.map((mapping) =>
    mapping.fieldKey === fieldKey ? { ...mapping, ...patch } : mapping,
  );
}

function getImportTemplateNameSeed() {
  const context = exportTemplateContext.value;

  return `${context.title}${context.listTitle}导入模板`;
}

function buildImportTemplateConfig() {
  return {
    mappings: importMappings.value.map((mapping) => ({ ...mapping })),
    version: 1,
  };
}

function applyImportTemplateConfig(config: { mappings?: CrudImportMapping[] }) {
  const availableKeys = new Set(
    importableFields.value.map((field) => String(field.key)),
  );
  const currentMappings = new Map(
    importMappings.value.map((mapping) => [mapping.fieldKey, mapping] as const),
  );

  importMappings.value = (config.mappings || [])
    .filter((mapping) => availableKeys.has(String(mapping.fieldKey)))
    .map((mapping) => ({
      ...currentMappings.get(String(mapping.fieldKey)),
      ...mapping,
      fieldKey: String(mapping.fieldKey),
    }));

  for (const field of importableFields.value) {
    const fieldKey = String(field.key);

    if (
      !importMappings.value.some((mapping) => mapping.fieldKey === fieldKey)
    ) {
      importMappings.value.push({
        converter: 'trim',
        fieldKey,
      });
    }
  }
}

function handleImportTemplateChange(value?: number | string) {
  selectedImportTemplateId.value =
    value === undefined || value === null ? undefined : String(value);

  if (!selectedImportTemplateId.value) {
    return;
  }

  const template = importTemplates.value.find(
    (item) => getCrudTemplateValue(item) === selectedImportTemplateId.value,
  );

  if (!template) {
    return;
  }

  applyImportTemplateConfig(normalizeImportTemplateConfig(template.config));
  message.success(`已应用导入模板：${template.name}`);
}

async function saveImportTemplate(
  name: string,
  scope: ExportTemplateSaveScope,
) {
  const create = props.config.exportTemplateService?.create;

  if (!create) {
    message.warning('当前页面未配置导入模板保存接口');
    return;
  }

  if (importMappings.value.every((mapping) => !mapping.header)) {
    message.warning('请至少映射一个导入字段');
    return;
  }

  importTemplateSaving.value = true;

  try {
    const context = exportTemplateContext.value;
    const payload = {
      // code 使用地址栏路由和 ListTable 名；targetType 标识当前列表接口。
      ...getTemplateIdentityParams(context),
      config: buildImportTemplateConfig(),
      editable: true,
      enable: true,
      fileType: EXPORT_TEMPLATE_FILE_TYPE,
      groupName: context.title,
      name,
      ...buildCrudTemplateScopePayload(
        scope,
        userStore.userInfo as Record<string, any> | undefined,
      ),
      type: IMPORT_TEMPLATE_TYPE,
    };
    const created = normalizeCreatedCrudTemplate(
      await create(payload, context),
    );
    const savedTemplate = {
      ...payload,
      ...created,
      config: payload.config,
      name: String(created.name || payload.name),
    } as CrudExportTemplateRecord;

    message.success('导入模板已保存');
    await loadImportTemplates();
    const refreshedTemplate =
      importTemplates.value.find((item) =>
        isSameCrudTemplate(item, savedTemplate),
      ) || savedTemplate;

    if (
      !importTemplates.value.some((item) =>
        isSameCrudTemplate(item, refreshedTemplate),
      )
    ) {
      importTemplates.value = [refreshedTemplate, ...importTemplates.value];
    }

    selectedImportTemplateId.value = getCrudTemplateValue(refreshedTemplate);
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
    throw error;
  } finally {
    importTemplateSaving.value = false;
  }
}

function promptSaveImportTemplate() {
  if (importMappings.value.every((mapping) => !mapping.header)) {
    message.warning('请至少映射一个导入字段');
    return;
  }

  let templateName = getImportTemplateNameSeed();
  let templateScope: ExportTemplateSaveScope = 'personal';
  const templateScopeName = `import-template-scope-${Date.now()}`;

  Modal.confirm({
    bodyStyle: {
      minHeight: '18.75rem',
    },
    class: 'vben-crud-export-save-template-modal',
    content: () =>
      h('div', { class: 'vben-crud-export-save-template-form' }, [
        h('label', { class: 'vben-crud-export-save-template-field' }, [
          h('span', { class: 'vben-crud-export-save-template-label' }, [
            h(
              'span',
              { class: 'vben-crud-export-save-template-required' },
              '*',
            ),
            '模板名称',
          ]),
          h(Input, {
            autofocus: true,
            maxlength: 128,
            placeholder: '请输入模板名称',
            value: templateName,
            'onUpdate:value': (value: string) => {
              templateName = value;
            },
            onChange: (event: Event) => {
              templateName = (event.target as HTMLInputElement).value;
            },
          }),
        ]),
        h(
          'div',
          { class: 'vben-crud-export-save-template-scope' },
          EXPORT_TEMPLATE_SCOPE_OPTIONS.map((option) =>
            h(
              'label',
              {
                class: 'vben-crud-export-save-template-scope-option',
                key: option.value,
              },
              [
                h('input', {
                  checked: option.value === templateScope,
                  name: templateScopeName,
                  type: 'radio',
                  value: option.value,
                  onChange: (event: Event) => {
                    const input = event.target as HTMLInputElement;

                    if (input.checked) {
                      templateScope =
                        (input.value as ExportTemplateSaveScope) || 'personal';
                    }
                  },
                }),
                h('span', option.label),
              ],
            ),
          ),
        ),
      ]),
    okText: '保存',
    onOk: async () => {
      const name = templateName.trim();

      if (!name) {
        message.warning('请输入模板名称');
        throw new Error('EMPTY_IMPORT_TEMPLATE_NAME');
      }

      await saveImportTemplate(name, templateScope);
    },
    title: '另存为导入模板',
    width: designModalWidth('46.875rem'),
  });
}

function appendImportConsole(line: string, payload?: unknown) {
  const time = new Date().toLocaleTimeString();
  const text =
    payload === undefined
      ? line
      : `${line}\n${JSON.stringify(payload, null, 2)}`;

  importConsoleLines.value.push(`[${time}] ${text}`);
}

function clearImportConsole() {
  importConsoleLines.value = [];
}

function stopImport() {
  if (!importing.value) {
    return;
  }

  importStopRequested.value = true;
  appendImportConsole('已请求停止导入，当前批次完成后不再提交后续批次');
}

async function copyImportConsole() {
  try {
    await navigator.clipboard?.writeText(importConsoleLines.value.join('\n'));
    message.success('控制台内容已复制');
  } catch {
    message.warning('复制失败');
  }
}

async function handleImportConfirm() {
  try {
    await dataAttrAccess.ensure('batchCreate');
  } catch (error) {
    showCrudError(error, '属性权限加载失败');
    return;
  }
  const apiService = props.config.apiService;

  if (!apiService?.batchCreate || !importSheet.value) {
    return;
  }

  if (missingRequiredImportFieldLabels.value.length > 0) {
    message.warning(
      `必填字段缺少来源列或默认值：${missingRequiredImportFieldLabels.value.join('、')}`,
    );
    return;
  }

  const { records, rowErrors } = importPreviewResult.value;

  if (rowErrors.length > 0) {
    message.warning('存在转换错误，请修正映射或数据后再导入');
    importConsoleOpen.value = true;
    appendImportConsole('导入预检失败', rowErrors);
    return;
  }

  if (records.length === 0) {
    message.warning('没有可导入的数据');
    return;
  }

  dataAttrAccess.assertInput('batchCreate', records);
  const importCheckpoint = dataAttrAccess.checkpoint();
  importing.value = true;
  importStopRequested.value = false;
  importConsoleOpen.value = true;
  appendImportConsole(
    `开始导入 ${records.length} 条数据，每批 ${CRUD_IMPORT_BATCH_SIZE} 条`,
  );

  let successCount = 0;
  const chunks = chunkImportRecords(records);
  let stopped = false;

  try {
    for (let index = 0; index < chunks.length; index += 1) {
      if (importStopRequested.value) {
        stopped = true;
        appendImportConsole(
          `导入已停止，已完成 ${successCount} 条，剩余 ${records.length - successCount} 条未提交`,
        );
        break;
      }

      const chunk = chunks[index] || [];

      appendImportConsole(`提交第 ${index + 1}/${chunks.length} 批`, {
        count: chunk.length,
      });
      dataAttrAccess.assertCheckpoint(importCheckpoint);
      dataAttrAccess.assertInput('batchCreate', chunk);
      const result = await apiService.batchCreate(chunk);

      successCount += chunk.length;
      appendImportConsole(`第 ${index + 1} 批导入成功`, result);
    }

    if (stopped) {
      message.warning(`导入已停止，成功 ${successCount} 条`);
    } else {
      appendImportConsole(`导入完成，成功 ${successCount} 条`);
      message.success(`导入完成，成功 ${successCount} 条`);
    }

    if (successCount > 0) {
      await loadList();
    }
  } catch (error) {
    console.error(error);
    appendImportConsole('导入失败', {
      error: getCrudErrorMessage(error, '导入失败'),
      response: (error as any)?.response?.data,
    });
    showCrudError(error, '导入失败，详情见控制台');
  } finally {
    importing.value = false;
  }
}

// 列表和导出共用显式服务适配；页面指定路径时继续使用标准 HTTP 请求。
function requestList(params: GenericRecord, exporting = false) {
  if (exporting) requireExportPage();
  const headers = exporting ? { 'X-Oak-Export-Page': encodeURIComponent(pageEntryPath) } : undefined;
  return props.config.apiService?.list &&
    !activeListTable.value?.listPath &&
    !props.config.listPath
    ? exporting && props.config.apiService.listForExport
      ? props.config.apiService.listForExport(params, { headers })
      : exporting ? props.config.apiService.list(params, { headers }) : props.config.apiService.list(params)
    : fetchCrudList<GenericRecord>(
        activeListPath.value,
        params,
        props.config.apiModuleBase,
        { headers },
      );
}

async function fetchExportRecords() {
  await dataAttrAccess.ensure('list');
  const exportCheckpoint = dataAttrAccess.checkpoint();
  // 一次导出固定开始时的查询和排序，翻页不读取期间变动的页面草稿。
  const exportQuery = cloneDeep(buildListQueryParams(1, EXPORT_PAGE_SIZE));
  const records: GenericRecord[] = [];
  let pageIndex = 1;
  let previousPageIds: string | undefined;

  while (true) {
    const result = await requestList({
      ...cloneDeep(exportQuery),
      pageIndex,
      pageSize: EXPORT_PAGE_SIZE,
    }, true);
    // 空页同样必须验证权限代际，不能让末页提前退出绕过检查。
    dataAttrAccess.assertCheckpoint(exportCheckpoint);
    const items = result.items || [];

    if (items.length === 0) {
      break;
    }

    // 仅在列表提供稳定 ID 时识别重复页，避免后端忽略页码后导出重复数据。
    const pageIds = items.every((item: GenericRecord) => {
      const id = getRecordValue(item, recordKey.value);
      return id !== null && id !== undefined;
    })
      ? JSON.stringify(items.map((item: GenericRecord) => getRecordValue(item, recordKey.value)))
      : undefined;
    if (pageIndex > 1 && pageIds && pageIds === previousPageIds) {
      throw new Error('导出分页未推进，请检查列表接口');
    }
    previousPageIds = pageIds;

    records.push(...dataAttrAccess.pruneOutput('list', items));

    if (records.length > EXPORT_MAX_RECORDS) {
      showExportLimitWarning();
      throw new Error(EXPORT_LIMIT_ERROR_MESSAGE);
    }

    // 服务端可能裁剪 pageSize；仅在取足可信总数时结束，其余情况读到空页。
    if (
      Number.isFinite(result.totals) &&
      result.totals > 0 &&
      records.length >= result.totals
    ) {
      break;
    }

    pageIndex += 1;
  }

  dataAttrAccess.assertCheckpoint(exportCheckpoint);
  return records;
}

async function handleExportConfirm(verify?: () => void) {
  if (exporting.value) return;
  if (!canExportPage.value) return;
  const fields = selectedExportFields.value;

  if (fields.length === 0) {
    message.warning('请至少选择一个导出字段');
    return;
  }

  exporting.value = true;

  try {
    const exportCheckpoint = dataAttrAccess.checkpoint();
    const records = await fetchExportRecords();
    const summaryContext = userOrgSummaries.contextRevision.value;
    const batches = new Map<string, { tenantId?: string; orgIds: string[]; userIds: string[] }>();
    for (const record of records) {
      const tenantId = summaryTenant(record);
      for (const field of fields) {
        const kind = summaryKind(field);
        if (!kind) continue;
        const raw = getRecordValue(record, field.key);
        const ids = (Array.isArray(raw) ? raw : [raw]).filter((id): id is string => typeof id === 'string' && Boolean(id.trim()));
        if (!ids.length) continue;
        const key = tenantId || '';
        let batch = batches.get(key);
        if (!batch) { batch = { tenantId, orgIds: [], userIds: [] }; batches.set(key, batch); }
        (kind === 'org' ? batch.orgIds : batch.userIds).push(...ids);
      }
    }
    await Promise.all([...batches.values()].map((batch) => userOrgSummaries.load(batch).catch(() => {})));
    dataAttrAccess.assertCheckpoint(exportCheckpoint);
    if (summaryContext !== userOrgSummaries.contextRevision.value) throw new Error('授权范围已变化，请重新导出');
    const columns = fields.flatMap((field) => summaryKind(field)
      ? [{ ...field, key: `__summary_name_${field.key}`, summaryOriginal: field, summaryColumn: 'name' },
         { ...field, key: `__summary_id_${field.key}`, summaryOriginal: field, summaryColumn: 'id' }]
      : [field]);
    const workbook = buildExcelXlsx({
      fields: columns,
      formatCellValue: (field, record) => {
        const column = field as CrudFieldConfig & { summaryOriginal?: CrudFieldConfig; summaryColumn?: string };
        if (!column.summaryOriginal) return formatExportCellValue(field, record);
        const original = column.summaryOriginal;
        const raw = getRecordValue(record, original.key);
        const ids = Array.isArray(raw) ? raw : raw == null || raw === '' ? [] : [raw];
        if (column.summaryColumn === 'id') return ids.join(', ');
        const kind = summaryKind(original)!;
        return ids.map((id: unknown) => {
          const item = userOrgSummaries.get(kind, id, summaryTenant(record));
          return item ? formatUserOrgSummary(item) : '';
        }).join(', ');
      },
      getFieldHeader: (field) => {
        const column = field as CrudFieldConfig & { summaryOriginal?: CrudFieldConfig; summaryColumn?: string };
        return column.summaryOriginal ? `${getExportFieldHeader(column.summaryOriginal)}${column.summaryColumn === 'id' ? ' ID' : '名称'}` : getExportFieldHeader(field);
      },
      getFieldWidth: (field) => getExportFieldWidth((field as CrudFieldConfig & { summaryOriginal?: CrudFieldConfig }).summaryOriginal || field),
      records,
      worksheetName: props.config.title,
    });
    dataAttrAccess.assertCheckpoint(exportCheckpoint);
    requireExportPage();
    verify?.();
    downloadExcelXlsx(workbook, getExportFileName());
    exportModalOpen.value = false;

    try {
      await loadList();
    } catch (error) {
      console.error(error);
      message.warning(`导出成功，共 ${records.length} 条，列表刷新失败`);
      return true;
    }

    message.success(`导出成功，共 ${records.length} 条`);
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === EXPORT_LIMIT_ERROR_MESSAGE
    ) {
      return;
    }

    console.error(error);
    showCrudError(error, '导出失败');
  } finally {
    exporting.value = false;
  }
}

let openedSizes: Map<string, number> | undefined;
function pageSizeKey() {
  return JSON.stringify([
    pageDisplaySettingCode.value,
    activeListPath.value,
    activeListTableName.value,
    activeListTableStateKey.value,
  ]);
}

function measureFirstPage() {
  const table = listSectionRef.value?.querySelector<HTMLElement>('.vben-crud-table');
  const body = table?.querySelector<HTMLElement>('.ant-table-body, .ant-table-content');
  // 首屏按普通行最小高度估算，不读取空状态图或多行记录的实际高度。
  const cell = body?.querySelector<HTMLElement>('.ant-table-placeholder > td') ??
    table?.querySelector<HTMLElement>('.ant-table-thead > tr > th');
  const fallback = getInitialListTablePageSize();
  if (!table?.clientWidth || !body || !cell) return fallback;
  const style = getComputedStyle(cell);
  const rowHeight = Math.max(
    3.5 * effectiveFontSize.value,
    Number.parseFloat(style.lineHeight) +
      Number.parseFloat(style.paddingTop) +
      Number.parseFloat(style.paddingBottom) +
      Number.parseFloat(style.borderBottomWidth),
  );
  const scrollbar = Math.max(0, body.offsetHeight - body.clientHeight);
  const available = availableBodyHeight(table) - scrollbar - effectiveFontSize.value;
  return initialPageSize(available, rowHeight, fallback);
}

// LayoutContent 首次通过 ResizeObserver 写入内容高度。等待该信号，避免按空表的自然高度选档。
async function waitForListLayout() {
  await nextTick();
  if (!listSectionRef.value?.clientWidth || props.embedded || document.hidden) return;
  const root = document.documentElement;
  const ready = () =>
    Number.parseFloat(
      getComputedStyle(root).getPropertyValue(CSS_VARIABLE_LAYOUT_CONTENT_HEIGHT),
    ) > 0;
  if (ready()) return;
  await new Promise<void>(resolve => {
    const finish = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (ready()) finish();
    });
    const timer = window.setTimeout(finish, 200);
    observer.observe(root, { attributes: true, attributeFilter: ['style'] });
  });
}

async function loadList() {
  return loadListWithRetry(0);
}

async function loadListWithRetry(contextRetryCount: number, requestedSort?: TableSorterState) {
  if (!pageActive.value) {
    listRefreshOnActivate = true;
    return;
  }
  const generation = ++listRequestGeneration;
  const tableKey = activeListTableStateKey.value;
  const isCurrent = () =>
    !listUnmounted &&
    generation === listRequestGeneration &&
    tableKey === activeListTableStateKey.value;
  listError.value = '';
  sortFailed.value = false;
  if (!canQuery.value) {
    dataSource.value = [];
    pagination.total = 0;
    loading.value = false;
    captureListTableState();
    return;
  }

  loading.value = true;
  try {
    // 先应用列表切换导致的策略失效，再加载当前列表的真实字段策略。
    await nextTick();
    if (!isCurrent()) return;
    let policyVersion = dataAttrAccess.listPolicyVersion();
    await dataAttrAccess.ensure('list');
    if (!isCurrent()) return;
    if (!cursorMode.value) {
      const sizes = (openedSizes ??= tabPageSizes(tabbarStore, tabKey));
      const key = pageSizeKey();
      if (!sizes.has(key)) {
        // 权限、查询栏和列配置就绪后读布局，首个列表请求直接使用所选档位。
        await waitForListLayout();
        if (!isCurrent()) return;
        sizes.set(key, measureFirstPage());
      }
      pagination.pageSize = sizes.get(key) ?? 10;
    }
    // 布局等待期间字典或页面配置可能更新，必须用当前策略校验查询条件。
    if (policyVersion !== dataAttrAccess.listPolicyVersion()) {
      policyVersion = dataAttrAccess.listPolicyVersion();
      await dataAttrAccess.ensure('list');
      if (!isCurrent()) return;
    }
    const checkListPolicy = () => {
      if (policyVersion !== dataAttrAccess.listPolicyVersion())
        throw new CanceledError('列表字段权限已变化');
    };
    checkListPolicy();
    // 排序只试算首页参数，在当前请求成功前不改动已展示的方向、页码和游标。
    const cursor = requestedSort && cursorMode.value
      ? createCrudCursorState()
      : activeCursorState.value;
    const listParams = buildListQueryParams(
      requestedSort ? 1 : pagination.current,
      pagination.pageSize, requestedSort, cursor,
    );
    const result = await requestList(listParams);
    if (!isCurrent()) return;
    // 即使新策略已就绪，也不能用它接收旧策略下查询的结果。
    checkListPolicy();
    const items = dataAttrAccess.pruneOutput('list', result.items || []);
    if (cursorMode.value) acceptCrudCursor(cursor, result);
    if (requestedSort) {
      copyReactiveRecord<any>(tableSorterState, requestedSort);
      pagination.current = 1;
      if (cursorMode.value) cursorStates[tableKey] = cursor;
    }
    dataSource.value = items;
    loadedTables.add(tableKey);
    if (cursorMode.value) {
      pagination.total = 0;
    } else {
      pagination.total = result.totals || 0;
    }
    captureListTableState();
  } catch (error) {
    if (!isCurrent()) return;
    if (!canQuery.value) {
      dataSource.value = [];
      pagination.total = 0;
      return;
    }
    if (error instanceof CanceledError) {
      if (contextRetryCount < 1) {
        await loadListWithRetry(contextRetryCount + 1, requestedSort);
      } else {
        dataSource.value = [];
        pagination.total = 0;
        captureListTableState();
      }
      return;
    }
    const failure = error as { response?: { status?: number }; status?: number };
    const status = failure?.response?.status ?? failure?.status;
    if (status === 401 || status === 403 || props.clearOnListError) clearListContext();
    sortFailed.value = !!requestedSort && !props.clearOnListError && status !== 401 && status !== 403;
    selectedRowKeys.value = [];
    selectedRows.value = [];
    listError.value =
      isLocalCrudError(error) && !isApiErrorNotified(error)
        ? getCrudErrorMessage(error, '列表加载失败，请重试')
        : getApiErrorMessage(error);
    showCrudError(error, '列表加载失败，请重试');
    captureListTableState();
  } finally {
    if (isCurrent()) loading.value = false;
  }
}

// 宿主在专用业务动作完成后刷新当前列表，仍沿用标准查询与权限校验。
// 外部动作读取弹窗状态，避免替换正在编辑的创建目标。
defineExpose({
  reload: loadList,
  searchFromFirstPage: loadSearchFromFirstPage,
  openCreate: handleCreate,
  isFormOpen: () => modalOpen.value,
  // 供同页面专用表单登记字段并读取其独立展示配置；权限仍由调用方按实际接口校验。
  registerExternalFormElements: (elements: CrudFormElementDeclaration[]) =>
    elements.forEach((element) => formElementRegistry.register(element)),
  getExternalFormDisplayField: (
    view: CrudFormElementView,
    formId: string,
    key: string,
  ) =>
    resolveExternalCrudFormDisplayField(
      pageDisplayConfig.value[view]?.fields,
      formId,
      key,
    ),
  getExternalFormDisplayGroup: (view: CrudFormElementView, key: string) =>
    pageDisplayConfig.value[view]?.groups?.find((item) => item.key === key),
});

// 初始化完成后固定本次字段集合，后续 UI 显隐变化不重置用户修改基准。
function captureFormSnapshot() {
  const fields = focusedJsonFieldKey.value
    ? initialFormFields.value.filter(
        (field) => field.key === focusedJsonFieldKey.value,
      )
    : initialFormFields.value;
  formSnapshotKeys = fields.map((field) => field.key);
  formSnapshotJsonKeys = new Set(
    fields.filter((field) => field.type === 'json').map((field) => field.key),
  );
  initialFormSnapshot = currentFormSnapshot();
  initialFieldValuePaths = getCurrentFormValuePaths();
}

function currentFormSnapshot() {
  return snapshotCrudFormValues(
    Object.fromEntries(formSnapshotKeys.map((key) => [key, formState[key]])),
    formSnapshotJsonKeys,
  );
}

function requestFormClose() {
  if (submitting.value || closeConfirmationOpen) return;
  if (initialFormSnapshot === currentFormSnapshot()) {
    modalOpen.value = false;
    return;
  }
  closeConfirmationOpen = true;
  Modal.confirm({
    width: '26rem',
    cancelText: '继续编辑',
    content: '关闭将放弃本次未保存的修改。',
    okText: '放弃修改并关闭',
    okType: 'danger',
    okButtonProps: { type: 'primary', danger: true },
    title: '确认关闭表单？',
    onOk() {
      if (!submitting.value) modalOpen.value = false;
    },
    afterClose() {
      closeConfirmationOpen = false;
    },
  });
}

// 进入表单即分配会话，后发操作、卸载或身份变化后旧响应不能打开弹窗。
function beginFormOpen() {
  const session = ++jsonEditSession.value;
  const identity = JSON.stringify([
    userStore.userInfo,
    accessStore.accessCodes,
  ]);
  const page = pageDisplaySettingCode.value;
  const apiBase = props.config.apiBase;
  const epoch = getDataAttrPolicyEpoch();
  const isCurrent = () =>
    !listUnmounted &&
    pageActive.value &&
    page === pageDisplaySettingCode.value &&
    apiBase === props.config.apiBase &&
    epoch === getDataAttrPolicyEpoch() &&
    jsonEditSession.value === session &&
    identity === JSON.stringify([userStore.userInfo, accessStore.accessCodes]);
  return { session, isCurrent };
}

async function handleCreate() {
  const { session, isCurrent } = beginFormOpen();
  let defaults: GenericRecord | void;
  try {
    defaults = await props.config.prepareCreate?.();
    await nextTick();
    if (!isCurrent()) return;
    const policyReady = dataAttrAccess.ensure(
      'create',
      !!props.config.prepareCreate,
    );
    const checkpoint = dataAttrAccess.checkpoint();
    await policyReady;
    if (!isCurrent()) return;
    dataAttrAccess.assertCheckpoint(checkpoint);
  } catch (error) {
    if (isCurrent()) showCrudError(error, '新增表单加载失败');
    return;
  }
  focusedJsonFieldKey.value = undefined;
  editingRecord.value = null;
  resetForm();
  lockedCreateValues.value = {};
  if (defaults) {
    for (const field of initialFormFields.value) {
      if (Object.hasOwn(defaults, field.key))
        formState[field.key] = normalizeFormValue(field, defaults[field.key]);
    }
  }
  if (defaults && singlePageForm.value?.lockPreparedFields) {
    const prepared = omitNonPlatformTenantId(defaults, isPlatformUser.value);
    for (const key of singlePageForm.value.lockPreparedFields) {
      if (Object.hasOwn(prepared, key) && prepared[key] != null)
        lockedCreateValues.value[key] = prepared[key];
    }
  }
  initializeFormMode('create');
  if (briefActive.value) props.config.briefOnEnter?.(formState, null);
  captureFormSnapshot();
  modalOpen.value = true;
  for (const field of visibleFormFields.value)
    void hydrateInitialChoiceValue(
      field,
      formState,
      () => modalOpen.value && jsonEditSession.value === session,
    );
}

async function handleEdit(record: GenericRecord) {
  // 自定义详情加载不能将当前只读行升级为可编辑目标。
  if (!canMutateCrudRecord(record)) return;
  const { session, isCurrent } = beginFormOpen();
  try {
    record = props.config.loadEditRecord
      ? await props.config.loadEditRecord(record)
      : record;
    await nextTick();
    if (!isCurrent() || !canMutateCrudRecord(record)) return;
    const policyReady = dataAttrAccess.ensure(
      'update',
      !!props.config.loadEditRecord,
    );
    const checkpoint = dataAttrAccess.checkpoint();
    await policyReady;
    if (!isCurrent() || !canMutateCrudRecord(record)) return;
    dataAttrAccess.assertCheckpoint(checkpoint);
  } catch (error) {
    if (isCurrent()) showCrudError(error, '编辑表单加载失败');
    return;
  }
  focusedJsonFieldKey.value = undefined;
  editingRecord.value = record;
  resetForm(record);
  initializeFormMode('edit');
  if (briefActive.value) props.config.briefOnEnter?.(formState, record);
  captureFormSnapshot();
  modalOpen.value = true;
  for (const field of visibleFormFields.value)
    void hydrateInitialChoiceValue(
      field,
      formState,
      () => modalOpen.value && jsonEditSession.value === session,
    );
}

async function handleJsonFieldEdit(
  record: GenericRecord,
  field: CrudFieldConfig,
) {
  // 独立 JSON 编辑和普通编辑遵守相同的记录只读边界。
  if (!canMutateCrudRecord(record)) return;
  const { isCurrent } = beginFormOpen();
  try {
    record = props.config.loadEditRecord
      ? await props.config.loadEditRecord(record)
      : record;
    await nextTick();
    if (!isCurrent() || !canMutateCrudRecord(record)) return;
    const policyReady = dataAttrAccess.ensure(
      'update',
      !!props.config.loadEditRecord,
    );
    const checkpoint = dataAttrAccess.checkpoint();
    await policyReady;
    if (!isCurrent() || !canMutateCrudRecord(record)) return;
    dataAttrAccess.assertCheckpoint(checkpoint);
  } catch (error) {
    if (isCurrent()) showCrudError(error, '编辑表单加载失败');
    return;
  }
  const currentField = getRowJsonSchemaFields(record).find(
    (item) => item.key === field.key,
  );
  if (!currentField) return;
  field = currentField;
  editingRecord.value = record;
  focusedJsonFieldKey.value = field.key;
  focusedJsonValid.value = true;
  resetForm(record);
  focusedSchemaReady.value = !shouldUseJsonSchemaEditor(
    field,
    formState[field.key],
  );
  captureFormSnapshot();
  modalOpen.value = true;
}

async function handleRetrieve(record: GenericRecord) {
  if (!canOperateTenantRecord(record)) return;
  await dataAttrAccess.ensure('retrieve');
  const params = buildCrudRetrieveParams(record, recordKey.value);

  dataAttrAccess.assertInput('retrieve', params);
  const rawResponse =
    props.config.apiService?.retrieve && !props.config.detailPath
      ? await props.config.apiService.retrieve(params)
      : await requestClient.get(
          buildModuleRequestPath(
            props.config.detailPath || `${props.config.apiBase}/retrieve`,
            props.config.apiModuleBase,
          ),
          {
            baseURL: '',
            params,
          },
        );

  const response = dataAttrAccess.pruneOutput('retrieve', rawResponse);
  if ((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV) {
    const missing = getUndeclaredDetailKeys(
      flattenCrudComplexDetailRecord(response, props.config.complexGroups),
      effectiveFields.value,
      effectiveDetailFields.value,
    );
    for (const key of missing) {
      const identity = `${pageDisplaySettingCode.value}:${key}`;
      if (warnedUndeclaredDetailKeys.has(identity)) continue;
      warnedUndeclaredDetailKeys.add(identity);
      console.warn(`标准 CRUD 详情字段未声明：${identity}`);
    }
  }
  if (response && typeof response === 'object' && !Array.isArray(response)) {
    latestDetailRecord.value = {
      source: pageDisplaySettingCode.value,
      record: response,
    };
  }
  detailSource.value=record;
  openActionResult(
    `${getBusinessTitle(props.config.title)}详情`,
    'showForm',
    response,
    true,
  );
  // 详情首次打开也加载当前有权展示的字典，复用只读展示缓存，不依赖先打开编辑下拉。
  await Promise.all(
    getDetailDisplayFields().map((field) => loadTableDisplayOptions(field)),
  );
}

async function handleDelete(record: GenericRecord, approval?:SubmitGuard) {
  if(agentTaskBusy&&!approval)return;
  if (!canOperateTenantRecord(record) || !canMutateCrudRecord(record)) return;
  try {
    await dataAttrAccess.ensure('delete');
    const deleteParams = buildCrudDeleteParams(record, recordKey.value);
    dataAttrAccess.assertInput('delete', deleteParams);
    const recordId = deleteParams[recordKey.value];

    if(approval){approval.verify(deleteParams);approval.attempted=true}
    const result = await (props.config.apiService?.delete &&
    !props.config.deletePath
      ? props.config.apiService.delete(deleteParams, undefined, record)
      : deleteCrudRecord(
          props.config.deletePath || `${props.config.apiBase}/delete`,
          recordId,
          recordKey.value,
          props.config.apiModuleBase,
        ));
    assertCrudMutationApplied(result, '删除');
    if(approval)return true;
    message.success('删除成功');
    await loadList();
  } catch (error) {
    showCrudError(error, '删除失败');
  }
}

function handleFormOk() {
  if (wizardActive.value && wizardStep.value < wizardSteps.value.length - 1) {
    const keys = new Set(
      wizardSteps.value[wizardStep.value]?.fields.map((field) => field.key),
    );
    if (validateFormFields(keys)) {
      const current = wizardSteps.value[wizardStep.value];
      if (current) validatedSteps.value.add(current.key);
      void selectWizardStep(wizardStep.value + 1);
    }
    return;
  }
  void handleSubmit();
}

async function handleSubmit(approval?:SubmitGuard) {
  if(agentTaskBusy&&!approval)return;
  // 陈旧表单或自定义提交回调不得绕过原记录的只读标志。
  if (editingRecord.value && !canMutateCrudRecord(editingRecord.value)) {
    message.warning('当前记录不可编辑');
    return;
  }
  if (submitting.value) return;
  submitting.value = true;
  try {
    await dataAttrAccess.ensure(editingRecord.value ? 'update' : 'create');
  } catch (error) {
    showCrudError(error, '属性权限加载失败');
    return;
  } finally {
    submitting.value = false;
  }
  const assignmentCheckpoint = dataAttrAccess.checkpoint();
  if (focusedJsonFieldKey.value) {
    if (
      !editingRecord.value ||
      !getRowJsonSchemaFields(editingRecord.value).some(
        (field) => field.key === focusedJsonFieldKey.value,
      )
    ) {
      message.error('当前字段不可编辑');
      return;
    }
    if (!focusedJsonValid.value) {
      message.error('编辑内容不符合JSON或Schema约束，请修正后保存');
      return;
    }
    if (!focusedSchemaReady.value) {
      message.error('编辑器尚未就绪，请等待加载完成或检查配置');
      return;
    }
  }
  if (!validateFormFields()) {
    return;
  }

  const allowedFields = [...submittableFormFields.value];
  const allowedKeys = new Set(allowedFields.map((field) => field.key));
  const excludedFields = effectiveFields.value.filter(
    (field) => !allowedKeys.has(field.key),
  );
  submitting.value = true;

  try {
    const isCreating = editingRecord.value?.[recordKey.value] === undefined;
    // 新增时先保留页面声明的默认值，避免被展示配置隐藏的必填控制字段丢失。
    const payload: GenericRecord = isCreating
      ? { ...props.config.defaultFormValues }
      : {};

    if (editingRecord.value?.[recordKey.value] !== undefined) {
      payload[recordKey.value] = editingRecord.value[recordKey.value];
    }

    if (
      editingRecord.value &&
      editingRecord.value.optimisticLock !== undefined &&
      editingRecord.value.optimisticLock !== null
    ) {
      payload.optimisticLock = editingRecord.value.optimisticLock;
    }

    for (const field of allowedFields) {
      if (
        unsubmittedGroupKeys.value.has(field.key) ||
        !shouldSubmitCrudFormField(field, isCreating ? 'create' : 'edit')
      ) {
        continue;
      }

      if (field.complexGroupKey) {
        continue;
      }
      if (field.type === 'area-cascader') {
        if (
          isCreating &&
          shouldOmitEmptyChoiceFormField(field, formState[field.key])
        ) {
          continue;
        }

        applyAreaCascaderValueToRecord(
          payload,
          field,
          formState[field.key],
          getFieldOptions(field),
          !isCreating,
        );
        continue;
      }

      const originalValue = editingRecord.value
        ? getRecordValue(editingRecord.value, field.key)
        : undefined;
      const value =
        editingRecord.value &&
        shouldPreserveUnmatchedCrudChoiceValue(
          field,
          originalValue,
          formState[field.key],
          getFieldOptions(field),
        )
          ? originalValue
          : serializeSubmittableFormValue(
              field,
              formState[field.key],
              !isCreating,
            );

      if (isCreating && shouldOmitEmptyChoiceFormField(field, value)) {
        continue;
      }

      payload[field.key] = value;
    }

    const complexValues = { ...formState };
    for (const field of allowedFields) {
      if (!field.complexGroupKey) continue;
      if (field.type === 'area-cascader') {
        const areaValue: GenericRecord = {};
        applyAreaCascaderValueToRecord(
          areaValue,
          field,
          formState[field.key],
          getFieldOptions(field),
          !isCreating,
        );
        complexValues[field.key] =
          areaValue[field.areaCascader?.valueKey || field.key];
        continue;
      }
      complexValues[field.key] = serializeSubmittableFormValue(
        field,
        formState[field.key],
        !isCreating,
      );
    }
    const allowedComplexGroups = (props.config.complexGroups || [])
      .map((group) => ({
        ...group,
        fieldMappings: Object.fromEntries(
          Object.entries(group.fieldMappings).filter(([key]) =>
            allowedKeys.has(key),
          ),
        ),
      }))
      .filter((group) => Object.keys(group.fieldMappings).length > 0);
    const complexGroupPayload = buildCrudComplexGroupPayload(
      allowedComplexGroups,
      complexGroupEnabled,
      complexValues,
    );
    for (const field of allowedFields) {
      if (!field.complexGroupKey || field.type !== 'area-cascader') {
        continue;
      }
      const group = props.config.complexGroups?.find(
        (item) => item.key === field.complexGroupKey,
      );
      const nestedKey = group?.fieldMappings[field.key];
      const target = group
        ? getRecordValue(complexGroupPayload, group.submitKey)
        : undefined;
      if (!nestedKey || !target) {
        continue;
      }
      applyAreaCascaderValueToRecord(
        target,
        {
          ...field,
          areaCascader: {
            ...field.areaCascader,
            valueKey: nestedKey,
          },
        },
        formState[field.key],
        getFieldOptions(field, formState),
        !isCreating,
      );
    }
    Object.assign(payload, complexGroupPayload);

    const createPath = resolveCrudPath(
      props.config.createPath,
      `${props.config.apiBase}/create`,
      payload,
      editingRecord.value,
    );
    const transformedPayload = props.config.transformSubmit
      ? await props.config.transformSubmit(payload, editingRecord.value)
      : payload;
    let finalPayload = omitExcludedCrudFields(
      omitNonPlatformTenantId(transformedPayload, isPlatformUser.value),
      excludedFields,
      props.config.complexGroups,
      isCreating
        ? (props.config.createSubmitKeys ?? [])
        : [recordKey.value, 'optimisticLock'],
    );

    // 简要表单的页面专属输入只能映射到本接口仍允许的字段。
    if (briefActive.value && props.config.finalizeBriefSubmit) {
      finalPayload = props.config.finalizeBriefSubmit(
        finalPayload,
        formState,
        editingRecord.value,
        (key) => {
          const field = effectiveFields.value.find((item) => item.key === key);
          if (
            !field ||
            !platformAllows(isCreating ? 'create' : 'edit', key) ||
            getPageDisplayField(isCreating ? 'create' : 'edit', key).hidden
          )
            return false;
          return (
            dataAttrAccess.allowed(
              isCreating ? 'create' : 'update',
              'input',
              field,
            ) &&
            shouldShowCrudFormField(
              field,
              isCreating ? 'create' : 'edit',
              userStore.userInfo,
            ) &&
            !isFieldDisabledOnEdit(field) &&
            !unsubmittedGroupKeys.value.has(field.key)
          );
        },
      );
    }

    // 展示配置隐藏的新增默认字段仍是服务端契约的一部分，不能被白名单剔除。
    if (isCreating) {
      finalPayload = {
        ...props.config.defaultFormValues,
        ...finalPayload,
      };
    }

    if (!isCreating) {
      finalPayload[recordKey.value] = editingRecord.value?.[recordKey.value];
      if (editingRecord.value?.optimisticLock !== undefined)
        finalPayload.optimisticLock = editingRecord.value.optimisticLock;
    }


    if (focusedJsonFieldKey.value && editingRecord.value) {
      finalPayload = buildCrudJsonFieldUpdatePayload(
        focusedJsonFieldKey.value,
        finalPayload,
        editingRecord.value,
        recordKey.value,
        isPlatformUser.value,
      );
    }

    // 租户输入虽可不参与表单，原记录的租户仍是更新目标的技术定位上下文。
    if (!isCreating && editingRecord.value)
      finalPayload = withCrudUpdateTenantContext(
        finalPayload,
        editingRecord.value,
      );

    // 只为明确声明的组织对象及可提交组织字段附加强制更新标记。
    finalPayload = forceOrganizedObjectOrgUpdate(
      finalPayload,
      !isCreating &&
        props.config.organizedObject === true &&
        (userStore.userInfo as { canAccessAllOrg?: boolean } | null)
          ?.canAccessAllOrg === true,
    );
    dataAttrAccess.assertCheckpoint(assignmentCheckpoint);
    finalPayload = dataAttrAccess.prepareAssignment(
      isCreating ? 'create' : 'update',
      finalPayload,
      effectiveFields.value.filter(
        (field) =>
          field.form !== false &&
          !field.readOnly &&
          isFieldVisible(field) &&
          shouldShowCrudFormField(
            field,
            isCreating ? 'create' : 'edit',
            userStore.userInfo,
          ) &&
          shouldSubmitCrudFormField(field, isCreating ? 'create' : 'edit') &&
          !isFieldDisabledOnEdit(field),
      ),
      Object.keys(menuFixedQuery),
    );
    if (!isCreating) finalPayload = applyCrudFieldForceUpdates(
      finalPayload, allowedFields, pageDisplayConfig.value.edit?.fields || [],
      shouldAutoForceUpdateField(pageDisplayConfig.value), props.config.complexGroups,
    );
    dataAttrAccess.assertValueAssignment(
      isCreating ? 'create' : 'update',
      finalPayload,
      initialFieldValuePaths,
    );
    // 继承字段不能被展示设置、字段权限变化或转换静默丢弃。
    if (isCreating) {
      for (const [key, value] of Object.entries(lockedCreateValues.value)) {
        if (finalPayload[key] !== value) throw new Error('新增归属信息不可用，请重新选择');
      }
    }
    // 最终载荷在转换及权限投影后重验，不能把已验证的必填值改成空值再发送。
    for (const field of allowedFields) {
      const source = effectiveFields.value.find(item => item.key === field.key);
      if (!isRequiredSubmitField(source, isCreating ? 'create' : 'edit')) continue;
      const group = props.config.complexGroups?.find(item => item.key === field.complexGroupKey);
      const path = group ? `${group.submitKey}.${group.fieldMappings[field.key]}` : field.key;
      const error = requiredSubmitValueError(field, getRecordValue(finalPayload, path), finalPayload);
      if (error) { message.warning(getFormValidationMessage(field, error)); return; }
    }
    if (approval) {
      approval.verify(finalPayload);
      approval.attempted = true;
    }
    const confirmCreated = isCreating ? captureWriteEvidence(false) : undefined;
    const savingTable = activeListTableStateKey.value;
    const savedKey = recordKey.value;
    let savedId = String(editingRecord.value?.[recordKey.value] ?? '');
    if (isCreating) {
      const created = await (props.config.apiService?.create &&
      !props.config.createPath
        ? props.config.apiService.create(finalPayload)
        : createCrudRecord(
            createPath,
            finalPayload,
            props.config.apiModuleBase,
          ));
      savedId = String(
        typeof created === 'object' && created !== null
          ? ((created as GenericRecord)[recordKey.value] ?? '')
          : (created ?? ''),
      );
    } else {
      if (props.config.confirmUpdate) {
        const original = editingRecord.value;
        if (
          !original ||
          !(await props.config.confirmUpdate(finalPayload, original))
        )
          return;
        dataAttrAccess.assertCheckpoint(assignmentCheckpoint);
        if (editingRecord.value !== original) return;
      }
      const result = await (props.config.apiService?.update &&
      !props.config.updatePath
        ? props.config.apiService.update(finalPayload)
        : updateCrudRecord(
            props.config.updatePath || `${props.config.apiBase}/update`,
            finalPayload,
            props.config.apiModuleBase,
          ));
      assertCrudMutationApplied(result, '更新');
    }

    if(approval){approval.savedId=savedId;modalOpen.value=false;return true}
    // 主记录已保存后附加操作失败属于部分成功，不再重提创建请求。
    let afterSaveWarning: string | undefined;
    if (props.config.afterSave) {
      try {
        afterSaveWarning = await props.config.afterSave({
          created: isCreating,
          editingRecord: editingRecord.value,
          formState,
          id: savedId,
        });
      } catch {
        afterSaveWarning = isCreating
          ? '资料已创建，后续操作未完成，请在列表中重试'
          : '资料已更新，后续操作未完成，请在列表中重试';
      }
    }
    if (isCreating && savedId && props.config.followCreatedTenant) {
      resetCursorPage();
      const tenant = submittableSearchFields.value.find((field) => field.key === 'tenantId');
      if (isPlatformUser.value && tenant && !isSearchFieldInteractionDisabled(tenant)) {
        updateSearchFieldInput(tenant, finalPayload.tenantId || undefined);
        void hydrateInitialChoiceValue(tenant, searchState);
      }
    }
    if (afterSaveWarning) message.warning(afterSaveWarning);
    else message.success(isCreating ? '创建成功' : '更新成功');

    modalOpen.value = false;
    const priorList = dataSource.value;
    await loadList();
    // 仅关联本次提交后同一页面实际取得的新列表，不使用陈旧行或仅凭名称确认。
    if (confirmCreated && savedId && canQuery.value &&
        pageActive.value && !listError.value && !loading.value && priorList !== dataSource.value &&
        savingTable === activeListTableStateKey.value && savedKey === recordKey.value) {
      dataAttrAccess.assertCheckpoint(assignmentCheckpoint);
      const version = createdRowVersion(dataSource.value, savedKey, savedId, finalPayload);
      if (version) confirmCreated(savedId, version);
    }
  } catch (error) {
    if (approval?.attempted) approval.onFailure?.(error);
    showCrudError(error, '保存失败');
  } finally {
    submitting.value = false;
  }
}

function resetSearch() {
  suppressAutoSearch = true;
  const hadSort = Boolean(tableSorterState.order);
  resetReactiveRecord(tableSorterState);
  for (const field of submittableSearchFields.value)
    searchState[field.key] = undefined;
  for (const item of searchFieldItems.value) {
    if (item.kind === 'range') {
      searchState[item.key] = undefined;
      continue;
    }

    searchState[item.field.key] = undefined;
  }

  Object.assign(searchState, props.config.initialQuery || {});
  applyEditableSearchDefault();
  applyPageDisplayQueryDefaults();
  for (const field of searchFields.value)
    void hydrateInitialChoiceValue(field, searchState);

  resetCursorPage();
  if (hadSort || (!cursorMode.value && !props.config.initialQuery)) void loadList();
  void nextTick(() => {
    suppressAutoSearch = false;
  });
}

function applyPageDisplayQueryDefaults() {
  for (const field of effectiveFields.value.filter(
    (item) => item.search && isFieldVisible(item),
  )) {
    const configuredDefault = getPageDisplayField(
      'query',
      field.key,
    )?.defaultValue;
    if (configuredDefault && 'value' in configuredDefault) {
      searchState[field.key] = isChoiceFormField(field)
        ? normalizeFormValue(field, configuredDefault.value)
        : configuredDefault.value;
    }
  }
  for (const item of searchFieldItems.value) {
    if (item.kind !== 'range') continue;
    const values = [searchState[item.startKey], searchState[item.endKey]];
    if (values.some((value) => value !== undefined))
      searchState[item.key] = values;
  }
}

function applyEditableSearchDefault() {
  if (
    shouldApplyEditableSearchDefault(
      isPlatformUser.value,
      searchFieldItems.value,
    )
  ) {
    searchState.editable = 'true';
  }
}

function normalizeTableSorter(sorter: any): TableSorterState {
  const sorterItem = Array.isArray(sorter)
    ? sorter.find((item) => item?.order)
    : sorter;
  const order = sorterItem?.order;

  if (order !== 'ascend' && order !== 'descend') {
    return {};
  }

  const field =
    sorterItem?.column?.sortField ??
    sorterItem?.field ??
    sorterItem?.columnKey ??
    sorterItem?.column?.key ??
    sorterItem?.column?.dataIndex;

  if (!field) {
    return {};
  }

  return {
    columnKey: sorterItem?.columnKey ?? sorterItem?.column?.key,
    field: String(Array.isArray(field) ? field.join('.') : field),
    order,
  };
}

function handleTableChange(page: any, _filters: any, sorter: any, extra?: { action?: string }) {
  if (extra?.action === 'sort' || cursorMode.value) {
    void loadListWithRetry(0, normalizeTableSorter(sorter));
    return;
  }
  pagination.current = page.current || 1;
  if (CRUD_PAGE_SIZES.includes(String(page.pageSize))) {
    pagination.pageSize = Number(page.pageSize);
  }
  const sizes = (openedSizes ??= tabPageSizes(tabbarStore, tabKey));
  sizes.set(pageSizeKey(), pagination.pageSize);
  copyReactiveRecord<any>(tableSorterState, normalizeTableSorter(sorter));
  loadList();
}

function handleListTableChange(key: number | string) {
  const previousKey = activeListTableStateKey.value;
  const nextKey = String(key || '');

  if (!nextKey || nextKey === previousKey) {
    return;
  }

  captureListTableState(previousKey);
  activeListTableKey.value = nextKey;
  temporaryTableColumnWidths.value = {};
  temporaryResizeBaseline.value = null;
  restoreListTableState(nextKey);
  loadTableColumnPreference();
  void loadList();
  updateTableScrollY();
}

function toggleSearchExpanded() {
  searchExpanded.value = !searchExpanded.value;
}

let suppressAutoSearch = false;
let initialChoiceValueChange = false;
const SINGLE_TEXT_QUERY_AUTOSEARCH_DELAY = 1000;
let singleTextQueryAutoSearchTimer: ReturnType<typeof setTimeout> | undefined;

function clearSingleTextQueryAutoSearchTimer() {
  if (singleTextQueryAutoSearchTimer !== undefined) {
    clearTimeout(singleTextQueryAutoSearchTimer);
    singleTextQueryAutoSearchTimer = undefined;
  }
}

function loadSearchFromFirstPage() {
  resetCursorPage();
  void loadList();
}

function scheduleSingleTextQueryAutoSearch() {
  clearSingleTextQueryAutoSearchTimer();
  if (!pageActive.value) return;
  singleTextQueryAutoSearchTimer = setTimeout(() => {
    singleTextQueryAutoSearchTimer = undefined;
    if (!pageActive.value) return;
    if (
      !shouldAutoQuery(
        singleTextQueryAutoSearchEnabled.value,
        autoSearchReady.value,
        suppressAutoSearch || initialChoiceValueChange,
      )
    ) {
      return;
    }
    loadSearchFromFirstPage();
  }, SINGLE_TEXT_QUERY_AUTOSEARCH_DELAY);
}

function handleSingleTextQuerySearchEnter() {
  clearSingleTextQueryAutoSearchTimer();
  loadSearchFromFirstPage();
}

watch(
  searchState,
  () => {
    if (!pageActive.value) {
      clearSingleTextQueryAutoSearchTimer();
      return;
    }
    if (
      shouldAutoQuery(
        autoSearchEnabled.value,
        autoSearchReady.value,
        suppressAutoSearch || initialChoiceValueChange,
      )
    ) {
      clearSingleTextQueryAutoSearchTimer();
      loadSearchFromFirstPage();
      return;
    }

    if (
      shouldAutoQuery(
        singleTextQueryAutoSearchEnabled.value,
        autoSearchReady.value,
        suppressAutoSearch,
      )
    ) {
      scheduleSingleTextQueryAutoSearch();
      return;
    }

    clearSingleTextQueryAutoSearchTimer();
  },
  { deep: true },
);

watch([inlineQuery,searchExpanded,showAdvancedSearchToggle,searchFieldItems,actionFontSize],()=>{void nextTick(updateSearchPanelWidth)});
watch(singleTextQueryAutoSearchEnabled, (enabled) => {
  if (!enabled) {
    clearSingleTextQueryAutoSearchTimer();
  }
});

async function refreshTable() {
  await loadList();
}

function toggleTableFullscreen() {
  tableFullscreen.value = !tableFullscreen.value;
  updateTableScrollY();
}

function getDefaultTableColumnFixed(field: CrudFieldConfig) {
  if (field.fixed === true) {
    return 'left';
  }

  return field.fixed === 'left' || field.fixed === 'right'
    ? field.fixed
    : undefined;
}

function getEffectiveTableColumnFixed(field: CrudFieldConfig) {
  return effectiveTableColumnFixedMap.value[getTableFieldKey(field)];
}

function resolveConfiguredTableColumnFixed(field: CrudFieldConfig) {
  const configuredFixed = getPageDisplayHeader(field.key)?.fixed;
  if (configuredFixed === 'left' || configuredFixed === 'right') {
    return configuredFixed;
  }

  if (configuredFixed === 'none') {
    return undefined;
  }

  // 历史展示设置未保存固定位置时，继续继承页面字段的开发默认。
  return getDefaultTableColumnFixed(field);
}

function resetReactiveRecord(record: Record<string, any>) {
  for (const key of Object.keys(record)) {
    delete record[key];
  }
}

function copyReactiveRecord<T = any>(
  target: Record<string, T>,
  source: Record<string, T>,
) {
  resetReactiveRecord(target);

  for (const [key, value] of Object.entries(source)) {
    target[key] = value;
  }
}

function getTableFieldKey(field: CrudFieldConfig) {
  return String(field.key);
}

function pruneTableColumnPreference() {
  const availableKeys = new Set(
    tableFields.value.map((field) => getTableFieldKey(field)),
  );
  const nextHiddenKeys = hiddenTableColumnKeys.value.filter((key) =>
    availableKeys.has(key),
  );
  const nextOrderedKeys = [
    ...orderedTableColumnKeys.value.filter((key) => availableKeys.has(key)),
    ...tableFields.value
      .map((field) => getTableFieldKey(field))
      .filter((key) => !orderedTableColumnKeys.value.includes(key)),
  ];

  if (
    nextHiddenKeys.length !== hiddenTableColumnKeys.value.length ||
    nextOrderedKeys.some(
      (key, index) => key !== orderedTableColumnKeys.value[index],
    )
  ) {
    hiddenTableColumnKeys.value = nextHiddenKeys;
    orderedTableColumnKeys.value = nextOrderedKeys;
    return true;
  }

  return false;
}

function saveTableColumnPreference() {
  if (!canCustomizeTableColumnsLocally.value) {
    return;
  }

  if (typeof window === 'undefined') {
    return;
  }

  pruneTableColumnPreference();

  const defaultOrder = tableFields.value.map((field) =>
    getTableFieldKey(field),
  );
  if (
    hiddenTableColumnKeys.value.length === 0 &&
    orderedTableColumnKeys.value.every(
      (key, index) => key === defaultOrder[index],
    )
  ) {
    clearTableColumnPreference();
    return;
  }

  window.localStorage.setItem(
    tableColumnPreferenceStorageKey.value,
    JSON.stringify(
      buildTableColumnPreference(
        hiddenTableColumnKeys.value,
        orderedTableColumnKeys.value,
      ),
    ),
  );
  hasStoredTableColumnPreference.value = true;
}

function clearTableColumnPreference() {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(tableColumnPreferenceStorageKey.value);
  }
  hasStoredTableColumnPreference.value = false;
}

function resetTableColumnPreferenceState() {
  hiddenTableColumnKeys.value = [];
  orderedTableColumnKeys.value = [];
  hasStoredTableColumnPreference.value = false;
}

function loadTableColumnPreference() {
  if (!canCustomizeTableColumnsLocally.value) {
    resetTableColumnPreferenceState();
    columnSettingsOpen.value = false;
    return;
  }

  if (typeof window === 'undefined') {
    return;
  }

  resetTableColumnPreferenceState();

  const rawValue = window.localStorage.getItem(
    tableColumnPreferenceStorageKey.value,
  );

  if (!rawValue) {
    hasStoredTableColumnPreference.value = false;
    return;
  }

  const preference = readTableColumnPreference(
    rawValue,
    tableFields.value.map((field) => getTableFieldKey(field)),
  );

  hiddenTableColumnKeys.value = preference.hiddenKeys;
  orderedTableColumnKeys.value = preference.orderedKeys;
  hasStoredTableColumnPreference.value = preference.hasStoredPreference;

  if (preference.invalid) {
    console.warn('读取表格列设置失败，已恢复默认列设置。');
    clearTableColumnPreference();
  }
}

function commitTableColumns() {
  updateTableScrollY();
  saveTableColumnPreference();
}

function isTableColumnVisible(key: string) {
  return !hiddenTableColumnKeys.value.includes(String(key));
}

function moveTableColumn(key: string, target: string) {
  const keys = orderedTableFields.value.map(getTableFieldKey);
  const next = moveColumn(keys, key, target);
  if (next === keys) return;
  orderedTableColumnKeys.value = next;
  commitTableColumns();
}

function shiftTableColumn(index: number, offset: -1 | 1) {
  const fields = orderedTableFields.value;
  const field = fields[index];
  const target = fields[index + offset];
  if (field && target) {
    moveTableColumn(getTableFieldKey(field), getTableFieldKey(target));
  }
}

function setTableColumnVisible(key: string, visible: boolean) {
  const columnKey = String(key);
  const nextHiddenKeys = hiddenTableColumnKeys.value.filter(
    (hiddenKey) => hiddenKey !== columnKey,
  );

  if (!visible) {
    const remainingVisibleCount =
      tableFields.value.length - nextHiddenKeys.length - 1;

    if (remainingVisibleCount <= 0) {
      message.warning('至少保留一列');
      return;
    }

    nextHiddenKeys.push(columnKey);
  }

  hiddenTableColumnKeys.value = nextHiddenKeys;
  commitTableColumns();
}

function setAllTableColumnsVisible(visible: boolean) {
  if (visible) {
    hiddenTableColumnKeys.value = [];
    commitTableColumns();
    return;
  }

  if (tableFields.value.length <= 1) {
    message.warning('至少保留一列');
    return;
  }

  hiddenTableColumnKeys.value = tableFields.value
    .slice(1)
    .map((field) => String(field.key));
  commitTableColumns();
}

function resetTableColumns() {
  hiddenTableColumnKeys.value = [];
  orderedTableColumnKeys.value = [];
  clearTableColumnPreference();
  updateTableScrollY();
}

function getAreaCascaderSelectableLevels(
  field: CrudFieldConfig,
  state: GenericRecord,
) {
  const valueKey = field.areaCascader?.valueKey || field.key;
  return resolveAdministrativeAreaSelectableLevels(
    field.areaCascader?.selectableLevels,
    state[valueKey] ?? state[field.key],
  );
}

function getFieldOptions(
  field: CrudFieldConfig,
  state: GenericRecord = formState,
): any[] {
  if (field.type === 'area-cascader') {
    return restrictAdministrativeAreaOptionsByLevels(
      areaCascaderRestrictedOptions[field.key] ||
        getAdministrativeAreaCascaderOptions(),
      getAreaCascaderSelectableLevels(field, state),
    );
  }
  return normalizeCrudChoiceOptions(
    field,
    optionState[field.key] || field.options || [],
  );
}

/** 受控选项仅用于新增/编辑，列表和查询保持原始展示选项。 */
function getCurrentFormValuePaths() {
  const currentValues: Record<string, unknown> = {};
  for (const item of props.config.fields || []) {
    const value = formState[item.key];
    currentValues[resolveCrudDataAttrPath(item, props.config)] = Array.isArray(
      value,
    )
      ? [...value]
      : value;
  }
  return currentValues;
}
function getFormValueScope(field: CrudFieldConfig) {
  return dataAttrAccess.allowedValues(
    editingRecord.value ? 'update' : 'create',
    field,
    getCurrentFormValuePaths(),
  );
}
function getFormFieldOptions(field: CrudFieldConfig): any[] {
  const allowed = getFormValueScope(field);
  const options = getFieldOptions(field);
  return allowed === undefined
    ? options
    : options.filter((option) => allowed.has(String(option.value)));
}

function getTableDisplayFieldOptions(field: CrudFieldConfig) {
  return tableDisplayOptionState[field.key] || getFieldOptions(field);
}

function isTableDisplayOptionLoading(field: CrudFieldConfig) {
  return (
    tableDisplayOptionLoadingState[field.key] &&
    !tableDisplayOptionLoadedState[field.key]
  );
}

function isAreaCascaderLevelRestricted(
  field: CrudFieldConfig,
  state: GenericRecord,
) {
  return getAreaCascaderSelectableLevels(field, state).length < 3;
}

async function handleAreaCascaderDropdownVisibleChange(
  field: CrudFieldConfig,
  open: boolean,
  state: GenericRecord,
) {
  if (!open) return;
  const context = resolveAreaCascaderOpenAreaContext(field, state);
  if (!hasOpenAreaContext(context)) {
    areaCascaderRestrictedOptions[field.key] =
      getAdministrativeAreaCascaderOptions();
    return;
  }
  optionLoadingState[field.key] = true;
  try {
    areaCascaderRestrictedOptions[field.key] = filterAdministrativeAreaOptions(
      await getCurrentOpenAreaCodes(context),
    );
  } catch (error) {
    notifyApiErrorOnce(error);
    areaCascaderRestrictedOptions[field.key] = [];
  } finally {
    optionLoadingState[field.key] = false;
  }
}

function resolveAreaCascaderOpenAreaContext(
  field: CrudFieldConfig,
  state: GenericRecord,
) {
  const context = field.areaCascader?.openAreaContext;
  return {
    bizCategory: resolveCrudDynamicTextWithState(context?.bizCategory, state),
    bizType: resolveCrudDynamicTextWithState(context?.bizType, state),
    domain: resolveCrudDynamicTextWithState(context?.domain, state),
  };
}

function resolveCrudDynamicTextWithState(
  value: CrudDynamicText | undefined,
  state: GenericRecord,
) {
  return typeof value === 'function' ? value(state) : value;
}

function resolveCrudDynamicText(value: CrudDynamicText | undefined) {
  return resolveCrudDynamicTextWithState(value, formState);
}

function getFormFieldLabel(field: CrudFieldConfig) {
  const configured = getPageDisplayField(editingRecord.value ? 'edit' : 'create', field.key).label;
  if (configured) return configured;
  if (briefActive.value && field.briefLabel) return field.briefLabel;
  return resolveCrudDynamicText(field.formLabel) || field.label;
}

function getFormFieldHelp(field: CrudFieldConfig) {
  return resolveCrudDynamicText(field.help);
}

// 三个输入视图独立消费展示覆盖；默认提示仍来自字段原配置。
function getPlaceholder(field: CrudFieldConfig, view: 'query' | 'create' | 'edit' = editingRecord.value ? 'edit' : 'create') {
  const configured = getPageDisplayField(view, field.key);
  const placeholder = configured.placeholder?.trim() || resolveCrudDynamicTextWithState(field.placeholder, view === 'query' ? searchState : formState);
  if (placeholder) return placeholder;
  const label = configured.label || (view === 'query' ? field.label : getFormFieldLabel(field));
  const selection = ['area-cascader', 'org-tree-select', 'user-tree-select', 'role-select', 'select', 'switch'].includes(field.type || '');
  return `${selection ? '请选择' : '请输入'}${label}`;
}
function getRangePlaceholders(item: SearchFieldItem): [string, string] {
  const configured = getPageDisplayField('query', item.key);
  const startKey = item.kind === 'range' ? item.startKey : item.key;
  const endKey = item.kind === 'range' ? item.endKey : item.key;
  const startField = effectiveFields.value.find(field => field.key === startKey);
  const endField = effectiveFields.value.find(field => field.key === endKey);
  return [
    configured.rangeStartPlaceholder?.trim() || getPageDisplayField('query', startKey).rangeStartPlaceholder?.trim() || getPageDisplayField('query', startKey).placeholder?.trim() || startField?.rangeStartPlaceholder || resolveCrudDynamicTextWithState(startField?.placeholder, searchState) || `开始${searchFieldName(item)}`,
    configured.rangeEndPlaceholder?.trim() || getPageDisplayField('query', startKey).rangeEndPlaceholder?.trim() || getPageDisplayField('query', endKey).rangeEndPlaceholder?.trim() || getPageDisplayField('query', endKey).placeholder?.trim() || endField?.rangeEndPlaceholder || resolveCrudDynamicTextWithState(endField?.placeholder, searchState) || `结束${searchFieldName(item)}`,
  ];
}

function getSearchFieldSlotName(field: CrudFieldConfig) {
  return `search-field-${field.key}`;
}

function resolveSearchFieldSlotName(field: CrudFieldConfig) {
  const slotName = getSearchFieldSlotName(field);
  return slots[slotName] ? slotName : 'search-field';
}

function hasSearchFieldSlot(field: CrudFieldConfig) {
  return Boolean(slots[getSearchFieldSlotName(field)] || slots['search-field']);
}

function getFormFieldSlotName(field: CrudFieldConfig) {
  return `form-field-${field.key}`;
}

function resolveFormFieldSlotName(field: CrudFieldConfig) {
  const slotName = getFormFieldSlotName(field);
  return slots[slotName] ? slotName : 'form-field';
}

function hasFormFieldSlot(field: CrudFieldConfig) {
  return Boolean(slots[getFormFieldSlotName(field)] || slots['form-field']);
}

function getTableCellSlotName(key: unknown) {
  return typeof key === 'string' ? `table-cell-${key}` : '';
}

function resolveTableCellSlotName(key: unknown) {
  const slotName = getTableCellSlotName(key);
  return slotName && slots[slotName] ? slotName : 'table-cell';
}

function hasTableCellSlot(key: unknown) {
  const slotName = getTableCellSlotName(key);
  return Boolean((slotName && slots[slotName]) || slots['table-cell']);
}

function isImageUploadField(field: CrudFieldConfig) {
  return field.type === 'image';
}

function isFileUploadField(field: CrudFieldConfig) {
  return field.type === 'file' || field.type === 'image';
}

function isMultiUploadField(field: CrudFieldConfig) {
  return typeof field.multiple === 'function'
    ? field.multiple(formState)
    : !!field.multiple;
}

function getUploadMaxCount(field: CrudFieldConfig) {
  if (typeof field.maxUploadCount === 'function') {
    return field.maxUploadCount(formState);
  }
  return field.maxUploadCount || (isMultiUploadField(field) ? undefined : 1);
}

function shouldShowUploadTrigger(field: CrudFieldConfig) {
  return isMultiUploadField(field) || getUploadUrls(field).length === 0;
}

function getUploadUrls(field: CrudFieldConfig) {
  return getUploadUrlsFromValue(formState[field.key]);
}

function getUploadUrlsFromValue(value: any) {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }

  return String(value || '')
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function getUploadFileList(field: CrudFieldConfig): UploadFile[] {
  return getUploadUrls(field).map((url, index) => ({
    name: url.split('/').pop() || `${field.label}${index + 1}`,
    status: 'done',
    uid: `${field.key}-${index}-${url}`,
    url,
  }));
}

function setUploadUrls(field: CrudFieldConfig, urls: string[]) {
  updateFormFieldInput(
    field,
    isMultiUploadField(field) ? urls : (urls[0] ?? ''),
  );
}

function replaceUploadUrl(
  field: CrudFieldConfig,
  oldUrl: string,
  newUrl: string,
) {
  const urls = getUploadUrls(field);
  const index = urls.indexOf(oldUrl);

  if (index === -1) {
    setUploadUrls(
      field,
      isMultiUploadField(field) ? [...urls, newUrl] : [newUrl],
    );
    return;
  }

  urls[index] = newUrl;
  setUploadUrls(field, urls);
}

function cropResultToFile(result: Blob | string, fileName: string) {
  if (result instanceof Blob) {
    return new File([result], fileName, { type: result.type || 'image/png' });
  }

  const dataUrl = result;
  const [header = '', content = ''] = dataUrl.split(',');
  const mime = header.match(/data:(.*?);base64/)?.[1] || 'image/png';
  const binary = atob(content);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.codePointAt(index) || 0;
  }

  return new File([bytes], fileName, { type: mime });
}

function cropImageFile(file: File, aspectRatio?: string) {
  return new Promise<File | null>((resolve) => {
    const container = document.createElement('div');
    document.body.append(container);

    const open = ref(true);
    const cropperRef = ref<InstanceType<typeof VCropper> | null>(null);
    const objectUrl = URL.createObjectURL(file);

    function close(result: File | null) {
      open.value = false;
      setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        render(null, container);
        container.remove();
        resolve(result);
      }, 200);
    }

    const CropperWrapper = {
      setup() {
        return () =>
          h(
            Modal,
            {
              centered: true,
              destroyOnClose: true,
              maskClosable: false,
              okText: '裁剪并上传',
              open: open.value,
              title: '图片裁剪',
              width: designModalWidth('34.25rem'),
              onCancel: () => close(null),
              onOk: async () => {
                const dataUrl = await cropperRef.value?.getCropImage();
                close(dataUrl ? cropResultToFile(dataUrl, file.name) : null);
              },
            },
            () =>
              h(VCropper, {
                ref: (ref: any) => {
                  cropperRef.value = ref;
                },
                aspectRatio,
                img: objectUrl,
              }),
          );
      },
    };

    render(h(CropperWrapper), container);
  });
}

async function uploadCrudFile(field: CrudFieldConfig, options: any) {
  if (isFormFieldInteractionDisabled(field)) return;
  try {
    const rawFile = options.file as File;
    const uploadFile =
      isImageUploadField(field) && !isMultiUploadField(field)
        ? (await cropImageFile(rawFile)) || rawFile
        : rawFile;
    if (isFormFieldInteractionDisabled(field)) return;
    const url = await uploadFileByFileStorageController(
      uploadFile,
      props.config.apiModuleBase,
      field.uploadPath ||
        (isMultiUploadField(field)
          ? FILE_STORAGE_MULTI_UPLOAD_PATH
          : FILE_STORAGE_SINGLE_UPLOAD_PATH),
    );
    if (isFormFieldInteractionDisabled(field)) return;
    const normalizedUrl = url.trim();
    if (options.replaceUrl) {
      replaceUploadUrl(field, options.replaceUrl, normalizedUrl);
    } else {
      const nextUrls = isMultiUploadField(field)
        ? [...getUploadUrls(field), normalizedUrl]
        : [normalizedUrl];
      setUploadUrls(field, nextUrls);
    }
    options.onSuccess?.(normalizedUrl);
  } catch (error) {
    console.error(error);
    notifyApiErrorOnce(error);
    options.onError?.(error);
  }
}

async function uploadClipboardImage(field: CrudFieldConfig, file: File) {
  await uploadCrudFile(field, {
    file,
    onError: () => {},
    onSuccess: () => {
      message.success('截图已粘贴上传');
    },
  });
}

function getClipboardImageFile(event: ClipboardEvent) {
  const items = [...(event.clipboardData?.items || [])];
  const imageItem = items.find((item) => item.type.startsWith('image/'));
  const file = imageItem?.getAsFile();

  if (!file) {
    return null;
  }

  const suffix = file.type.split('/').pop() || 'png';
  return new File([file], `clipboard-${Date.now()}.${suffix}`, {
    type: file.type,
  });
}

function handlePasteUpload(event: ClipboardEvent) {
  const target = hoveredImageUploadTarget.value;
  const field = target?.field;

  if (
    !field ||
    !modalOpen.value ||
    !isImageUploadField(field) ||
    isFormFieldInteractionDisabled(field)
  ) {
    return;
  }

  const file = getClipboardImageFile(event);
  if (!file) {
    return;
  }

  event.preventDefault();
  if (target?.mode === 'replace' && target.url) {
    void uploadCrudFile(field, {
      file,
      replaceUrl: target.url,
      onError: () => {},
      onSuccess: () => {
        message.success('截图已粘贴并替换图片');
      },
    });
    return;
  }

  void uploadClipboardImage(field, file);
}

function handleUploadMouseEnter(
  field: CrudFieldConfig,
  event: MouseEvent,
  mode: 'append' | 'replace' = 'append',
  url?: string,
) {
  if (!isImageUploadField(field) || isFormFieldInteractionDisabled(field)) {
    return;
  }

  hoveredImageUploadTarget.value = {
    field,
    mode,
    url,
  };
  handleUploadMouseMove(event);
}

function handleUploadMouseMove(event: MouseEvent) {
  uploadPasteTipPosition.x = event.clientX / interfaceZoom() + 14;
  uploadPasteTipPosition.y = event.clientY / interfaceZoom() + 14;
}

function handleUploadMouseLeave(field: CrudFieldConfig) {
  if (hoveredImageUploadTarget.value?.field.key === field.key) {
    hoveredImageUploadTarget.value = null;
  }
}

function handleUploadAreaMouseMove(field: CrudFieldConfig, event: MouseEvent) {
  if (!isImageUploadField(field) || isFormFieldInteractionDisabled(field)) {
    return;
  }

  const target = event.target as Element | null;
  const isUploadSelectCard = !!target?.closest('.ant-upload-select');
  const isUploadListCard = !!target?.closest(
    '.ant-upload-list-item, .ant-upload-list-picture-card-container',
  );

  if (!isUploadSelectCard && !isUploadListCard) {
    handleUploadMouseLeave(field);
    return;
  }

  if (isUploadSelectCard) {
    hoveredImageUploadTarget.value = {
      field,
      mode: 'append',
    };
  }

  handleUploadMouseMove(event);
}

function removeCrudUploadFile(field: CrudFieldConfig, file: UploadFile) {
  if (isFormFieldInteractionDisabled(field)) return false;
  setUploadUrls(
    field,
    getUploadUrls(field).filter((url) => url !== file.url),
  );
  return true;
}

function handleUploadPreview(file: UploadFile) {
  if (!file.url) {
    return;
  }

  if (isImageUrl(file.url)) {
    uploadPreviewUrl.value = file.url;
    uploadPreviewOpen.value = true;
    return;
  }

  window.open(file.url, '_blank');
}

function isImageUrl(url: string) {
  return /\.(?:bmp|gif|jpe?g|png|svg|webp)(?:\?.*)?$/i.test(url);
}

function getTableImageUrl(record: GenericRecord, key: unknown) {
  return getUploadUrlsFromValue(getRecordValue(record, key))[0] || '';
}

function getTableFileUrl(record: GenericRecord, key: unknown) {
  return getUploadUrlsFromValue(getRecordValue(record, key))[0] || '';
}

function renderUploadItem(
  field: CrudFieldConfig,
  originNode: any,
  file: UploadFile,
) {
  if (!isImageUploadField(field)) {
    return originNode;
  }

  return h(
    'div',
    {
      class: 'h-full w-full',
      onMouseenter: (event: MouseEvent) =>
        handleUploadMouseEnter(field, event, 'replace', file.url),
      onMouseleave: () => handleUploadMouseLeave(field),
      onMousemove: handleUploadMouseMove,
    },
    [originNode],
  );
}

function isRemoteSearchField(field: CrudFieldConfig) {
  return (
    !!field.remoteSearch && !!(field.loadOptions || field.tenantLoadOptions)
  );
}

function handleSelectSearch(field: CrudFieldConfig, keyword: string) {
  if (isFormFieldInteractionDisabled(field)) return;
  if (field.allowInput && !field.multiple) {
    formState[field.key] = keyword;
  }

  if (!isRemoteSearchField(field)) {
    return;
  }

  void loadFieldOptions(field, keyword, true);
}

function handleSearchSelectSearch(field: CrudFieldConfig, keyword: string) {
  if (isSearchFieldInteractionDisabled(field)) return;
  if (field.allowInput && !field.multiple) {
    searchState[field.key] = keyword;
  }

  if (!isRemoteSearchField(field)) {
    return;
  }

  void loadFieldOptions(field, keyword);
}

function restoreRemoteFieldOptions(field: CrudFieldConfig, forForm = false) {
  if (
    !shouldReloadRemoteOptionsOnDropdownOpen(field) &&
    !getDefaultOptionsLoader(field) &&
    !(forForm && field.tenantLoadOptions)
  ) {
    return;
  }

  // 业务候选在当前页面和当前授权上下文内只加载一次；搜索结果由搜索事件独立处理。
  if (optionLoadedState[field.key] || optionLoadingState[field.key]) {
    return;
  }

  void loadFieldOptions(field, '', forForm);
}

function handleSelectDropdownVisibleChange(
  field: CrudFieldConfig,
  open: boolean,
  forForm = false,
) {
  if (!open) {
    return;
  }

  restoreRemoteFieldOptions(field, forForm);
}

function handleSelectChange(field: CrudFieldConfig, value: any) {
  if (isFormFieldInteractionDisabled(field)) return;
  if (!field.allowInput || field.multiple || value) {
    return;
  }

  formState[field.key] = undefined;
}

function handleSearchSelectChange(field: CrudFieldConfig, value: any) {
  if (isSearchFieldInteractionDisabled(field)) return;
  if (!field.allowInput || field.multiple || value) {
    return;
  }

  searchState[field.key] = undefined;
}

function formatCellValue(field: CrudFieldConfig, value: any) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  const booleanDisplayText = getCrudBooleanDisplayText(field, value);
  if (booleanDisplayText) {
    return booleanDisplayText;
  }

  if (field.type === 'string-array' || field.type === 'tags') {
    return Array.isArray(value) ? value.join(', ') : String(value);
  }

  if (field.type === 'datetime' || field.type === 'date') {
    return String(value).replace('T', ' ');
  }

  if (field.type === 'json') {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  if (
    field.type === 'area-cascader' ||
    field.key === 'areaCode' ||
    field.key === 'regionCode' ||
    /区域编码|行政编码|城市编码|区县编码/.test(field.label)
  ) {
    try {
      return formatAdministrativeArea(value);
    } catch {
      return String(value);
    }
  }

  if (isTableDisplayOptionLoading(field)) return '加载中…';

  const options = getTableDisplayFieldOptions(field);
  const matched = findMatchingCrudChoiceOption(field, value, options);

  if (matched) {
    return String(matched.label);
  }

  // 流程状态缺少选项标签时仍使用公共中文映射，避免列表回退为枚举常量。
  return isStatusLikeField(field)
    ? formatWorkflowStatusLabel(value)
    : String(value);
}

function getCellDisplayText(field: CrudFieldConfig | undefined, value: any) {
  if (!field) {
    return '-';
  }

  if (
    field.type === 'string-array' ||
    field.type === 'tags' ||
    field.multiple
  ) {
    return getDisplayTagValues(field, value).join(', ') || '-';
  }

  return formatCellValue(field, value);
}

function getCodeEditorLanguage(field: CrudFieldConfig) {
  if (field.type === 'css') {
    return 'css';
  }

  return 'text';
}

function isNumericField(field: CrudFieldConfig | undefined) {
  return !!field && (field.type === 'number' || field.valueType === 'number');
}

function isMoneyLikeField(field: CrudFieldConfig | undefined) {
  if (!isNumericField(field)) return false;
  return (
    /amount|balance|price|fee|rate|limit/i.test(field?.key || '') ||
    /金额|余额|价格|费率|额度|汇率/.test(field?.label || '')
  );
}

function formatNumericValue(
  field: CrudFieldConfig | undefined,
  value: any,
  display: 'export' | 'list' = 'export',
) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (field && isTableDisplayOptionLoading(field)) return '加载中…';

  if (field) {
    const matched = findMatchingCrudChoiceOption(
      field,
      value,
      getTableDisplayFieldOptions(field),
    );
    if (matched) {
      return String(matched.label);
    }
  }

  // 列表金额只处理展示文本；导出沿用现有格式与转换器。
  if (display === 'list' && isCrudMoneyField(field)) {
    return formatCrudMoneyValue(field, value);
  }

  const numberValue = Number(value);

  if (!Number.isFinite(numberValue)) {
    return String(value);
  }

  return new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: isMoneyLikeField(field) ? 4 : 8,
    useGrouping: field?.numberGrouping !== false,
  }).format(numberValue);
}

function getTableBeautifyProps(key: unknown, record: GenericRecord) {
  const field = getTableField(key);
  const header = field ? getPageDisplayHeader(field.key) : undefined;
  return {
    field,
    title: header?.title || field?.label || '',
    value: getTableCellValue(record, key),
    listDisplay: pageDisplayConfig.value.list?.taggingDisplay,
    columnDisplay: header?.taggingDisplay ?? field?.taggingDisplay,
    loading: field ? isTableDisplayOptionLoading(field) : false,
    maxLines: cellTextLines(field),
    formatValue: (value: unknown) => field
      ? isNumericField(field) ? formatNumericValue(field, value, 'list') : formatCellValue(field, value)
      : String(value ?? '-'),
    options: field ? getTableDisplayFieldOptions(field) : undefined,
  };
}

function shouldBeautifyTableCell(key: unknown, record: GenericRecord) {
  return isListBeautifyCellEligible(getTableBeautifyProps(key, record));
}

function isStatusLikeField(field: CrudFieldConfig | undefined) {
  if (!field) {
    return false;
  }

  return (
    isCrudBooleanField(field) ||
    (field.type === 'select' &&
      (/status|state/i.test(field.key) || /状态/.test(field.label)))
  );
}

function isBooleanEnableField(field: CrudFieldConfig | undefined) {
  return isCrudEnableBooleanField(field);
}

function canQuickUpdateBooleanEnableField(
  field: CrudFieldConfig | undefined,
  record: GenericRecord,
) {
  return Boolean(
    field &&
    !field.readOnly &&
    isBooleanEnableField(field) &&
    dataAttrAccess.allowed('update', 'input', field) &&
    canShowBuiltinEdit(record),
  );
}

function getStatusTagColor(field: CrudFieldConfig | undefined, value: any) {
  if (isCrudBooleanField(field) && typeof value === 'boolean') {
    return getCrudBooleanTagColor(value);
  }

  const text = String(formatCellValue(field || ({} as CrudFieldConfig), value));

  if (/成功|正常|启用|生效|已支付|完成|通过|发布|在线|可用/.test(text)) {
    return 'green';
  }

  if (/失败|禁用|停用|关闭|删除|异常|拒绝|过期|退款|错误/.test(text)) {
    return 'red';
  }

  if (/申请中|续期中|处理中|待|审核|未提交|草稿|离线|冻结/.test(text)) {
    return 'orange';
  }

  return 'blue';
}

function getStatusTagText(field: CrudFieldConfig | undefined, value: any) {
  const booleanDisplayText = getCrudBooleanDisplayText(field, value);
  if (booleanDisplayText) {
    return booleanDisplayText;
  }

  return formatCellValue(field!, value);
}

function shouldRenderStatusTag(field: CrudFieldConfig | undefined, value: any) {
  return !isListBeautifyEmptyValue(value) &&
    (!isCrudBooleanField(field) || typeof value === 'boolean');
}

function shouldShowActionLogTooltip(
  field: CrudFieldConfig | undefined,
  record: GenericRecord,
) {
  return (
    isStatusLikeField(field) &&
    shouldRenderStatusTag(field, getRecordValue(record, field?.key)) &&
    hasDisplayableActionLog(getWorkflowActionLog(record))
  );
}

function getActionLogTooltipItems(record: GenericRecord) {
  return buildActionLogTooltipItems(getWorkflowActionLog(record));
}

function getWorkflowActionLog(record: GenericRecord) {
  // 各领域的历史字段统一复用默认时间线，优先使用标准 actionLog。
  return record.actionLog ?? record.signingLog ?? record.certificationLog;
}

function getTableField(key: unknown) {
  if (typeof key !== 'string') {
    return undefined;
  }

  return tableFieldMap.value[key];
}

function getRecordValue(record: GenericRecord, key: unknown) {
  if (typeof key !== 'string') {
    return undefined;
  }

  let current: any = record;
  for (const path of key.split('.')) {
    current = current?.[path];
  }

  return current;
}

function getTableFieldValue(field: CrudFieldConfig, record: GenericRecord) {
  const kind = summaryKind(field);
  if (kind) {
    const id = getRecordValue(record, field.key);
    if (id == null || id === '') return id;
    return summaryDisplay(kind, id, summaryTenant(record));
  }
  if (typeof field.tableValue === 'function') return field.tableValue(record);
  const direct = getRecordValue(record, field.key);
  return direct === undefined
    ? getCrudComplexGroupFieldValue(
        record,
        field.key,
        field.complexGroupKey,
        props.config.complexGroups,
      )
    : direct;
}

function getTableCellValue(record: GenericRecord, key: unknown) {
  const field = getTableField(key);

  if (!field) {
    return getRecordValue(record, key);
  }

  const display = getPageDisplayHeader(field.key)?.valueDisplay;
  if (display?.mode === 'script' && display.expression) {
    try {
      return evaluateJavaScriptExpression(display.expression, {
        org: buildOrganizationScriptContext(
          userStore.userInfo as Record<string, any> | undefined,
        ),
        row: record,
        tenant: getTenantScriptContext(),
        user: userStore.userInfo || {},
      });
    } catch (error) {
      console.warn(`列表值展示脚本执行失败：${field.key}`, error);
      return '';
    }
  }

  return getTableFieldValue(field, record);
}

function hasCustomTableCellDisplay(key: unknown) {
  return getTableField(key)
    ? getPageDisplayHeader(getTableField(key)!.key)?.valueDisplay?.mode ===
        'script'
    : false;
}

function getTagValues(value: any) {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }

  return String(value || '')
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function getDisplayTagValues(field: CrudFieldConfig | undefined, value: any) {
  const values = getTagValues(value);
  if (!field || values.length === 0) {
    return values;
  }

  if (isTableDisplayOptionLoading(field)) return ['加载中…'];

  const options = getTableDisplayFieldOptions(field);
  return values.map(
    (value) =>
      findMatchingCrudChoiceOption(field, value, options)?.label || value,
  );
}

// 描述提示独立于装饰开关，使用同一份已授权选项元数据。
function getEnumCellDescription(field: CrudFieldConfig | undefined, value: unknown) {
  return getEnumValueDescription(field ? getTableDisplayFieldOptions(field) : undefined, value);
}

function getTagTooltipText(field: CrudFieldConfig | undefined, value: any) {
  return buildCrudCollectionTooltipText(getDisplayTagValues(field, value));
}

function getCellTooltipText(field: CrudFieldConfig | undefined, value: any) {
  const text = getCellDisplayText(field, value);

  if (!field || text === '-') {
    return text;
  }

  if (
    field.type === 'tags' ||
    field.type === 'string-array' ||
    field.multiple
  ) {
    return getTagTooltipText(field, value);
  }

  return buildCrudTooltipText(text);
}

// 让浏览器依据单元格实际宽度裁剪。字体、缩放和拖动列宽都不需要重算字符数。
function cellTextLines(field?: CrudFieldConfig) {
  return !field || field.cellSingleLine
    ? 1
    : resolveCellLines(pageDisplayConfig.value.list, getPageDisplayHeader(field.key));
}

function cellTextStyle(field?: CrudFieldConfig) {
  const lines = cellTextLines(field);
  return lines === 1 ? undefined : { WebkitLineClamp: lines };
}

function shouldUseCellTooltip(field: CrudFieldConfig | undefined, value: any) {
  return field?.cellTooltip !== false && getCellDisplayText(field, value) !== '-';
}

function getTenantDisplay(record: GenericRecord) {
  const tenant = record.tenant || record.ownerTenant || {};
  const name = String(record.tenantName || tenant.name || '').trim();
  const id = String(record.tenantId || tenant.id || '').trim();

  if (!name && !id) {
    return {
      id: '',
      name: '-',
    };
  }

  if (!name || name === id) {
    return {
      id: '',
      name: name || id,
    };
  }

  return {
    id,
    name,
  };
}

function getSupportEventsByCurrentStatus(record: GenericRecord) {
  const events = record.supportEventsByCurrentStatus;
  return Array.isArray(events)
    ? events.filter((event): event is string => typeof event === 'string')
    : undefined;
}

const flowEventNames = new Set([
  '下线',
  '删除',
  '发布',
  '存档',
  '审核拒绝',
  '审核通过',
  '提交审核',
  '编辑',
]);
const rejectReasonActionNames = new Set(['审核拒绝']);

function canUseCurrentStatusEvent(record: GenericRecord, eventName: string) {
  const events = getSupportEventsByCurrentStatus(record);
  return (
    events === undefined ||
    !flowEventNames.has(eventName) ||
    events.includes(eventName)
  );
}

function isPageDisplayActionVisible(key: string, record: GenericRecord) {
  const actionConfig = pageDisplayConfig.value.list?.actions?.find(
    (action) => action.key === key,
  );
  const userInfo = userStore.userInfo as Record<string, unknown> | undefined;
  if (
    !isRoleVisibilitySatisfied(
      actionConfig?.visibleRoleCodes,
      collectUserRoleIdentityValues(userInfo || {}),
    )
  )
    return false;
  const visible = actionConfig?.visible;
  if (!visible || visible.mode === 'always') return true;
  if (visible.mode === 'hidden') return false;
  try {
    return Boolean(
      evaluateJavaScriptExpression(visible.expression || 'true', {
        org: buildOrganizationScriptContext(
          userStore.userInfo as Record<string, any> | undefined,
        ),
        row: record,
        tenant: getTenantScriptContext(),
        user: userStore.userInfo || {},
      }),
    );
  } catch {
    return false;
  }
}

// 操作展示配置按稳定键读取，避免按钮名称改变后丢失配置。
function getActionDisplayConfig(key: string) {
  return pageDisplayConfig.value.list?.actions?.find(
    (action) => action.key === key,
  );
}

function getPageDisplayActionLabel(
  key: string,
  fallbackLabel: string,
  record: GenericRecord,
) {
  return resolveActionButtonLabel(
    getActionDisplayConfig(key),
    fallbackLabel,
    (expression) =>
      evaluateJavaScriptExpression(expression, {
        org: buildOrganizationScriptContext(
          userStore.userInfo as Record<string, any> | undefined,
        ),
        row: record,
        tenant: getTenantScriptContext(),
        user: userStore.userInfo || {},
      }),
  );
}

// 所有可配置按钮共用渲染入口，保留各自已有的权限、确认和点击行为。
const actionLoading = useCrudActionLoading();
function rowLoadingScope(record: GenericRecord) {
  return JSON.stringify(['row', activeListTableName.value, String(getRecordValue(record, recordKey.value) ?? '')]);
}

function invokeRowButton(action:{busy?:boolean;run:()=>unknown},footer:boolean) {
  if(action.busy || listLocked.value || !pageActive.value)return;
  if(footer){
    if(!activeDetailSource.value)return;
    actionResultOpen.value=false;
  }
  return action.run();
}
function getDisplayRowButtons(record: GenericRecord) {
  const buttons: Array<{
    badge?: number;
    badges?: Array<{
      count: number;
      label: string;
      tone: 'action' | 'danger' | 'field' | 'menu' | 'success';
    }>;
    confirm?: { enabled: boolean; text?: string; title?: string };
    danger?: boolean;
    key: string;
    label: string;
    busy?: boolean;
    active?: boolean;
    readOnly?: boolean;
    run: () => unknown;
  }> = [];
  if (canShowBuiltinDetail(record))
    buttons.push({
      key: CRUD_ROW_ACTION_DETAIL_KEY,
      readOnly: true,
      label: props.config.retrieveLabel || '详情',
      run: () => handleRetrieve(record),
    });
  if (canShowBuiltinEdit(record))
    buttons.push({
      key: CRUD_ROW_ACTION_EDIT_KEY,
      label: '编辑',
      run: () => handleEdit(record),
    });
  if (canShowBuiltinDelete(record))
    buttons.push({
      key: CRUD_ROW_ACTION_DELETE_KEY,
      label: '删除',
      danger: true,
      confirm: {
        enabled: true,
        title: '确认删除当前记录吗？',
        ...(props.config.deleteConfirmText
          ? { text: props.config.deleteConfirmText }
          : {}),
      },
      run: () => handleDelete(record),
    });
  for (const action of getRowActions(record))
    buttons.push({
      key: getCrudRowActionDisplayKey(action),
      readOnly: action.readOnly,
      label: action.rowLabel?.(record) || action.label,
      danger: action.danger,
      badge: getActionBadgeCount(action, record),
      badges: getActionBadgeItems(action, record),
      confirm: getActionConfirm(action, record),
      ...actionLoading.state(action, rowLoadingScope(record)),
      run: () => runRowAction(action, record),
    });
  const defaults = new Map(
    actionDisplayCandidates.value.map((action, index) => [action.key, index]),
  );
  return buttons.toSorted(
    (left, right) =>
      (getActionDisplayConfig(left.key)?.order ?? defaults.get(left.key) ?? 0) -
      (getActionDisplayConfig(right.key)?.order ??
        defaults.get(right.key) ??
        0),
  );
}
function displayedButtons(record: GenericRecord, footer: boolean) {
  return getDisplayRowButtons(record).filter(item=>!footer||item.key!==CRUD_ROW_ACTION_DETAIL_KEY);
}
function getRowActions(record: GenericRecord) {
  // 公共记录只允许明确声明的只读查看，仍需满足操作权限和当前记录的可见条件。
  const canOperate = canOperateTenantRecord(record);
  return actionGroups.value.row.filter(
    (action) =>
      (canOperate || action.allowTenantPublicReadonly === true) &&
      (!action.permission || hasPermission(action.permission)) &&
      canUseCurrentStatusEvent(record, action.label) &&
      evaluateCrudVisibleOn(action.visibleOn, record, userStore.userInfo) &&
      isPageDisplayActionVisible(getCrudRowActionDisplayKey(action), record) &&
      (action.visible ? action.visible(record) : true),
  );
}

function getActionBadgeCount(action: CrudRowAction, record: GenericRecord) {
  const count = action.badgeCount?.(record) || 0;
  return Number.isFinite(count) && count > 0 ? count : 0;
}

function getActionBadgeItems(action: CrudRowAction, record: GenericRecord) {
  return (action.badgeItems?.(record) || []).filter(
    (item) => Number.isFinite(item.count) && item.count >= 1,
  );
}

function getToolbarActions() {
  return actionGroups.value.toolbar.filter(
    (action) =>
      (!action.permission || hasPermission(action.permission)) &&
      evaluateCrudVisibleOn(action.visibleOn, {}, userStore.userInfo) &&
      (action.visible ? action.visible({}) : true) &&
      isCustomListOperationVisible(action, 'toolbar'),
  );
}

function getBatchActions() {
  return actionGroups.value.batch.filter(
    (action) =>
      (!action.permission || hasPermission(action.permission)) &&
      selectedRows.value.length > 0 &&
      evaluateCrudVisibleOn(
        action.visibleOn,
        selectedRows.value[0] || {},
        userStore.userInfo,
      ) &&
      (action.visible ? action.visible(selectedRows.value[0] || {}) : true) &&
      isCustomListOperationVisible(action, 'batch'),
  );
}

function getActionConfirm(
  action: CrudRowAction,
  record: GenericRecord | GenericRecord[],
) {
  return buildNoFormFlowConfirmConfig({
    confirmText: action.confirmText,
    confirmTitle: action.confirmTitle,
    eventName: action.label,
    flowFormFields: action.flowFormFields,
    recordTitle: getActionRecordTitle(record),
  });
}

function getActionRecordTitle(record: GenericRecord | GenericRecord[]) {
  if (Array.isArray(record)) {
    return `选中的 ${record.length} 条记录`;
  }

  return String(record.title || record.name || record.id || '当前记录').trim();
}

function appendOperatorAction(
  record: GenericRecord | GenericRecord[],
  operatorAction: string,
) {
  if (Array.isArray(record)) {
    return record.map((item) => ({
      ...item,
      _operatorAction: operatorAction,
    }));
  }

  return {
    ...record,
    _operatorAction: operatorAction,
  };
}

function requestRejectReason(
  action: CrudRowAction,
  record: GenericRecord | GenericRecord[],
) {
  if (!action.reasonRequired && !rejectReasonActionNames.has(action.label)) {
    return Promise.resolve<null | string>(null);
  }

  return new Promise<null | string>((resolve) => {
    let reason = '';

    Modal.confirm({
      width: '26rem',
      cancelText: '取消',
      content: h('div', { class: 'grid gap-2' }, [
        h(
          'div',
          { class: 'text-sm text-muted-foreground' },
          `请输入「${getActionRecordTitle(record)}」的拒绝原因。`,
        ),
        h(Input.TextArea, {
          autofocus: true,
          defaultValue: reason,
          maxlength: 500,
          onChange: (event: Event) => {
            reason = (event.target as HTMLTextAreaElement | null)?.value || '';
          },
          onInput: (event: Event) => {
            reason = (event.target as HTMLTextAreaElement | null)?.value || '';
          },
          placeholder: '请输入拒绝原因',
          rows: 4,
          showCount: true,
        }),
      ]),
      okText: '确认拒绝',
      title: action.confirmTitle || action.label,
      async onOk() {
        const normalizedReason = reason.trim();

        if (!normalizedReason) {
          message.warning('请输入拒绝原因');
          throw new Error('REJECT_REASON_REQUIRED');
        }

        resolve(normalizedReason);
      },
      onCancel() {
        resolve(null);
      },
    });
  });
}

function canShowBuiltinEdit(record: GenericRecord) {
  return (
    canEdit.value &&
    canMutateCrudRecord(record) &&
    canUseCurrentStatusEvent(record, '编辑') &&
    isPageDisplayActionVisible(CRUD_ROW_ACTION_EDIT_KEY, record) &&
    (!props.config.editVisibleOn ||
      evaluateCrudVisibleOn(
        props.config.editVisibleOn,
        record,
        userStore.userInfo,
      ))
  );
}

function canMutateCrudRecord(record: GenericRecord) {
  return canOperateTenantRecord(record) && canMutateEditableCrudRecord(
    effectiveFields.value,
    record,
    userStore.userInfo,
  );
}

function canOperateTenantRecord(record: GenericRecord) {
  return hasTenantRecordAccess(props.config.tenantObject === true, record, isPlatformUser.value);
}

function getQuickSwitchLoadingKey(record: GenericRecord, fieldKey: unknown) {
  return `${String(getRecordValue(record, recordKey.value) ?? '')}:${String(
    fieldKey,
  )}`;
}

async function updateBooleanEnableField(
  record: GenericRecord,
  field: CrudFieldConfig,
  checked: boolean,
) {
  // 字段及记录只读同时约束事件入口，避免旧控件事件或自定义路径继续提交。
  if (field.readOnly || !canMutateCrudRecord(record)) return;
  const fieldKey = String(field.key);
  const loadingKey = getQuickSwitchLoadingKey(record, fieldKey);
  const previousValue = Boolean(record[fieldKey]);

  quickSwitchLoadingState[loadingKey] = true;
  record[fieldKey] = checked;

  try {
    await dataAttrAccess.ensure('update');
    const payload = withCrudUpdateTenantContext(
      {
        autoForceUpdateField: false,
        [recordKey.value]: getRecordValue(record, recordKey.value),
        optimisticLock: record.optimisticLock,
        [fieldKey]: checked,
      },
      record,
    );

    if (props.config.confirmUpdate) {
      const confirmed = await props.config.confirmUpdate(payload, {
        ...record,
        [fieldKey]: previousValue,
      });
      if (!confirmed) {
        record[fieldKey] = previousValue;
        return;
      }
      await dataAttrAccess.ensure('update');
    }
    dataAttrAccess.assertInput('update', payload);
    const result = await (props.config.apiService?.update &&
    !props.config.updatePath
      ? props.config.apiService.update(payload)
      : updateCrudRecord(
          props.config.updatePath || `${props.config.apiBase}/update`,
          payload,
          props.config.apiModuleBase,
        ));
    assertCrudMutationApplied(result, '更新');
    message.success('更新成功');
    await loadList();
  } catch (error) {
    record[fieldKey] = previousValue;
    console.error(error);
    showCrudError(error, '更新失败');
  } finally {
    quickSwitchLoadingState[loadingKey] = false;
  }
}

let openingRowDetail=false;
function detailRow(record:GenericRecord){
  const enabled = () =>
    pageDisplayConfig.value.list?.clickRowDetail !== false &&
    !listLocked.value &&
    (props.rowDetail ? canOperateTenantRecord(record) : canShowBuiltinDetail(record));
  if(!enabled())return {};
  return {class:'crud-row-opens-detail',onClick:async(event:MouseEvent)=>{
    if(openingRowDetail || !enabled() || !isDetailRowClick(event))return;
    openingRowDetail=true;
    try {
      if (props.rowDetail) await props.rowDetail(record);
      else await handleRetrieve(record);
    } catch (error) {
      notifyApiErrorOnce(error);
    } finally {
      openingRowDetail = false;
    }
  }};
}
function canShowBuiltinDetail(record: GenericRecord) {
  return (
    canRetrieve.value &&
    canOperateTenantRecord(record) &&
    isPageDisplayActionVisible(CRUD_ROW_ACTION_DETAIL_KEY, record) &&
    (!props.config.detailVisibleOn ||
      evaluateCrudVisibleOn(
        props.config.detailVisibleOn,
        record,
        userStore.userInfo,
      ))
  );
}

function canShowBuiltinDelete(record: GenericRecord) {
  return (
    canDelete.value &&
    canMutateCrudRecord(record) &&
    canUseCurrentStatusEvent(record, '删除') &&
    isPageDisplayActionVisible(CRUD_ROW_ACTION_DELETE_KEY, record) &&
    (!props.config.deleteVisibleOn ||
      evaluateCrudVisibleOn(
        props.config.deleteVisibleOn,
        record,
        userStore.userInfo,
      ))
  );
}

function openActionResult(
  title: string,
  mode: NormalizedCrudAction,
  data: any,
  usesRetrievePolicy = false,
) {
  actionResultUsesRetrievePolicy.value = usesRetrievePolicy;
  actionResultMode.value = mode;
  actionResultTitle.value = title;
  actionResultData.value = data;
  actionResultOpen.value = true;
}

const detailSettingsFields = computed(() => {
  const record =
    latestDetailRecord.value?.source === pageDisplaySettingCode.value
      ? latestDetailRecord.value.record
      : undefined;
  const fields = resolveDetailFields(
    flattenCrudComplexDetailRecord(record, props.config.complexGroups),
    effectiveFields.value,
    effectiveDetailFields.value,
    false,
  );
  const known = new Set(fields.map((field) => field.key));
  for (const field of effectiveDetailFields.value) {
    if (
      field.complexGroupKey &&
      field.detail !== false &&
      !known.has(field.key)
    ) {
      fields.push(field);
      known.add(field.key);
    }
  }
  return fields.filter((field) =>
    dataAttrAccess.allowed('retrieve', 'output', field),
  );
});

const flattenedDetailData = computed(() =>
  flattenCrudComplexDetailRecord(
    visibleActionResultData.value,
    props.config.complexGroups,
  ),
);

function getDetailDisplayFields() {
  return (
    applyPageDisplayFields(
      resolveDetailFields(
        flattenedDetailData.value,
        effectiveFields.value,
        effectiveDetailFields.value,
        !actionResultUsesRetrievePolicy.value,
      ),
      'detail',
    )
      // 详情与表单、列表共用身份可见性，隐藏租户字段不得触发全局租户选项请求。
      .filter((field) => isFieldVisible(field))
      .filter(
        (field) =>
          !actionResultUsesRetrievePolicy.value ||
          dataAttrAccess.allowed('retrieve', 'output', field),
      )
      .map((field) => ({
        ...field,
        options: getTableDisplayFieldOptions(field),
      }))
  );
}

// 详情只继承列表视觉设置，仍使用已授权详情响应及其文案。
function getDetailBeautifyConfig(entry: DetailDisplayEntry) {
  const field = getTableField(entry.key);
  if (!field) return;
  return resolveDetailListBeautifyConfig(
    entry,
    field,
    getPageDisplayHeader(entry.key),
    pageDisplayConfig.value.list?.taggingDisplay,
    isTableDisplayOptionLoading(field),
    getTableDisplayFieldOptions(field),
  );
}

const actionResultEntries = computed((): DetailDisplayEntry[] => {
  const data = flattenedDetailData.value;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return [];
  }

  const entries = buildDetailDisplayEntries(
    data,
    getDetailDisplayFields(),
    [
      ...effectiveFields.value,
      ...resolveDetailFields(
        flattenedDetailData.value,
        effectiveFields.value,
        effectiveDetailFields.value,
        !actionResultUsesRetrievePolicy.value,
      ),
    ],
    pageDisplayConfig.value.detail?.showEmptyValues !== false,
    !actionResultUsesRetrievePolicy.value,
    actionResultUsesRetrievePolicy.value,
  ) as DetailDisplayEntry[];
  return entries.map((entry) => {
    const kind = entry.field && summaryKind(entry.field);
    const id = getRecordValue(data, entry.key);
    if (!kind || id == null || id === '') return entry;
    return { ...entry, kind: 'scalar' as const, summaryId: (Array.isArray(id) ? id.join(', ') : String(id)), summaryParts: summaryParts(kind, id, summaryTenant(data)), value: summaryDisplay(kind, id, summaryTenant(data)) };
  });
});

const actionResultQrValue = computed(() => {
  const data = visibleActionResultData.value;
  if (typeof data === 'string') {
    return data;
  }

  if (data && typeof data === 'object') {
    return data.qrCode || data.mfaQrCode || data.url || data.value || '';
  }

  return '';
});

const actionResultMediaUrl = computed(() => {
  const data = visibleActionResultData.value;

  if (typeof data === 'string') {
    return data;
  }

  if (data && typeof data === 'object') {
    return (
      data.image ||
      data.imageUrl ||
      data.video ||
      data.videoUrl ||
      data.iframeUrl ||
      data.link ||
      data.src ||
      data.url ||
      ''
    );
  }

  return '';
});

const detailModalConfig = computed(() => pageDisplayConfig.value.detail);
const detailHeightLimit = computed(() => modalHeightLimit(detailModalConfig.value?.modalMaxHeight));
const detailMaxWidth = computed(() =>
  getConfiguredModalMaxWidthPx(detailModalConfig.value?.modalMaxWidth,
    effectiveFontSize.value, logicalViewport.value),
);
const drawerPanel = ref<InstanceType<typeof DetailDisplayPanel>>();
const drawerButtons = computed(() => activeDetailSource.value
  ? displayedButtons(activeDetailSource.value, true)
  : []);
function hasRenderableActionNodes(nodes: VNode[]): boolean {
  return nodes.some((node) => {
    if (node.type === VueCommentNode) return false;
    if (node.type === VueTextNode) return Boolean(String(node.children ?? '').trim());
    if (node.type === VueFragmentNode)
      return hasRenderableActionNodes(node.children as VNode[]);
    return true;
  });
}
const drawerSlotHasActions = computed(() => {
  const record = activeDetailSource.value;
  const slot = slots['row-actions'];
  if (!record || !slot || !canOperateTenantRecord(record)) return false;
  return hasRenderableActionNodes(
    slot({
      canCreate: showCreateButton.value,
      openCreate: handleCreate,
      record,
      reload: loadList,
    }),
  );
});
const drawerHasActions = computed(() =>
  Boolean(drawerButtons.value.length ||
    (activeDetailSource.value && getRowJsonSchemaFields(activeDetailSource.value).length) ||
    drawerSlotHasActions.value),
);
let detailTextContext:CanvasRenderingContext2D|null|undefined;
function measureDetailText(text:string){
  if(detailTextContext===undefined){
    try { detailTextContext=document.createElement('canvas').getContext('2d'); } catch { detailTextContext=null; }

  }
  // Canvas 采用当前 REM 字号测量，再还原设计像素供布局计算。
  if(detailTextContext)detailTextContext.font=`0.875rem ${getComputedStyle(document.body).fontFamily}`;
  return detailTextContext ? detailTextContext.measureText(text).width/designScale.value :
    Array.from(text).reduce((n,ch)=>n+(ch.charCodeAt(0)>255?14:7),0);
}
const drawerLayout = computed(() => {
  const same=drawerPanel.value?.sourceEntries===actionResultEntries.value;
  const layout=detailDrawerData(actionResultEntries.value,actionResultHideEmptyValues.value,
    same?drawerPanel.value?.collapsedGroups:{},same?drawerPanel.value?.expandedEntries:{});
  return resolveDetailDrawerLayout({
    ...layout,
    actionCount:drawerButtons.value.length,
    actionWidths:drawerButtons.value.map(button=>measureDetailText(String(button.label||''))+24),
    configuredMaxColumns:props.config.formMaxColumns,
    configuredMaxWidth:detailMaxWidth.value,
    rootSize:effectiveFontSize.value,
    viewportWidth:viewportWidth.value,
    viewportHeight:viewportHeight.value,
    measureText:measureDetailText,
  });
});
const detailWidth = computed(() => {
  const configured = detailMaxWidth.value;
  return configured ? modalLength(`min(calc(100vw - 2rem), ${configured}px)`) : modalLength(DEFAULT_DETAIL_MODAL_WIDTH);
});

function actionLoadingAttrs(action: CrudRowAction, scope: string) {
  const { busy, active } = actionLoading.state(action, scope);
  return {
    disabled: busy || (scope === 'batch' && listLocked.value),
    'aria-busy': active,
    class: { 'crud-action-progress': active },
  };
}

async function runRowAction(
  action: CrudRowAction,
  record: GenericRecord | GenericRecord[],
  scope?: string,
) {
  if (!action || (scope !== 'toolbar' && listLocked.value)) {
    return;
  }

  if (Array.isArray(record) ? record.some((item) => !canOperateTenantRecord(item))
    : Object.keys(record).length > 0 && !canOperateTenantRecord(record) && action.allowTenantPublicReadonly !== true) return;

  if (action.permission && !hasPermission(action.permission)) {
    message.warning('没有权限执行该操作');
    return;
  }

  try {
    let actionPayload = record;
    let response: any;
    let completed = false;
    await actionLoading.run(
      action,
      scope ?? (Array.isArray(record) ? 'batch' : rowLoadingScope(record)),
      async () => {
        response = await action.handler(actionPayload);
        completed = true;
      },
      async () => {
        const reason = await requestRejectReason(action, record);
        if ((action.reasonRequired || rejectReasonActionNames.has(action.label)) && !reason) return false;
        if (reason) actionPayload = appendOperatorAction(record, reason);
        return action.beforeRequest ? action.beforeRequest(actionPayload) : true;
      },
    );
    if (!completed) return false;
    const operationLabel = Array.isArray(record)
      ? action.label
      : action.rowLabel?.(record) || action.label;
    const resultAction = resolveCrudActionAfterSuccess(
      action.action,
      action.successAction,
    );
    const resultData = pickCrudActionResultData(
      response,
      action.resultActionData,
    );

    if (action.successMessage !== false) {
      message.success(action.successMessage || `${operationLabel}成功`);
    }

    switch (resultAction) {
      case 'copy': {
        await navigator.clipboard?.writeText(
          typeof resultData === 'string'
            ? resultData
            : JSON.stringify(resultData),
        );
        message.success('已复制到剪贴板');

        break;
      }
      case 'link': {
        window.open(String(resultData || ''), '_blank');

        break;
      }
      case 'url': {
        window.location.href = String(resultData || '');

        break;
      }
      default: {
        if (
          [
            'showForm',
            'showIFrame',
            'showImage',
            'showQrCode',
            'showSchema',
            'showVideo',
          ].includes(resultAction)
        ) {
          openActionResult(action.label, resultAction, resultData);
        }
      }
    }

    if (
      action.reloadAfterAction !== false &&
      shouldReloadDataListAfterAction(action.action, action.successAction)
    ) {
      await loadList();
    }
    return response;
  } catch (error) {
    console.error(error);
    showCrudError(error, `${action.label}失败`);
    return false;
  }
}

// 缓存页仅在前台订阅窗口事件；首次挂载与 KeepAlive 激活共用去重入口。
let pageWindowListenersAttached = false;
function attachPageWindowListeners() {
  if (pageWindowListenersAttached) return;
  pageWindowListenersAttached = true;
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('admin-interface-scale-change', handleInterfaceScaleChange);
  window.addEventListener('paste', handlePasteUpload);
}

function detachPageWindowListeners() {
  if (!pageWindowListenersAttached) return;
  pageWindowListenersAttached = false;
  window.removeEventListener('resize', handleViewportResize);
  window.removeEventListener('admin-interface-scale-change', handleInterfaceScaleChange);
  window.removeEventListener('paste', handlePasteUpload);
}

onMounted(async () => {
  if(!props.embedded)tabbarStore.setPageKeepAlive(tabKey,displayEditorConfig.value.keepAlive,routeDefaultKeepAlive);
  attachPageWindowListeners();
  // 慢请求返回前就需要可用表体高度，不能等数据到达后才监听布局。
  if (typeof ResizeObserver !== 'undefined' && listSectionRef.value) {
    listSectionResizeObserver = new ResizeObserver(updateTableScrollY);
    listSectionResizeObserver.observe(listSectionRef.value);
    if (crudPageRef.value) listSectionResizeObserver.observe(crudPageRef.value);
    for (const element of listSectionRef.value.querySelectorAll(
      '.vben-crud-table, .ant-table-header, .crud-cursor-footer, .vben-crud-list-toolbar',
    )) listSectionResizeObserver.observe(element);
  }

  Object.assign(searchState, props.config.initialQuery || {});
  applyEditableSearchDefault();
  await loadPageDisplaySettings();
  loadTableColumnPreference();
  applyPageDisplayQueryDefaults();
  for (const field of searchFields.value)
    void hydrateInitialChoiceValue(field, searchState);
  tableDisplayOptionsReady.value = true;
  await loadList();
  autoSearchReady.value = true;
  await nextTick();
  restoreListTableTabsPosition();

  // 分页控件在首次请求返回后才挂载。
  const pager = listSectionRef.value?.querySelector('.ant-pagination');
  if (pager) listSectionResizeObserver?.observe(pager);

  if (typeof ResizeObserver !== 'undefined' && searchPanelRef.value) {
    searchPanelResizeObserver = new ResizeObserver(updateSearchPanelWidth);
    searchPanelResizeObserver.observe(searchPanelRef.value);
    if(listSectionRef.value)searchPanelResizeObserver.observe(listSectionRef.value);
    if(searchActionsRef.value)searchPanelResizeObserver.observe(searchActionsRef.value);
    const dock=queryDock.value;
    if(dock)searchPanelResizeObserver.observe(dock);
  }

  updateSearchPanelWidth();
  updateTableScrollY();
});

// 摘要只存在于当前页面实例，切换身份、权限或顶部范围后不可复用。
const userOrgSummaries = usePageUserOrgSummaryCache();
function summaryKind(field: CrudFieldConfig): 'org' | 'user' | undefined {
  const base = effectiveFields.value.find((item) => item.key === field.key);
  const type = field.type || base?.type;
  return field.userOrgSummary || base?.userOrgSummary || (type === 'org-tree-select' ? 'org' : type === 'user-tree-select' ? 'user' : undefined);
}
function summaryParts(kind: 'org' | 'user', value: unknown, tenantId?: string) {
  const ids = Array.isArray(value) ? value : [value];
  return ids.map((id) => {
    const item = userOrgSummaries.get(kind, id, tenantId);
    return { id: String(id), label: item ? formatUserOrgSummary(item) : String(id), disabled: item?.enable === false };
  });
}
function summaryDisplay(kind: 'org' | 'user', value: unknown, tenantId?: string): string {
  return summaryParts(kind, value, tenantId).map((item) => item.label).join(', ');
}
function hasSummary(record: GenericRecord, field: CrudFieldConfig): boolean {
  const kind = summaryKind(field);
  if (!kind) return false;
  const value = getRecordValue(record, field.key);
  return (Array.isArray(value) ? value : [value]).some((id) => Boolean(userOrgSummaries.get(kind, id, summaryTenant(record))));
}
function summaryTenant(record: any): string | undefined {
  // 租户用户由服务端注入范围，不提交仅平台可写的 tenantId。
  if (!isPlatformUser.value) return undefined;
  return typeof record?.tenantId === 'string' && record.tenantId ? record.tenantId : undefined;
}
watch(() => [visibleDataSource.value, visibleTableFields.value, flattenedDetailData.value,
  actionResultOpen.value, userOrgSummaries.contextRevision.value] as const,
  ([rows, fields, detail, open]) => {
    const groups = new Map<string, { tenantId?: string; orgIds: string[]; userIds: string[] }>();
    function collect(record: any, candidates: CrudFieldConfig[]) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) return;
      const tenantId = summaryTenant(record);
      const k = tenantId || '';
      let group = groups.get(k);
      for (const field of candidates) {
        const kind = summaryKind(field), id = getRecordValue(record, field.key);
        const ids = (Array.isArray(id) ? id : [id]).filter((value): value is string => typeof value === 'string' && Boolean(value.trim()));
        if (!kind || ids.length === 0) continue;
        if (!group) { group = { tenantId, orgIds: [], userIds: [] }; groups.set(k, group); }
        (kind === 'org' ? group.orgIds : group.userIds).push(...ids);
      }
    }
    for (const row of rows) collect(row, fields);
    if (open && actionResultMode.value === 'showForm') collect(detail, getDetailDisplayFields());
    for (const group of groups.values()) void userOrgSummaries.load(group).catch(() => {});
  }, { immediate: true });

// 仅将当前页面已授权、实际展示的少量字段交给助手，行号不暴露内部 ID。
const agentRowKey = ref<number | string>();
const agentMarked = ref<Array<number | string>>([]);
watch([dataSource, pageActive, activeListTableStateKey], () => {
  agentRowKey.value = undefined;
  agentMarked.value = [];
});
function agentRowClass(record: GenericRecord) {
  return agentMarked.value.includes(record[recordKey.value]) ||
    (agentRowKey.value !== undefined &&
      record[recordKey.value] === agentRowKey.value)
    ? 'agent-selected-row'
    : '';
}
// 只登记顶层页面。内嵌表格没有独立菜单，不得替父页接管用户指令。
type NameSelector = {
  resolveVisibleNames: (names: string[], check: () => void) => Promise<unknown>;
};
const agentSelectors = new Map<string, NameSelector>();
function bindAgentSelector(key: string, instance: unknown) {
  if (instance) agentSelectors.set(key, instance as NameSelector);
  else agentSelectors.delete(key);
}
const agentHighlight = ref('');
const agentChanges = new Map<string, { before: unknown; after: unknown }>();
watch([modalOpen, jsonEditSession], () => agentChanges.clear(), {
  flush: 'sync',
});
const agentRows = () => visibleDataSource.value.slice(0, 20) as GenericRecord[];
const agentSelected = (row: GenericRecord) =>
  !!agentRowClass(row) || selectedRowKeys.value.includes(row[recordKey.value]);
const agentRevision = () =>
  JSON.stringify([
    listRequestGeneration,
    activeListTableStateKey.value,
    jsonEditSession.value,
    modalOpen.value,
    modalOpen.value ? currentFormSnapshot() : undefined,
    exportModalOpen.value ? [exportSelectedFieldKeys.value, buildListQueryParams(1, EXPORT_PAGE_SIZE)] : null,
    actionResultOpen.value,
    getDataAttrPolicyEpoch(),
    agentRows().map((row) => [
      row[recordKey.value],
      row.optimisticLock,
      agentSelected(row),
    ]),
  ]);
function agentSchema(field: CrudFieldConfig) {
  if (
    field.type !== 'json' ||
    !shouldUseJsonSchemaEditor(field, formState[field.key])
  )
    return;
  const source = resolveJsonSchemaSource(
    getFormJsonSchemaSource(field, formState[field.key]),
  );
  return source?.kind === 'inline' ? source.schema : undefined;
}
const userProfile = computed(() =>
  props.config.agentProfile === 'user' && props.config.apiBase === '/User' &&
  props.config.apiModuleBase === '/com.levin.oak.base/V1/api',
);
function userProfileKey(key: string, create: boolean) {
  return key === 'name' || key === 'nickname' || (create && key === 'loginName');
}
function agentWritable(field: CrudFieldConfig) {
  return (
    (!userProfile.value || userProfileKey(field.key, !editingRecord.value)) &&
    canInput(field) &&
    !hasFormFieldSlot(field) &&
    !isFormFieldInteractionDisabled(field) &&
    isComplexGroupEnabled(field) &&
    !unsubmittedGroupKeys.value.has(field.key) &&
    submittableFormFields.value.some((f) => f.key === field.key) &&
    (field.type !== 'json' || schemaFields(agentSchema(field)).length > 0)
  );
}
function agentSearchable(item: SearchFieldItem) {
  return item.kind === 'range'
    ? !getSearchRangeDisabled(item).some(Boolean)
    : canInput(item.field, true) &&
        item.field.type !== 'json' &&
        !hasSearchFieldSlot(item.field) &&
        !isSearchFieldInteractionDisabled(item.field);
}
function agentDescribe(field: CrudFieldConfig, form = false) {
  const options =
    field.type === 'select'
      ? form
        ? getFormFieldOptions(field)
        : getFieldOptions(field, searchState)
      : [];
  return {
    key: field.key,
    label: (form ? getFormFieldLabel(field) : field.label).slice(0, 60),
    type: field.type || 'text',
    required: field.required || undefined,
    multiple: isMultiUploadField(field) || undefined,
    maxLength: field.maxLength,
    options: options.length
      ? options
          .filter((o) => !o.disabled && typeof o.label === 'string')
          .slice(0, 12)
          .map((o) => o.label.slice(0, 40))
      : undefined,
  };
}
function agentSummary(fields: CrudFieldConfig[], record: GenericRecord) {
  return Object.fromEntries(
    fields.flatMap((f) => {
      const value = summary(f, record[f.key]);
      return value === undefined ? [] : [[f.key, value]];
    }),
  );
}
// Keep observation aligned with the Form.Item rendering conditions below.
function agentFormFieldRendered(field: CrudFieldConfig) {
  if (!displayedFormFields.value.some((item) => item.key === field.key))
    return false;
  if (compactFormActive.value) {
    return briefActive.value
      ? briefPlan.value.selectedKeys.has(field.key)
      : quickFillPlan.value.requiredKeys.has(field.key);
  }
  const groups = new Map(
    (props.config.complexGroups || []).map((group) => [group.key, group]),
  );
  const visited = new Set<string>();
  let key = field.complexGroupKey;
  while (key) {
    if (visited.has(key) || complexGroupCollapsed[key]) return false;
    visited.add(key);
    key = groups.get(key)?.parentKey;
  }
  return wizardActive.value || isPageDisplayGroupFieldVisible(field);
}
function agentFormMode() {
  return briefActive.value ? 'brief' : quickFillActive.value ? 'quick' : wizardActive.value ? 'wizard' : 'normal';
}

// 统一通道和传统页面操作共用实际字段来源。知识与可执行控件分离，不把隐藏值投影给模型。
function agentMetadata(root: HTMLElement, offset: number) {
  if (listLocked.value || !autoSearchReady.value || exportModalOpen.value) return;
  if (modalOpen.value) {
    const container = formFieldsContainer.value;
    const owners = container && formElements(container, root);
    if (!owners) return;
    const fields: ObservedField[] = [];
    for (const field of visibleFormFields.value) {
      const label = getFormFieldLabel(field);
      if (!publicField(field) || isSensitiveField(label) || !safeControlText(label)) continue;
      const box = owners.get(field.key);
      const rendered = !!box && agentFormFieldRendered(field);
      const required = !!(field.required || (briefActive.value && field.briefRequired)) && isComplexGroupEnabled(field);
      const item: ObservedField = { key: field.key, label, type: field.type || 'text', rendered, required };
      fields.push(item);
      if (!rendered || hasFormFieldSlot(field)) continue;
      const value = formState[field.key];
      const options = field.type === 'select' ? getFormFieldOptions(field) : [];
      item.writable = agentWritable(field);
      item.missing = required && isEmptyChoiceValue(value) || undefined;
      item.maxLength = field.maxLength;
      item.guidance = safeControlText(getFormFieldHelp(field)) || undefined;
      item.display = fieldDisplay(field, value, options);
      if (editingRecord.value && item.display !== undefined) {
        const before = fieldDisplay(field, editingRecord.value[field.key], options);
        if (before !== item.display) item.previous = before;
      }
      if (options.length) {
        const labels = options.flatMap(o => !o.disabled && safeControlText(o.label) ? [o.label as string] : []);
        item.options = labels.slice(0, 12);
        item.moreOptions = labels.length > 12 || undefined;
      }
    }
    return { ...pageWindow(editingRecord.value ? 'edit' : 'create', fields, offset),
      mode: agentFormMode(), step: wizardActive.value ? wizardStep.value + 1 : undefined,
      steps: wizardActive.value ? wizardSteps.value.length : undefined };
  }
  const detail = actionResultOpen.value;
  if (detail) {
    const panel = drawerPanel.value?.element;
    if (!actionResultUsesRetrievePolicy.value || !(panel instanceof HTMLElement) || !root.contains(panel)) return;
  } else if (root.matches('[role=dialog],dialog,.ant-modal,.ant-drawer-content') || !root.matches('main,#__vben_main_content')) return;
  const fields = detail ? getDetailDisplayFields() : orderedVisibleTableFields.value;
  return pageWindow(detail ? 'detail' : 'list', fields.flatMap(f => {
    if (!publicField(f) || !safeControlText(f.label) || hasTableCellSlot(f.key)) return [];
    return [{key:f.key,label:f.label,type:f.type || 'text',
      sortable: !detail && isTableFieldSortable(f) || undefined,
      display: detail ? fieldDisplay(f, (flattenedDetailData.value as GenericRecord | undefined)?.[f.key], f.type === 'select' ? getTableDisplayFieldOptions(f) : []) : undefined}];
  }), offset);
}

function agentContext(offset = 0) {
  const title = props.config.title;
  if (listLocked.value || !autoSearchReady.value) return { title, loading: true };
  const windowFields = <T,>(all: T[]) => all.slice(offset, offset + 16);
  if (exportModalOpen.value) return { title, view:'export' };
  if (actionResultOpen.value) {
    if (!actionResultUsesRetrievePolicy.value) return { title, busy: true };
    const fields = windowFields(getDetailDisplayFields().filter(publicField));
    return {
      title,
      view: 'detail',
      actions: activeDetailSource.value ? sharedButtons(activeDetailSource.value,-1,true).map(item=>item.label) : [],
      fields: fields.map((f) => agentDescribe(f)),
      values: agentSummary(fields, flattenedDetailData.value || {}),
    };
  }
  if (modalOpen.value) {
    const fields = visibleFormFields.value.filter(publicField);
    return {
      title,
      view: editingRecord.value ? 'edit' : 'create',
      fieldCount: fields.length,
      formMode: agentFormMode(),
      observedRenderedFieldCount: fields.filter(agentFormFieldRendered).length,
      values: agentSummary(windowFields(fields), formState),
      observationGuide: 'fields lists authorized available fields; rendered means displayed in the current mode and step. values may include fields currently hidden by the mode. Counts cover only these safe authorized fields and exclude protected controls such as passwords; never describe them as the total form count. Do not claim rendered visibility from availability or values.',
      actions: ['fill', 'validate', 'diff', 'cancel'],
      fields: windowFields(fields).map((f) => ({
        ...agentDescribe(f, true),
        rendered: agentFormFieldRendered(f),
        writable: agentWritable(f),
        missing:
          (f.required && isEmptyChoiceValue(formState[f.key])) || undefined,
        properties:
          f.type === 'json' && agentWritable(f)
            ? schemaFields(agentSchema(f))
                .slice(0, 16)
                .map((k) => agentDescribe(k))
            : undefined,
      })),
      changes: fields
        .filter((f) => agentChanges.has(f.key))
        .map((f) => {
          const diff = agentChanges.get(f.key)!;
          return {
            field: f.label,
            before: summary(f, diff.before),
            after: summary(f, formState[f.key]),
          };
        }),
    };
  }
  const fields = orderedVisibleTableFields.value.filter(
    (f) => publicField(f) && !hasTableCellSlot(f.key),
  );
  const queries = searchFieldItems.value.filter(
    (i) => i.kind === 'range' || publicField(i.field),
  );
  const rows = agentRows();
  return {
    title,
    view: 'list',
    list: activeListTableName.value || undefined,
    page: pagination.current,
    total: cursorMode.value ? undefined : pagination.total,
    count: visibleDataSource.value.length,
    fieldCount: fields.length,
    queryCount: queries.length,
    actions: [
      'read',
      'refresh',
      'query',
      'reset',
      'select',
      'clearSelection',
      'previousPage',
      'nextPage',
      'selectMultiple',
      ...(canExportPage.value && exportableFields.value.length ? ['export'] : []),
      ...(showCreateButton.value || props.config.prepareAgentCreate
        ? ['create']
        : []),
    ],
    query: windowFields(queries).map((i) => ({
      ...(i.kind === 'range'
        ? { key: i.key, label: i.label, type: i.format + '-range' }
        : agentDescribe(i.field)),
      writable: agentSearchable(i),
      hasValue: !isEmptyChoiceValue(searchState[i.key]) || undefined,
    })),
    fields: windowFields(fields).map((f) => ({
      key: f.key,
      label: f.label,
      sortable: isTableFieldSortable(f) || undefined,
    })),
    rows: rows.map((r, i) => ({
      ...agentSummary(windowFields(fields), r),
      row: i + 1,
      selected: agentSelected(r),
      actions: displayedButtons(r,false).filter(button=>!button.busy).map(button=>
        button.key===CRUD_ROW_ACTION_DETAIL_KEY?'detail':button.key===CRUD_ROW_ACTION_EDIT_KEY?'edit':
          button.key===CRUD_ROW_ACTION_DELETE_KEY?'locateDelete':getPageDisplayActionLabel(button.key,button.label,r)),
    })),
  };
}

async function agentInput(
  field: CrudFieldConfig,
  value: unknown,
  form: boolean,
  check: () => void,
) {
  const state = form ? formState : searchState;
  if (field.type === 'json')
    return mergeSchema(agentSchema(field), state[field.key], value);
  if (field.type === 'org-tree-select' || field.type === 'user-tree-select') {
    const selector = agentSelectors.get(
      (form ? 'form:' : 'query:') + field.key,
    );
    const names = Array.isArray(value) ? value : [value];
    if (
      !selector ||
      !names.length ||
      names.length > 10 ||
      names.some((v) => typeof v !== 'string' || !v.trim() || v.length > 80)
    )
      throw new Error('请展开选择器并指定完整名称');
    return selector.resolveVisibleNames(names, check);
  }
  if (field.type === 'area-cascader')
    await handleAreaCascaderDropdownVisibleChange(field, true, state);
  else if (
    field.loadOptions ||
    field.tenantLoadOptions ||
    getDefaultOptionsLoader(field)
  ) {
    const options = await loadFieldOptions(
      field,
      field.remoteSearch && typeof value === 'string' ? value : '',
      form,
    );
    if (!options) throw new Error('候选加载失败，请手动选择');
  }
  check();
  const options = form
    ? getFormFieldOptions(field)
    : getFieldOptions(field, state);
  const converted = convert(
    field,
    value,
    options,
    isMultiUploadField(field),
    !form,
  );
  if (form) {
    const allowed = getFormValueScope(field);
    if (allowed && [converted].flat().some((v) => !allowed.has(String(v))))
      throw new Error('字段超出允许值范围');
  }
  return field.type === 'string-array' && Array.isArray(converted)
    ? converted.join('\n')
    : converted;
}
async function agentQuery(args: GenericRecord, check: () => void) {
  await dataAttrAccess.ensure('list');
  await nextTick();
  check();
  const values = parseValues(args);
  const revision = agentRevision();
  const changes: Array<() => void> = [];
  if (values.size) {
    searchExpanded.value = true;
    await nextTick();
    check();
  }
  for (const [key, raw] of values) {
    const exact = searchFieldItems.value.filter((i) => i.key === key);
    const items = exact.length
      ? exact
      : searchFieldItems.value.filter(
          (i) =>
            searchFieldName(i) === key ||
            ((key === 'name' || key === 'containsName') &&
              (i.key === 'containsName' || i.key === nameIdKey)),
        );
    const item = items[0];
    if (items.length !== 1 || !item || !agentSearchable(item))
      throw new Error('查询条件不可用或重名，请核对字段键');
    if (item.key === nameIdKey && nameIdValues(raw).length > 20)
      throw new Error('请限制在20个查询词以内');
    const previous = JSON.stringify(searchState[item.key]);
    const value =
      item.kind === 'range'
        ? rangeValue(item.format, raw)
        : item.key === nameIdKey
          ? nameIdValues(raw)
          : await agentInput(item.field, raw, false, check);
    check();
    changes.push(() => {
      if (
        !agentSearchable(item) ||
        previous !== JSON.stringify(searchState[item.key])
      )
        throw new Error('查询条件已变化');
      if (item.kind === 'range') updateSearchRangeInput(item, value);
      else updateSearchFieldInput(item.field, value);
      agentHighlight.value = 'query:' + item.key;
    });
  }
  check();
  if (revision !== agentRevision())
    throw new Error('页面数据已更新，请重新查询');
  suppressAutoSearch = true;
  try {
    clearSingleTextQueryAutoSearchTimer();
    for (const apply of changes) apply();
    await nextTick();
  } finally {
    suppressAutoSearch = false;
  }
  check();
}
async function agentFill(args: GenericRecord, check: () => void) {
  const changes = parseValues(args);
  const session = jsonEditSession.value;
  for (const [key, raw] of changes) {
    const find = () =>
      visibleFormFields.value.filter(
        (f) => f.key === key || getFormFieldLabel(f) === key,
      );
    const fields = find();
    const field = fields[0];
    const guard = () => {
      check();
      const live = find();
      if (
        !modalOpen.value ||
        session !== jsonEditSession.value ||
        submitting.value ||
        !field ||
        live.length !== 1 ||
        live[0]?.key !== field.key ||
        !agentWritable(live[0])
      )
        throw new Error('表单或字段不可用，请核对已填内容');
    };
    guard();
    if (!field) throw new Error('请指定可填写字段');
    const before = formState[field.key];
    const snapshot = currentFormSnapshot();
    if (
      args.action === 'fill' &&
      !isEmptyChoiceValue(before) &&
      (!agentChanges.has(field.key) ||
        agentChanges.get(field.key)?.after !== before)
    )
      throw new Error('字段已有内容，请在原表单核对后手动覆盖');
    await revealInvalidFormField(field);
    guard();
    const value = await agentInput(field, raw, true, guard);
    guard();
    if (snapshot !== currentFormSnapshot())
      throw new Error('表单内容已变化，停止填写');
    const prior = agentChanges.get(field.key);
    agentChanges.set(field.key, { before: prior ? prior.before : before, after: value });
    updateFormFieldInput(field, value);
    if (field.type === 'select') handleSelectChange(field, value);
    agentHighlight.value = 'form:' + field.key;
    await nextTick();
    check();
  }
  return '表单已准备，未保存。请核对变更并手动保存';
}
async function agentAct(args: GenericRecord, check: () => void) {
  check();
  const action = args.action;
  if (
    agentTaskBusy ||
    !autoSearchReady.value ||
    listLocked.value ||
    submitting.value ||
    closeConfirmationOpen ||
    actionResultOpen.value
  )
    throw new Error('请等待加载完成或先关闭当前窗口');
  if (modalOpen.value) {
    if (action === 'cancel') {
      requestFormClose();
      return modalOpen.value ? '请在页面上确认是否放弃修改' : '表单已关闭';
    }
    if (action === 'validate')
      return validateFormFields()
        ? '通过当前页面校验，尚未保存'
        : '校验未通过，请核对页面提示';
    if (action === 'diff') return '请核对本次辅助填写的变更，尚未保存';
    if (action === 'fill') return agentFill(args, check);
    throw new Error('请先处理已打开的表单');
  }
  if (exportModalOpen.value) throw new Error('请先处理导出窗口');
  if (action === 'export') {
    requireExportPage();
    if (!exportableFields.value.length || exportLimitChecking.value) throw new Error('当前不可导出');
    await openExportModal();
    await nextTick();
    check();
    requireExportPage();
    if (!exportModalOpen.value) throw new Error('未打开导出设置');
    return '已打开导出设置，尚未下载，请核对字段和范围并确认导出';
  }
  if (action === 'reset') {
    resetSearch();
    await nextTick();
    check();
    return '已重置查询条件';
  }
  if (
    ['query', 'set', 'refresh', 'nextPage', 'previousPage', 'sort'].includes(
      action,
    )
  ) {
    let requestedSort: TableSorterState | undefined;
    if (action === 'sort') {
      const field = orderedVisibleTableFields.value.find(
        (f) =>
          f.key === args.field && publicField(f) && isTableFieldSortable(f),
      );
      if (!field || !args.order) throw new Error('请指定可排序的列和方向');
      requestedSort = {
        columnKey: field.key,
        field: getTableSortField(field),
        order: args.order === 'asc' ? 'ascend' : 'descend',
      };
    } else if (action === 'nextPage' || action === 'previousPage') {
      const forward = action === 'nextPage';
      if (cursorMode.value) {
        if (
          !moveCrudCursor(
            activeCursorState.value,
            forward ? 'next' : 'previous',
          )
        )
          throw new Error('没有更多页面');
        pagination.current = activeCursorState.value.index + 1;
      } else {
        const dest = pagination.current + (forward ? 1 : -1);
        if (
          dest < 1 ||
          dest > Math.ceil(pagination.total / pagination.pageSize)
        )
          throw new Error('没有更多页面');
        pagination.current = dest;
      }
    } else if (action !== 'refresh') {
      await agentQuery(args, check);
      if (action === 'set') return '已设置查询条件';
      resetCursorPage();
    }
    check();
    await loadListWithRetry(0, requestedSort);
    check();
    if (listError.value || loading.value)
      throw new Error('查询未完成，请检查页面');
    return '已按当前条件查询';
  }
  if (action === 'create') {
    if (!canCreate.value && !props.config.prepareAgentCreate)
      throw new Error('无新增权限');
    if (
      props.config.prepareAgentCreate
        ? !props.config.prepareAgentCreate(isListOperationVisible)
        : !showCreateButton.value
    )
      throw new Error('当前页面未开放普通新增');
    await nextTick();
    check();
    if (
      modalOpen.value ||
      actionResultOpen.value ||
      (!props.config.prepareAgentCreate && !showCreateButton.value)
    )
      throw new Error('新增入口已变化');
    await handleCreate();
    check();
    if (!modalOpen.value || editingRecord.value)
      throw new Error('未打开新增表单');
    return agentFill(args, check);
  }
  const rows = agentRows();
  if (action === 'clearSelection') {
    agentRowKey.value = undefined;
    agentMarked.value = [];
    rowSelection.value?.onChange([], []);
    return '已取消选择';
  }
  if (action === 'selectMultiple') {
    const indices = String(args.rows || '')
      .split(',')
      .map(Number);
    const records = rows.filter((_, i) => indices.includes(i + 1));
    if (
      records.length !== indices.length ||
      records.some((r) => r[recordKey.value] == null)
    )
      throw new Error('请指定当前页可多选的行号');
    agentRowKey.value = undefined;
    agentMarked.value = rowSelection.value
      ? []
      : records.map((r) => r[recordKey.value]);
    rowSelection.value?.onChange(
      records.map((r) => r[recordKey.value]),
      records,
    );
    return '已选择指定记录';
  }
  const selected = rows.filter(agentSelected);
  const record =
    typeof args.row === 'number'
      ? rows[args.row - 1]
      : selected.length === 1
        ? selected[0]
        : undefined;
  if (!record || record[recordKey.value] == null)
    throw new Error('请指定当前页行号或选中一条记录');
  if (action === 'detail' && canShowBuiltinDetail(record)) {
    await handleRetrieve(record);
    check();
    if (!actionResultOpen.value) throw new Error('未能打开详情');
    return '已打开详情';
  }
  if (action === 'select' || action === 'locateDelete') {
    if (action === 'locateDelete' && !canShowBuiltinDelete(record))
      throw new Error('当前记录不允许删除');
    agentMarked.value = [];
    if (rowSelection.value)
      rowSelection.value.onChange([record[recordKey.value]], [record]);
    else agentRowKey.value = record[recordKey.value];
    return action === 'select'
      ? '已选中记录'
      : '仅定位目标，请核对后自行点击该行删除并确认，助手未删除数据';
  }
  if (action !== 'edit' || !canShowBuiltinEdit(record))
    throw new Error('当前行操作不可用');
  const target = record[recordKey.value];
  const generation = listRequestGeneration;
  await handleEdit(record);
  check();
  if (
    !modalOpen.value ||
    generation !== listRequestGeneration ||
    editingRecord.value?.[recordKey.value] !== target ||
    !canShowBuiltinEdit(record)
  )
    throw new Error('编辑目标已变化');
  return agentFill(args, check);
}
// 本地预览，记录标识和变更明细不进入模型、历史或持久化授权。
let agentTaskBusy = false;
async function agentCommit(
  input: PageWrite,
  check: () => void,
  ready?: () => Promise<void>,
  request = '',
  authorization?: TaskAuthorization,
) {
  if (input.action === 'export') {
    const revision = agentRevision();
    const guardExport = () => {
      check();
      requireExportPage();
      if (!exportModalOpen.value || modalOpen.value || !selectedExportFields.value.length ||
          agentRevision() !== revision) throw new PageSubmissionStopped('导出设置已变化，请重新确认。');
    };
    await ready?.();
    guardExport();
    if (!(await handleExportConfirm(guardExport)))
      throw new PageSubmissionStopped('导出未完成，请核对原页面的字段、权限和记录数量。');
    return '本次任务已完成导出操作，已请求浏览器下载，请检查下载记录。';
  }
  if (
    agentTaskBusy ||
    submitting.value ||
    listLocked.value ||
    actionResultOpen.value ||
    focusedJsonFieldKey.value ||
    (!(userProfile.value && input.action === 'save') &&
      !ordinaryResource(props.config.apiBase + ' ' + props.config.title))
  )
    throw new Error('请使用原页面的专用授权流程');
  const save = input.action === 'save';
  const batch = input.action.startsWith('batch');
  const deleting = input.action === 'delete' || input.action === 'batchDelete';
  if (save !== modalOpen.value || closeConfirmationOpen)
    throw new Error('请先核对当前表单状态');
  if (
    !deleting &&
    (props.config.afterSave ||
      props.config.transformSubmit ||
      props.config.finalizeBriefSubmit ||
      (props.config.confirmUpdate && !userProfile.value) ||
      props.config.complexGroups?.length ||
      props.config.loadEditRecord ||
      props.config.prepareCreate)
  )
    throw new Error('该表单包含专用提交逻辑，请到原页面保存');
  const key = recordKey.value;
  const rows = agentRows();
  const selected = rows.filter(agentSelected);
  const targets = save
    ? [editingRecord.value]
    : batch
      ? selected
      : input.row
        ? [rows[input.row - 1]]
        : selected;
  if (
    !targets.length ||
    targets.length > 20 ||
    (!batch && targets.length !== 1) ||
    (!save && targets.some((r) => !r || r[key] == null)) ||
    (batch && selectedRowKeys.value.length > selected.length) ||
    new Set(targets.map((r) => r?.[key])).size !== targets.length
  )
    throw new Error('请选择当前页的明确目标，不支持跨页或重复记录');
  const create = save && !editingRecord.value;
  if (!create && targets.some((r) => !r || r[key] == null))
    throw new Error('记录没有稳定标识');
  if (userProfile.value && !create && (editingRecord.value?.superAdmin ||
      editingRecord.value?.platformAdmin || editingRecord.value?.tenantAdmin ||
      editingRecord.value?.id === userStore.userInfo?.id))
    throw new PageSubmissionStopped('管理员和本人资料请在原页面核对，未提交。');
  const op = create ? 'create' : deleting ? 'delete' : 'update';
  if (
    !props.config.apiService?.[op] ||
    props.config[create ? 'createPath' : deleting ? 'deletePath' : 'updatePath']
  )
    throw new Error('仅支持已登记的标准服务，请在原页面操作');
  // 写入前必须有可核验的标准读取路径。
  if (deleting ? (!canQuery.value || key !== 'id' || !props.config.apiService?.list ||
      activeListTable.value?.listPath || props.config.listPath)
    : (!canRetrieve.value || !props.config.apiService?.retrieve || props.config.detailPath)) {
    throw new Error('缺少读取权限或标准回读接口，请使用原页面');
  }
  const listVersion = listRequestGeneration;
  const table = activeListTableStateKey.value;
  const identity = JSON.stringify([
    userStore.userInfo,
    accessStore.accessCodes,
  ]);
  const checkpoint = dataAttrAccess.checkpoint();
  const original = targets.map((t) => JSON.stringify(t));
  const session = jsonEditSession.value;
  const snapshot = save ? currentFormSnapshot() : '';
  const validTarget = (record: GenericRecord | null | undefined) => {
    if (create) return showCreateButton.value;
    return (
      !!record &&
      (deleting ? canShowBuiltinDelete(record) : canShowBuiltinEdit(record))
    );
  };
  const guard = () => {
    check();
    dataAttrAccess.assertCheckpoint(checkpoint);
    if (
      listRequestGeneration !== listVersion ||
      table !== activeListTableStateKey.value ||
      listLocked.value ||
      identity !==
        JSON.stringify([userStore.userInfo, accessStore.accessCodes]) ||
      targets.some(
        (r, i) => JSON.stringify(r) !== original[i] || !validTarget(r),
      ) ||
      (batch &&
        JSON.stringify(
          agentRows()
            .filter(agentSelected)
            .map((r) => r[key]),
        ) !== JSON.stringify(targets.map((r) => r?.[key]))) ||
      (save &&
        (!modalOpen.value ||
          session !== jsonEditSession.value ||
          currentFormSnapshot() !== snapshot))
    )
      throw new Error('任务、权限或目标已变化，请重新预览');
  };
  const display = (v: unknown) =>
    v == null || v === '' ? '（空）' : String(v);
  const targetName = (row: GenericRecord | null | undefined) => {
    if (!row) return '新增记录';
    const index = rows.findIndex((r) => r[key] === row[key]);
    const name = orderedVisibleTableFields.value.find(
      (f) =>
        ['name', 'title'].includes(f.key) &&
        !hasTableCellSlot(f.key) &&
        publicField(f),
    );
    return (
      (index >= 0 ? '第 ' + (index + 1) + ' 行 · ' : '') +
      String((name && row[name.key]) || '记录') +
      ' · ' +
      String(row[key])
    );
  };
  const changes = parseValues({ ...input });
  const updates = new Map<string, unknown>();
  let fields: CrudFieldConfig[] = [];
  let failure: FieldIssue | undefined;
  async function explainFailure(issue:FieldIssue):Promise<never> {
    guard();
    const field=visibleFormFields.value.find(f=>f.key===issue.field && publicField(f) && agentWritable(f));
    const label=field && getFormFieldLabel(field);
    const reason=(label ? '「'+label+'」' : '')+issue.reason+'。';
    if(!issue.rejected) throw new PageSubmissionStopped(reason+'结果未核实，请先核对原页面，禁止重复提交。',true);
    const replacement=label && explicitCorrection(request,label);
    if(field && replacement && String(formState[field.key]??'')!==replacement &&
      (isEmptyChoiceValue(formState[field.key]) || agentChanges.get(field.key)?.after===formState[field.key]) &&
      ['text','number'].includes(field.type || 'text')) {
      try {
        await agentFill({action:'fill',values:JSON.stringify({[field.key]:replacement})},check);
        check();
        if(validateFormFields()) throw new PageSubmissionStopped(reason+'已按原指令修正并通过页面校验，尚未保存。请核对后重新发起保存并确认。');
      } catch(error) {
        if(error instanceof PageSubmissionStopped) throw error;
      }
    }
    throw new PageSubmissionStopped(reason+'未保存，请核对表单并提供正确的值。');
  }
  if (save) {
    if (!validateFormFields(undefined,(field,reason)=>{failure={field:field.key,reason,rejected:true}}))
      return explainFailure(failure ?? {reason:'表单校验未通过',rejected:true});
    if (userProfile.value && create && !String(formState.loginName ?? '').trim())
      return explainFailure({field:'loginName',reason:'新增用户需要登录名，手机或邮箱注册请在原页面办理',rejected:true});
    fields = visibleFormFields.value.filter(
      (f) =>
        submittableFormFields.value.some((v) => v.key === f.key) &&
        (create
          ? !isEmptyChoiceValue(formState[f.key])
          : agentChanges.has(f.key) ||
            (!(isEmptyChoiceValue(editingRecord.value?.[f.key]) && isEmptyChoiceValue(formState[f.key])) &&
              JSON.stringify(editingRecord.value?.[f.key]) !== JSON.stringify(formState[f.key]))),
    );
    if (userProfile.value) {
      const outside = fields.filter(f => !userProfileKey(f.key, create));
      if (outside.some(f => !create || !Object.hasOwn(props.config.defaultFormValues ?? {}, f.key) ||
          formState[f.key] !== props.config.defaultFormValues?.[f.key]))
        throw new PageSubmissionStopped('表单包含其他用户属性，请在原页面核对，未提交。');
      fields = fields.filter(f=>userProfileKey(f.key,create));
      if (!fields.length || fields.some(f=>agentChanges.get(f.key)?.after !== formState[f.key]))
        throw new PageSubmissionStopped('只能确认本次助手填写的用户资料，请在原页面核对。');
    }
    fields = fields.filter(
      (f) =>
        !(
          create &&
          !canInput(f) &&
          Object.hasOwn(props.config.defaultFormValues || {}, f.key) &&
          props.config.defaultFormValues?.[f.key] === formState[f.key]
        ),
    );
    if (
      !fields.length ||
      fields.some(
        (f) =>
          !agentWritable(f) ||
          !publicField(f) ||
          (typeof formState[f.key] === 'object' && formState[f.key] != null) ||
          ['json', 'code', 'password', 'html', 'file', 'image'].includes(
            f.type || '',
          ) ||
          String(formState[f.key] ?? '').length > 500,
      )
    )
      throw new Error(
        '表单没有可预览的普通变更，或包含复杂字段，请到原页面核对',
      );
    for (const field of fields) updates.set(field.key, formState[field.key]);
    if (userProfile.value && create) {
      // 仅验证清单里的登录名。失败关闭，不把已有用户记录传给助手。
      const loginName = String(updates.get('loginName') ?? '').trim();
      const verifyFailure = new PageSubmissionStopped('无法核验登录名，未提交。请在原页面核对权限和输入。');
      if (!loginName || !canQuery.value || !props.config.apiService?.list) throw verifyFailure;
      try {
        await dataAttrAccess.ensure('list');
        guard();
        const params = { loginName, pageIndex:1, pageSize:1, requireTotals:true };
        dataAttrAccess.assertInput('list',params);
        const result = await props.config.apiService.list(params);
        await ready?.();
        guard();
        if (!canQuery.value || !Array.isArray(result?.items)) throw verifyFailure;
        if (result.items.length || Number(result.totals)>0)
          return explainFailure({field:'loginName',reason:'已存在',rejected:true});
        if (result.totals !== 0) throw verifyFailure;
      } catch {
        throw verifyFailure;
      }
    }
  } else if (!deleting) {
    if (!changes.size) throw new Error('请提供批量修改内容');
    for (const [name, value] of changes) {
      const f = orderedVisibleTableFields.value.find(
        (item) => item.key === name,
      );
      if (
        !f ||
        hasTableCellSlot(f.key) ||
        hasFormFieldSlot(f) ||
        !canInput(f) ||
        f.form === false ||
        f.formEdit === false ||
        f.formVisibleWhen ||
        f.loadOptions ||
        f.multiple ||
        ![
          'text',
          'textarea',
          'number',
          'date',
          'datetime',
          'switch',
          'select',
        ].includes(f.type || 'text') ||
        !dataAttrAccess.allowed('update', 'input', f) ||
        getPageDisplayField('edit', name).hidden ||
        targets.some((r) => !r || !Object.hasOwn(r, name)) ||
        value == null
      )
        throw new Error('批量修改仅支持列表和编辑表单中均可用的普通字段');
      fields.push(f);
      updates.set(name, convert(f, value, f.options));
    }
  }
  const previews = targets.map((row) =>
    [
      targetName(row),
      ...(userProfile.value && create ? ['新建普通用户，使用页面默认状态，不分配角色、密码和数据范围。'] : []),
      ...fields.map(
        (f) =>
          f.label +
          '：' +
          (create ? '' : display(row?.[f.key]) + ' → ') +
          display(updates.get(f.key)),
      ),
    ].join('\n'),
  );
  agentTaskBusy = true;
  let attempted = false;
  async function verifyResult(record: GenericRecord | null | undefined, savedId?:string) {
    const verifyAccess=async()=>{
      await ready?.();
      check();
      dataAttrAccess.assertCheckpoint(checkpoint);
      if(identity!==JSON.stringify([userStore.userInfo,accessStore.accessCodes])||
          table!==activeListTableStateKey.value||!props.config.apiService)throw new Error('当前范围已变化');
    };
    await verifyAccess();
    if(deleting){
      if(!record||!canQuery.value||!props.config.apiService?.list)return false;
      const params={...buildCrudRetrieveParams(record,key),pageIndex:1,pageSize:1,requireTotals:true};
      dataAttrAccess.assertInput('list',params);
      const response=await props.config.apiService.list(params);
      await verifyAccess();
      return canQuery.value&&response?.totals===0&&Array.isArray(response.items)&&response.items.length===0;
    }
    if(!savedId||!canRetrieve.value||!props.config.apiService?.retrieve)return false;
    await dataAttrAccess.ensure('retrieve');
    await verifyAccess();
    const params=buildCrudRetrieveParams({...record,[key]:savedId},key);
    dataAttrAccess.assertInput('retrieve',params);
    const raw=await props.config.apiService.retrieve(params);
    await verifyAccess();
    const actual=dataAttrAccess.pruneOutput('retrieve',raw);
    return canRetrieve.value&&actual?.[key]!=null&&String(actual[key])===savedId&&
      [...updates].every(([k,value])=>Object.hasOwn(actual,k)&&actual[k]===value);
  }
  try {
    const report = await runApprovedTask({
      automatic: () => !!authorization?.automatic(props.config.apiBase, deleting ? 'delete' : 'save'),
      title:
        props.config.title +
        ' · ' +
        (create ? '新增' : deleting ? '删除' : '修改') +
        ' ' +
        targets.length +
        ' 条',
      previews,
      guard,
      deletion: deleting ? { text: props.config.deleteConfirmText } : undefined,
      async apply(index, attempt) {
        const record = targets[index];
        if (
          submitting.value ||
          actionResultOpen.value ||
          (!save && modalOpen.value)
        )
          return false;
        if (deleting && record) {
          attempt.verify = () => {
            guard();
            if (modalOpen.value) throw new Error('页面已变化');
          };
          try {
            return !!(await handleDelete(record, attempt)) && await verifyResult(record);
          } finally {
            attempted ||= attempt.attempted;
          }
        }
        if (batch && record) {
          await handleEdit(record);
          guard();
          if (!modalOpen.value || editingRecord.value?.[key] !== record[key])
            return false;
          await agentFill({ ...input, action: 'edit' }, guard);
        }
        const activeSession = jsonEditSession.value;
        const approved = currentFormSnapshot();
        attempt.verify = (payload) => {
          guard();
          // 按清单收窄原页面生成的请求，严禁将未预览的角色、密码或清空标志一并发送。
          if (userProfile.value) {
            const fixed = ['category','state','enable','editable','orderCode'];
            for (const k of Object.keys(payload)) {
              if (updates.has(k)) continue;
              if (create && fixed.includes(k) && Object.hasOwn(props.config.defaultFormValues ?? {}, k)
                && payload[k] === props.config.defaultFormValues?.[k]) continue;
              if (!create && [key,'optimisticLock','tenantId'].includes(k) && payload[k] === record?.[k]) continue;
              delete payload[k];
            }
          }
          if (
            activeSession !== jsonEditSession.value ||
            !modalOpen.value ||
            approved !== currentFormSnapshot() ||
            (!create &&
              (payload[key] !== record?.[key] ||
                editingRecord.value?.[key] !== record?.[key])) ||
            fields.some(
              (f) =>
                !visibleFormFields.value.some(
                  (item) => item.key === f.key && agentWritable(item),
                ) || payload[f.key] !== updates.get(f.key),
            )
          )
            throw new Error('实际提交与预览不符');
        };
        try {
          if(save) attempt.onFailure = error => {
            failure=submissionIssue(error,fields.filter(publicField).map(f=>({key:f.key,label:getFormFieldLabel(f)})));
          };
          return !!(await handleSubmit(attempt)) && await verifyResult(record,attempt.savedId);
        } finally {
          attempted ||= attempt.attempted;
        }
      },
    });
    if (failure && save) return await explainFailure(failure);
    if (!report.startsWith('本次任务已完成')) return report;
    if (attempted) {
      try {
        // 写操作可能更新授权版本。只等待会话自身的刷新，决不重试写入。
        await ready?.();
        await nextTick();
        check();
        await loadList();
        await ready?.();
        await nextTick();
        check();
        if (listError.value) throw new Error();
      } catch {
        return report + ' 列表或权限已变化，请在原页面刷新核对，勿重复提交。';
      }
    }
    return report;
  } finally {
    agentTaskBusy = false;
  }
}

// 模板和自动化复用同一批按钮、可见性、禁用条件、动态文案与 handler。
function operationTitle(record: GenericRecord, index: number) {
  const fields = orderedVisibleTableFields.value.filter(f=>publicField(f)&&!hasTableCellSlot(f.key));
  const title = fields.find(f=>['name','title','shortName'].includes(f.key));
  const display = title && summary(title, record[title.key]);
  return [props.config.title, index >= 0 ? '第'+(index+1)+'行' : '详情', display].filter(Boolean).join(' · ');
}
function sharedButtons(record: GenericRecord, index: number, footer: boolean): PageOperation[] {
  return displayedButtons(record, footer).filter(button=>!button.busy).map(button=>({
    key: JSON.stringify([footer?'detail':'row',index,rowLoadingScope(record),button.key]),
    target: operationTitle(record,index),
    label: getPageDisplayActionLabel(button.key,button.label,record),
    readOnly: button.readOnly && !button.danger,
    confirm: button.confirm?.enabled ? [button.confirm.title,button.confirm.text].filter(Boolean).join(' ') : undefined,
    run:()=>invokeRowButton(button,footer),
  }));
}
function sharedListButtons(scope:'toolbar'|'batch'):PageOperation[] {
  const batch=scope==='batch';
  const records=batch ? selectedRows.value : {};
  return (batch ? getBatchActions() : getToolbarActions())
    .filter(action=>!actionLoading.state(action,scope).busy)
    .map(action=>{
      const prompt=getActionConfirm(action,records);
      return {key:JSON.stringify([scope,action.displayKey||action.label]),label:action.label,
        target:batch ? props.config.title+' · 已选 '+selectedRows.value.length+' 条' : props.config.title,
        readOnly:!batch && action.readOnly && !action.danger,
        confirm:prompt.enabled?[prompt.title,prompt.text].filter(Boolean).join(' '):undefined,
        run:()=>runRowAction(action,records,batch?undefined:'toolbar')};
    });
}
// 复用原表单的选项和值范围，内部搜索框不代表选择器本身。仅修改当前工作副本。
function visibleFormChoices(container: HTMLElement) {
  const modal = container.closest<HTMLElement>('[role=dialog],.ant-modal,.ant-drawer-content');
  if (!modal || submitting.value || (editingRecord.value ? !canEdit.value : !canCreate.value)) return;
  const owners = formElements(container, modal);
  const actions: PageOperation[] = [];
  const revision = agentRevision();
  const choices: unknown[] = [];
  for (const field of displayedFormFields.value) {
    if (field.type !== 'select' || field.multiple || field.allowInput || !agentWritable(field)) continue;
    const box = owners?.get(field.key);
    const selects = box?.querySelectorAll<HTMLElement>('.ant-select');
    const element = selects?.length === 1 ? selects[0] : undefined;
    const label = getFormFieldLabel(field);
    if (!element || !safeControlText(label) || isSensitiveField(label) ||
        element.matches('.ant-select-disabled,.ant-select-loading,[aria-disabled=true]') ||
        element.querySelector('input:disabled,[aria-expanded=true]') ||
        !agentControlPoint({ root: modal }, element)) continue;
    const available = getFormFieldOptions(field);
    const labels = available.flatMap(o => !o.disabled && safeControlText(o.label) ? [o.label as string] : []);
    if (!labels.length || available.some(o => !['string','number','boolean'].includes(typeof o.value))) continue;
    choices.push([field.key, available.map(o => [o.value, o.label, !!o.disabled])]);
    actions.push({
      accepts: value => labels.filter(label => label === value).length === 1,
      element, key: 'form:' + field.key, kind: '选择', label,
      options: labels.slice(0, 12), required: field.required,
      display: fieldDisplay(field, formState[field.key], available)?.toString(),
      run: (value, check) => {
        check?.();
        if (!value || revision !== agentRevision() || !modalOpen.value || !agentWritable(field) ||
            !element.isConnected || !agentControlPoint({root: modal},element)) throw new Error('表单现场已变化');
        const resolved = convert(field, value, getFormFieldOptions(field));
        updateFormFieldInput(field, resolved);
        handleSelectChange(field, resolved);
        return formState[field.key] === resolved;
      },
    });
  }
  if (!actions.length) return;
  return { path: pageEntryPath, title: props.config.title,
    revision: JSON.stringify([revision, choices]), dialog:true, actions };
}

if (!props.embedded) usePageOperations(()=>{
  if (!pageActive.value || !canQuery.value || listLocked.value || !autoSearchReady.value ||
      (route.matched?.at(-1)?.aliasOf?.path || route.path)!==pageEntryPath || exportModalOpen.value) return;
  if (modalOpen.value) return formFieldsContainer.value ? visibleFormChoices(formFieldsContainer.value) : undefined;
  const detail=actionResultOpen.value;
  const source=activeDetailSource.value;
  if(detail && (!source || !actionResultUsesRetrievePolicy.value)) return;
  const rows=detail ? [source!] : agentRows();
  const summaryFields = (detail ? getDetailDisplayFields() : orderedVisibleTableFields.value)
    .filter(field => publicField(field) && !hasTableCellSlot(field.key));
  const actions=rows.flatMap((row,i)=>sharedButtons(row,detail?-1:i,detail));
  if(columnSettingsOpen.value && canCustomizeTableColumnsLocally.value){
    const popups=[...document.querySelectorAll<HTMLElement>('.vben-crud-column-popover')].filter(element=>element.getClientRects().length&&getComputedStyle(element).visibility!=='hidden');
    if(popups.length===1)actions.unshift({key:'columns:close',label:'关闭列设置',element:popups[0],readOnly:true,run:()=>{columnSettingsOpen.value=false;}});
  }
  if(detail && actionResultMode.value==='showForm'){
    const panel=drawerPanel.value?.element;
    const dialogs=[...document.querySelectorAll<HTMLElement>('[role=dialog],.ant-modal,.ant-drawer-content')]
      .filter(element=>element.getClientRects().length && getComputedStyle(element).visibility!=='hidden' && element.getAttribute('aria-hidden')!=='true' && !element.closest('.agent-panel,.agent-floating-window'));
    const front=dialogs.filter(element=>!dialogs.some(other=>other!==element&&element.contains(other)));
    if(panel instanceof HTMLElement && panel.isConnected && front.length===1 && front[0]!.contains(panel))
      actions.unshift({key:'detail:close',label:'关闭详情',target:props.config.title,element:panel,readOnly:true,run:()=>{actionResultOpen.value=false;}});
  }
  if (!detail) {
    actions.push(...sharedListButtons('toolbar'),...sharedListButtons('batch'));
    const search: PageOperation[]=[];
    if(canManagePageDisplaySettings.value)search.push({key:'settings:open',label:'打开页面展示设置',readOnly:true,run:()=>{pageDisplaySettingsOpen.value=true;}});
    if(showCreateButton.value)search.push({
      key:'builtin:create',
      label:moveActions.value?'新增'+getBusinessTitle(props.config.title):'新增',
      readOnly:true,
      run:handleCreate,
    });
    if(!slots['list-query'] && searchFieldItems.value.length) {
      const queryScope=agentRevision();
      for(const item of visibleSearchFieldItems.value){
        if(!agentSearchable(item) || (item.kind!=='range' && !publicField(item.field)))continue;
        const options=item.kind==='range'?undefined:agentDescribe(item.field).options;
        search.push({
          key:'query:'+item.key, label:searchFieldName(item), target:'查询条件', readOnly:true,referenceScope:queryScope,
          kind:options?'选择':'输入', options,
          display:item.kind==='range'?undefined:fieldDisplay(item.field,searchState[item.key],item.field.type === 'select' ? getFieldOptions(item.field,searchState) : [])?.toString(),
          run:(value,check)=>agentQuery({values:JSON.stringify({[item.key]:value})},check!),
        });
      }
      search.push({key:'list:query',label:'查询',readOnly:true,composable:true,
        formFields:search.map(field=>field.label).slice(0,12),resultRegion:'当前列表',
        guidance:'按当前条件查询，核对返回记录、分页和实际生效的条件。',run:(_,check)=>agentAct({action:'query'},check!)});
    }
    actions.unshift(...search);
  }
  const paginationText = cursorMode.value
    ? '第'+(activeCursorState.value.index+1)+'页，'+(activeCursorState.value.hasMore?'有下一页':'无下一页')
    : '第'+pagination.current+'页，每页 '+pagination.pageSize+' 条，'+
      (pagination.total>0 ? '共 '+pagination.total+' 条，'+(pagination.current*pagination.pageSize<pagination.total?'有下一页':'无下一页') : '总数未核实');
  const total=!cursorMode.value && Number.isSafeInteger(pagination.total) && pagination.total>0 ? pagination.total : null;
  return {path:pageEntryPath,title:props.config.title,dialog:detail,
    list:detail?undefined:{
      mode:cursorMode.value?'cursor':'page',page:cursorMode.value?activeCursorState.value.index+1:pagination.current,
      pageSize:pagination.pageSize,records:visibleDataSource.value.length,sample:rows.length,total,
      hasNext:cursorMode.value?activeCursorState.value.hasMore:total===null?null:pagination.current*pagination.pageSize<total,
    },
    versioned: rows.some(row => Number.isSafeInteger(row.definitionVersion)),
    revision:JSON.stringify([agentRevision(),searchState,rows.map(row=>[rowLoadingScope(row),row.tenantId,row.optimisticLock,row.definitionVersion]),selectedRows.value.map(row=>[rowLoadingScope(row),row.tenantId,row.optimisticLock])]),
    summary:(detail?'详情':'当前页记录数 '+visibleDataSource.value.length+'，展示前 '+rows.length+' 条，'+paginationText)+JSON.stringify(rows.map((r,i)=>({row:i+1,...agentSummary(summaryFields,r)}))),
    actions};
});
const detachAgentPage = props.embedded
  ? undefined
  : registerPage(pageEntryPath, props.config.apiBase, {
      title: props.config.title,
      active: () =>
        !props.embedded &&
        pageActive.value &&
        (route.matched?.at(-1)?.aliasOf?.path || route.path) ===
          pageEntryPath &&
        canQuery.value,
      ready: () => autoSearchReady.value && !listLocked.value,
      demonstrate: async (action) => {
        const labels: Record<string,string> = {query:'查询',refresh:'刷新',reset:'重置',create:'新增',edit:'编辑',save:'保存',delete:'删除',export:'导出',detail:'详情',nextPage:'下一页',previousPage:'上一页'};
        await showPageStep(labels[action] ?? action, crudPageRef.value ?? undefined);
      },
      revision: agentRevision,
      context: agentContext,
      metadata: agentMetadata,
      act: agentAct,
      commit: agentCommit,
    });
if (detachAgentPage) onUnmounted(detachAgentPage);
onUnmounted(() => {
  listUnmounted = true;
  listRequestGeneration += 1;
  clearSingleTextQueryAutoSearchTimer();
  detachPageWindowListeners();
  cancelListTableTabsDrag();
  listSectionResizeObserver?.disconnect();
  listSectionResizeObserver = null;
  searchPanelResizeObserver?.disconnect();
  searchPanelResizeObserver = null;
  clearTableScrollActive();
});

watch(modalOpen, (open) => {
  if (!open) {
    hoveredImageUploadTarget.value = null;
    // 查询栏与表单共用候选缓存，关闭后恢复普通查询范围。
    for (const field of props.config.fields) {
      if (field.allowWithoutTenant && isTenantDependentField(field))
        clearFieldOptions(field);
    }
  }
});

watch(columnSettingsOpen, (open) => {
  cancelColumnPointer?.();
  stopColumnDrag();
  if (open && !canCustomizeTableColumnsLocally.value) {
    columnSettingsOpen.value = false;
  }
});

watch(
  listTables,
  (tables, previousTables) => {
    if (tables.length === 0) {
      // 配置重算仍是单列表时，当前分页和筛选才是最新状态，不能恢复旧快照。
      if (previousTables && previousTables.length === 0) return;
      ensureListTableState('default');
      restoreListTableState('default');
      return;
    }

    for (const table of tables) {
      ensureListTableState(table.key);
    }

    if (!tables.some((table) => table.key === activeListTableKey.value)) {
      activeListTableKey.value = tables[0]?.key || '';
      restoreListTableState(activeListTableKey.value);
    }
  },
  { immediate: true },
);

watch(
  [standalonePage,inlineQuery,searchExpanded, searchFieldItems, tableFullscreen, listHeightPolicy],
  updateTableScrollY,
);

watch(tableFields, () => {
  temporaryTableColumnWidths.value = {};
  temporaryResizeBaseline.value = null;
  if (!canCustomizeTableColumnsLocally.value) {
    return;
  }

  // 候选条件变化只更新内存；初始化不得覆盖尚未读取的本地偏好。
  pruneTableColumnPreference();
});

watch(
  () =>
    orderedVisibleTableFields.value
      .map((field) => getTableFieldKey(field))
      .join('|'),
  () => {
    temporaryTableColumnWidths.value = {};
    temporaryResizeBaseline.value = null;
  },
);

watch(
  () =>
    JSON.stringify({
      defaultMax: pageDisplayConfig.value.list?.defaultMaxColumnWidth,
      defaultMin: pageDisplayConfig.value.list?.defaultMinColumnWidth,
      headers: pageDisplayConfig.value.list?.headers?.map((header) => ({
        key: header.key,
        maxWidth: header.maxWidth,
        minWidth: header.minWidth,
        width: header.width,
      })),
    }),
  () => {
    temporaryTableColumnWidths.value = {};
    temporaryResizeBaseline.value = null;
  },
);

watch(tableColumnPreferenceStorageKey, () => {
  loadTableColumnPreference();
  updateTableScrollY();
});

watch(canCustomizeTableColumnsLocally, () => {
  loadTableColumnPreference();
  updateTableScrollY();
});

watch(
  [tableDisplayOptionsReady, visibleTableFields],
  ([ready, fields]) => {
    if (!ready) return;

    // 只在列实际展示时请求其选项；隐藏列与本次列表请求互不等待。
    for (const field of fields) void loadTableDisplayOptions(field);
  },
  { flush: 'sync' },
);
</script>

<template>
  <DefineButtons v-slot="{record,footer}">
    <CrudActionStrip v-if="record" :fixed="footer || pageDisplayConfig.list?.actionDisplay === 'fixed'" :count="pageDisplayConfig.list?.visibleActionCount ?? props.config.defaultVisibleActionCount">
                <template
                  v-for="action in (footer ? drawerButtons : displayedButtons(record, false))"
                  :key="action.key"
                >
                  <Popconfirm
                    v-if="action.confirm?.enabled"
                    :disabled="action.busy"
                    :description="action.confirm.text"
                    :title="action.confirm.title"
                    @confirm="invokeRowButton(action,footer)"
                  >
                    <Button
                      class="vben-crud-configured-action"
                      :disabled="action.busy"
                      :aria-busy="action.active"
                      :class="{ 'crud-action-progress': action.active }"
                      :style="
                        resolveActionButtonStyle(
                          getActionDisplayConfig(action.key),
                        'rem',
                        )
                      "
                      :danger="action.danger"
                      :size="footer?'middle':'small'"
                      data-confirm
                      :type="footer?'default':'link'"
                    >
                      <span class="vben-crud-action-label">{{
                        getPageDisplayActionLabel(
                          action.key,
                          action.label,
                          record,
                        )
                      }}</span>
                      <sup
                        v-if="action.badge"
                        class="vben-crud-row-action-badge"
                        >{{ action.badge }}</sup
                      >
                      <span
                        v-if="action.badges?.length"
                        class="vben-crud-row-action-badges"
                      >
                        <sup
                          v-for="badge in action.badges"
                          :key="badge.label"
                          :aria-label="`${badge.label} ${badge.count}`"
                          :class="`vben-crud-row-action-badge--${badge.tone}`"
                          :title="`${badge.label}：${badge.count}`"
                          v-text="badge.count"
                        ></sup>
                      </span>
                    </Button>
                  </Popconfirm>
                  <Button
                    v-else
                    class="vben-crud-configured-action"
                    :disabled="action.busy"
                    :aria-busy="action.active"
                    :class="{ 'crud-action-progress': action.active }"
                    :style="
                      resolveActionButtonStyle(
                        getActionDisplayConfig(action.key),
                        'rem',
                      )
                    "
                    :danger="action.danger"
                    :size="footer?'middle':'small'"
                    :type="footer?(action.key===CRUD_ROW_ACTION_EDIT_KEY?'primary':'default'):'link'"
                    @click="invokeRowButton(action,footer)"
                  >
                    <span class="vben-crud-action-label">{{
                      getPageDisplayActionLabel(
                        action.key,
                        action.label,
                        record,
                      )
                    }}</span>
                    <sup
                      v-if="action.badge"
                      class="vben-crud-row-action-badge"
                      >{{ action.badge }}</sup
                    >
                    <span
                      v-if="action.badges?.length"
                      class="vben-crud-row-action-badges"
                    >
                      <sup
                        v-for="badge in action.badges"
                        :key="badge.label"
                        :aria-label="`${badge.label} ${badge.count}`"
                        :class="`vben-crud-row-action-badge--${badge.tone}`"
                        :title="`${badge.label}：${badge.count}`"
                        v-text="badge.count"
                      ></sup>
                    </span>
                  </Button>
                </template>
                <Button
                  v-for="field in getRowJsonSchemaFields(record)"
                  :key="field.key"
                  size="small"
                  type="link"
                  @click="()=>{if(footer)actionResultOpen=false;handleJsonFieldEdit(record,field)}"
                >
                  编辑{{ field.label }}
                </Button>
                <slot
                  v-if="canOperateTenantRecord(record)"
                  name="row-actions"
                  :can-create="showCreateButton"
                  :open-create="handleCreate"
                  :record="record"
                  :reload="loadList"
                ></slot>
    </CrudActionStrip>
  </DefineButtons>
  <Page
    v-bind="$attrs"
    :auto-content-height="!embedded && !fitParent"
    :class="embedded ? '!min-h-0 flex-1' : fitParent ? 'h-full !min-h-0' : undefined"
    :content-class="pageContentClass"
    :style="pageHeightStyle"
  >
    <div
      ref="crudPageRef"
      class="vben-crud-page relative flex h-full flex-col gap-1.5"
      :class="{
        'vben-crud-page--single': standalonePage || (singlePage && !!listQueryCount),
        'vben-crud-page--all-page-rows': listHeightPolicy.showAllPageRows,
      }"
    >
      <div
        v-if="hasListTableTabs"
        ref="listTableTabsRef"
        class="vben-crud-list-tabs-float"
        :class="{
          'is-collapsed': listTableTabsCollapsed,
          'is-dragging': isDraggingListTableTabs,
        }"
        :style="listTableTabsFloatStyle"
      >
        <Tooltip
          :mouse-enter-delay="1.5"
          :mouse-leave-delay="0"
          :open="listTableTabsHandleTooltipOpen"
          placement="right"
          @open-change="handleListTableTabsTooltipOpenChange"
        >
          <template #title>
            <div class="max-w-80">
              <div class="font-medium leading-5">
                {{ listTableTabsHandleName }}
              </div>
              <div class="mt-0.5 text-xs leading-5 opacity-90">
                {{ listTableTabsHandleActionLabel }}
              </div>
            </div>
          </template>
          <button
            :aria-label="listTableTabsHandleLabel"
            :aria-pressed="listTableTabsCollapsed"
            class="vben-crud-list-tabs-handle"
            type="button"
            @pointerdown.stop="handleListTableTabsPointerDown"
          >
            <IconifyIcon class="size-3.5" icon="lucide:grip" />
          </button>
        </Tooltip>
        <Tabs
          v-if="!listTableTabsCollapsed"
          :active-key="activeListTableKey"
          class="vben-crud-list-tabs"
          size="small"
          tab-position="left"
          @change="handleListTableChange"
        >
          <Tabs.TabPane
            v-for="(table, index) in listTables"
            :key="table.key"
            :tab="getListTableTitle(table, index)"
          />
        </Tabs>
      </div>

      <Teleport :to="queryDock || 'body'" :disabled="!inlineQuery || !queryDock">
      <div
        v-if="canQuery && slots['list-query']"
        ref="searchPanelRef"
        class="vben-crud-search-section"
        :class="inlineQuery ? 'crud-inline-query' : 'vben-crud-section'"
      >
        <slot name="list-query" :auto-search="autoSearchEnabled" :inline="inlineQuery" />
      </div>
      <div
        v-else-if="canQuery && searchFieldItems.length > 0"
        ref="searchPanelRef"
        class="vben-crud-search-section"
        :class="inlineQuery ? 'crud-inline-query' : 'vben-crud-section'"
      >
        <Form class="vben-crud-search-form" :colon="false">
          <div class="grid gap-x-4 gap-y-4" :class="{'crud-inline-fields':inlineQuery, 'crud-natural-fields':naturalQuery}" :style="naturalQuery?undefined:searchGridStyle" @focusout="handleSearchFormFocusOut">
            <Tooltip
              v-for="item in renderedSearchFieldItems"
              :key="item.key"
              :title="getSearchFieldHoverTitle(item)"
              :trigger="['hover', 'focus']"
              :mouse-enter-delay="0.1"
            >
            <Form.Item
              :data-query-item="item.key"
              :data-query-base-width="Math.max(80, stableSearchWidth(item))"
              :data-control-placeholder="item.kind === 'field' ? getPlaceholder(item.field, 'query') : getRangePlaceholders(item).join(' 至 ')"
              :inert="inlineQuery && !visibleSearchFieldItems.includes(item)"
              :aria-hidden="inlineQuery && !visibleSearchFieldItems.includes(item) || undefined"
              :class="{ 'agent-field-focus': agentHighlight === 'query:' + item.key, 'crud-query-overflow':inlineQuery && !visibleSearchFieldItems.includes(item), 'crud-query-span-two':!inlineQuery && item.kind==='range' && searchColumnCount>1, 'crud-query-start-row':getSearchItemStyle(item)?.gridColumnStart===1 }"
              :label="getSearchFieldLabel(item)"
              :style="getSearchItemStyle(item)"
              role="group"
              :aria-label="searchFieldName(item)"
              class="mb-0 min-w-0"
            >
              <div
                v-if="item.kind === 'field' && hasSearchFieldSlot(item.field)"
                :inert="isSearchFieldInteractionDisabled(item.field)"
              >
                <slot
                  :name="resolveSearchFieldSlotName(item.field)"
                  :inline="inlineQuery"
                  :field="item.field"
                  :search-state="
                    isSearchFieldInteractionDisabled(item.field)
                      ? readonly(searchState)
                      : searchState
                  "
                  :disabled="isSearchFieldInteractionDisabled(item.field)"
                ></slot>
              </div>
              <CrudNameIdInput
                v-else-if="item.kind === 'field' && item.field.key === nameIdKey"
                :value="searchState[item.field.key]"
                :aria-label="searchFieldName(item)"
                :placeholder="getPlaceholder(item.field, 'query')"
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
              />
              <QueryDateRange
                v-else-if="item.kind === 'range' && item.format !== 'time'"
                :value="searchState[item.key]"
                :disabled="getSearchRangeDisabled(item)"
                @update:value="updateSearchRangeInput(item, $event)"
                :allow-clear="true"
                class="w-full"
                :aria-label="searchFieldName(item)"
                :placeholder="getRangePlaceholders(item)"
                :show-time="item.format === 'datetime'"
                :value-format="
                  item.format === 'datetime'
                    ? 'YYYY-MM-DDTHH:mm:ss'
                    : 'YYYY-MM-DD'
                "
              />
              <TimePicker.RangePicker
                v-else-if="item.kind === 'range'"
                :value="searchState[item.key]"
                :disabled="getSearchRangeDisabled(item)"
                @update:value="updateSearchRangeInput(item, $event)"
                :allow-clear="true"
                class="w-full"
                :aria-label="searchFieldName(item)"
                :placeholder="getRangePlaceholders(item)"
                value-format="HH:mm:ss"
              />
              <Checkbox.Group
                v-else-if="
                  shouldUseInlineChoiceOptions(item.field, 'query') &&
                  item.field.multiple
                "
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
                :options="getInlineChoiceOptions(item.field, 'query')"
                class="flex flex-wrap gap-x-3 gap-y-2"
              />
              <Radio.Group
                v-else-if="shouldUseInlineChoiceOptions(item.field, 'query')"
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
                :options="getInlineChoiceOptions(item.field, 'query')"
                class="flex flex-wrap gap-2"
                option-type="button"
              />
              <Cascader
                v-else-if="item.field.type === 'area-cascader'"
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, querySelection($event))"
                :allow-clear="true"
                :change-on-select="
                  !isAreaCascaderLevelRestricted(item.field, searchState)
                "
                :loading="optionLoadingState[item.field.key]"
                :options="searchOptions(item.field)"
                :aria-label="searchFieldName(item)"
                :data-query-all="queryAllTitle(item.field) ? 'true' : undefined"
                :placeholder="getPlaceholder(item.field, 'query')"
                class="w-full"
                :show-search="{ filter: filterCrudLocalCascaderOption }"
                @dropdown-visible-change="
                  (open) =>
                    handleAreaCascaderDropdownVisibleChange(
                      item.field,
                      open,
                      searchState,
                    )
                "
              />
              <UserOrgSelector
                :all-label="queryAllTitle(item.field)"
                v-else-if="
                  item.field.type === 'org-tree-select' ||
                  item.field.type === 'user-tree-select'
                "
                :ref="(instance) => bindAgentSelector('query:' + item.field.key, instance)"
                :key="`${item.field.key}:${queryTenantId(item.field) || ''}`"
                :model-value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:model-value="updateSearchFieldInput(item.field, $event)"
                :allow-clear="true"
                class="w-full"
                :multiple="Boolean(item.field.multiple)"
                :org-check-strictly="item.field.type === 'org-tree-select' && item.field.orgCheckStrictly === true"
                load-on-initial-value
                :max-select-count="item.field.multiple ? 0 : 1"
                :org-types="item.field.orgTypes"
                :org-categories="item.field.orgCategories"
                :user-types="item.field.userTypes"
                :user-categories="item.field.userCategories"
                :compress-unmatched-nodes="item.field.compressUnmatchedNodes"
                :show-match-hint="item.field.showMatchHint"
                :org-load-api="
                  item.field.type === 'org-tree-select'
                    ? getCrudOrgLoadApi(item.field, queryTenantId(item.field))
                    : queryTenantId(item.field)
                      ? getCrudOrgLoadApi({ ...item.field, loadOptions: undefined, tenantLoadOptions: undefined, options: undefined }, queryTenantId(item.field))
                      : undefined
                "
                :user-load-api="
                  item.field.type === 'user-tree-select'
                    ? getCrudUserLoadApi(item.field, config.apiModuleBase ?? '', queryTenantId(item.field))
                    : undefined
                "
                :user-search-api="
                  item.field.type === 'user-tree-select'
                    ? getCrudUserSearchApi(
                        item.field,
                        config.apiModuleBase ?? '',
                        queryTenantId(item.field),
                      )
                    : undefined
                "
                :resolve-records="
                  item.field.type === 'user-tree-select'
                    ? getCrudUserResolveRecords(
                        item.field,
                        config.apiModuleBase ?? '',
                        queryTenantId(item.field),
                      )
                    : undefined
                "
                :user-api-module-base="config.apiModuleBase ?? ''"
                :aria-label="searchFieldName(item)"
                :data-query-all="queryAllTitle(item.field) ? 'true' : undefined"
                :placeholder="getPlaceholder(item.field, 'query')"
                :selectable-types="[
                  item.field.type === 'user-tree-select' ? 'user' : 'org',
                ]"
                value-mode="id"
              />
              <AutoComplete
                v-bind="selectViewport.select"
                v-else-if="
                  (item.field.type === 'select' ||
                    item.field.type === 'role-select') &&
                  item.field.allowInput &&
                  !item.field.multiple
                "
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, querySelection($event))"
                :allow-clear="true"
                :options="searchOptions(item.field)"
                :aria-label="searchFieldName(item)"
                :data-query-all="queryAllTitle(item.field) ? 'true' : undefined"
                :placeholder="getPlaceholder(item.field, 'query')"
                :filter-option="
                  isRemoteSearchField(item.field)
                    ? false
                    : filterCrudLocalSelectOption
                "
                :loading="optionLoadingState[item.field.key]"
                class="w-full"
                @blur="() => restoreRemoteFieldOptions(item.field)"
                @dropdown-visible-change="
                  (open) => handleSelectDropdownVisibleChange(item.field, open)
                "
                @search="handleSearchSelectSearch(item.field, $event)"
              />
              <Select
                v-bind="selectViewport.select"
                v-else-if="
                  item.field.type === 'select' ||
                  item.field.type === 'role-select'
                "
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, querySelection($event))"
                :allow-clear="true"
                :mode="item.field.multiple ? 'multiple' : undefined"
                :options="searchOptions(item.field)"
                :aria-label="searchFieldName(item)"
                :data-query-all="queryAllTitle(item.field) ? 'true' : undefined"
                :placeholder="getPlaceholder(item.field, 'query')"
                :filter-option="
                  isRemoteSearchField(item.field)
                    ? false
                    : filterCrudLocalSelectOption
                "
                :loading="optionLoadingState[item.field.key]"
                class="w-full"
                show-search
                @blur="() => restoreRemoteFieldOptions(item.field)"
                @change="(value) => handleSearchSelectChange(item.field, value)"
                @dropdown-visible-change="
                  (open) => handleSelectDropdownVisibleChange(item.field, open)
                "
                @search="handleSearchSelectSearch(item.field, $event)"
              />
              <Select
                v-bind="selectViewport.select"
                v-else-if="item.field.type === 'switch'"
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, querySelection($event))"
                :allow-clear="true"
                :options="searchOptions(item.field)"
                :aria-label="searchFieldName(item)"
                :data-query-all="queryAllTitle(item.field) ? 'true' : undefined"
                :placeholder="getPlaceholder(item.field, 'query')"
                class="w-full"
              />
              <DatePicker
                v-else-if="
                  item.field.type === 'datetime' || item.field.type === 'date'
                "
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
                :allow-clear="true"
                class="w-full"
                :aria-label="searchFieldName(item)"
                :placeholder="getPlaceholder(item.field, 'query')"
                :show-time="item.field.type === 'datetime'"
                :value-format="
                  item.field.type === 'datetime'
                    ? 'YYYY-MM-DDTHH:mm:ss'
                    : 'YYYY-MM-DD'
                "
              />
              <TimePicker
                v-else-if="item.field.type === 'time'"
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
                :allow-clear="true"
                class="w-full"
                :aria-label="searchFieldName(item)"
                :placeholder="getPlaceholder(item.field, 'query')"
                value-format="HH:mm:ss"
              />
              <InputNumber
                v-else-if="item.field.type === 'number'"
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
                :allow-clear="true"
                :aria-label="searchFieldName(item)"
                :placeholder="getPlaceholder(item.field, 'query')"
                class="w-full"
              />
              <Input
                v-else
                :value="
                  getInteractionModelValue(
                    searchState[item.field.key],
                    isSearchFieldInteractionDisabled(item.field),
                  )
                "
                :disabled="isSearchFieldInteractionDisabled(item.field)"
                @update:value="updateSearchFieldInput(item.field, $event)"
                allow-clear
                :maxlength="item.field.maxLength"
                :aria-label="searchFieldName(item)"
                :placeholder="getPlaceholder(item.field, 'query')"
                class="w-full"
                @press-enter="
                  singleTextQueryAutoSearchEnabled &&
                  handleSingleTextQuerySearchEnter()
                "
              />
            </Form.Item>
            </Tooltip>
            <!-- 独立面板按钮靠右；表头行内按钮紧跟查询字段，工具按钮另行靠右。 -->
            <div class="vben-crud-search-actions-space" :class="inlineQuery ? 'crud-query-actions-inline' : 'crud-query-actions-panel'" :style="queryActionsStyle">
            <div ref="searchActionsRef" class="vben-crud-search-actions min-w-0">
              <div class="flex flex-wrap items-center justify-end gap-2">
                <Button
                  v-if="
                    shouldShowManualQueryButton(
                      canQuery,
                      autoSearchEnabled || singleTextQueryAutoSearchEnabled,
                    )
                  "
                  type="primary"
                  @click="
                    () => {
                      resetCursorPage();
                      loadList();
                    }
                  "
                >
                  查询
                </Button>
                <Button
                  v-if="inlineQuery || !singleTextQueryAutoSearchEnabled"
                  class="crud-query-reset"
                  :type="inlineQuery?'text':'default'"
                  @click="resetSearch"
                >
                  重置
                </Button>
                <Tooltip v-if="showAdvancedSearchToggle" :title="searchExpanded ? '收起' : '展开'" :mouse-enter-delay="0.1">
                <Button
                  type="link"
                  class="crud-query-toggle"
                  :aria-label="searchExpanded ? '收起' : '展开'"
                  v-ui-local
                  :aria-expanded="searchExpanded"
                  @click="toggleSearchExpanded"
                >
                  <template #icon>
                    <ChevronDown
                      class="vben-crud-toggle-icon"
                      :class="{ 'is-expanded': searchExpanded }"
                      aria-hidden="true"
                    />
                  </template>
                </Button>
                </Tooltip>
              </div>
            </div>
            </div>
          </div>
        </Form>
      </div>

      </Teleport>
      <div
        ref="listSectionRef"
        class="vben-crud-section vben-crud-list-section flex min-h-0 flex-1 flex-col overflow-clip"
        :class="{
          'vben-crud-section--fullscreen': tableFullscreen,
          'vben-crud-list-section--fit': fitPagedList,
        }"
      >
        <div
          class="vben-crud-list-toolbar mb-3 flex flex-wrap items-center gap-2"
          :class="{ 'vben-crud-list-toolbar--inline-query': inlineQuery }"
        >
          <div v-show="inlineQuery" ref="queryDock" class="crud-query-dock"></div>
          <Teleport :to="pageActions || 'body'" :disabled="!moveActions">
          <div class="flex flex-wrap items-center gap-2">
            <Tooltip
              v-if="crudHelpAction && hasPermission(crudHelpAction.permissions)"
              title="我要帮助"
              :trigger="['hover', 'focus']"
            >
              <Button
                type="link"
                aria-label="我要帮助"
                :aria-busy="helpLoading"
                :loading="helpLoading"
                :disabled="helpLoading"
                @click="openCrudHelp"
              >
                <IconifyIcon icon="lucide:circle-help" class="size-4" />
              </Button>
            </Tooltip>
            <!-- 截图和跳转时显示不推测完成比例的加载条。 -->
            <div
              v-if="helpLoading"
              class="crud-help-progress"
              role="progressbar"
              aria-label="正在准备工单截图"
            >
              <span class="crud-help-progress__bar"></span>
            </div>
            <template v-if="moveActions">
              <Button v-if="canExportPage" :disabled="exportableFields.length===0 || exportLimitChecking" :loading="exportLimitChecking" @click="openExportModal"><IconifyIcon icon="lucide:download" /> 导出</Button>
              <Button v-if="canImport && isListOperationVisible('tool:import')" type="primary" @click="openImportModal"><IconifyIcon icon="lucide:upload" /> 批量导入</Button>
            </template>
            <slot
              name="toolbar-before-create"
              :is-list-operation-visible="isListOperationVisible"
              :open-create="handleCreate"
              :editing-record="editingRecord"
              :form-state="formState"
              :load-list="loadList"
            ></slot>
            <Button
              v-if="showCreateButton"
              :type="moveActions && canImport && isListOperationVisible('tool:import') ? 'default' : 'primary'"
              @click="handleCreate"
            >
              <Plus class="size-4" />
              {{ moveActions ? '新增'+getBusinessTitle(config.title) : '新增' }}
            </Button>
            <slot
              name="toolbar-extra"
              :is-list-operation-visible="isListOperationVisible"
              :editing-record="editingRecord"
              :form-state="formState"
              :load-list="loadList"
            ></slot>
            <Button
              v-for="action in getToolbarActions()"
              :key="action.label"
              :danger="action.danger"
              :type="action.buttonType"
              v-bind="actionLoadingAttrs(action, 'toolbar')"
              @click="runRowAction(action, {}, 'toolbar')"
            >
              {{ action.label }}
            </Button>
            <template v-for="action in getBatchActions()" :key="action.label">
              <Popconfirm
                v-if="getActionConfirm(action, selectedRows).enabled"
                :disabled="actionLoading.state(action, 'batch').busy"
                :description="getActionConfirm(action, selectedRows).text"
                :title="getActionConfirm(action, selectedRows).title"
                @confirm="runRowAction(action, selectedRows)"
              >
                <Button :danger="action.danger" v-bind="actionLoadingAttrs(action, 'batch')">
                  {{ action.label }}（{{ selectedRows.length }}）
                </Button>
              </Popconfirm>
              <Button
                v-else
                :danger="action.danger"
                v-bind="actionLoadingAttrs(action, 'batch')"
                @click="runRowAction(action, selectedRows)"
              >
                {{ action.label }}（{{ selectedRows.length }}）
              </Button>
            </template>
          </div>

          </Teleport>
          <Space class="vben-tool-strip ml-auto">
            <Tooltip :mouse-enter-delay="0.1"
              v-if="
                !moveActions && canExportPage
              "
              title="导出"
            >
              <Button
                aria-label="导出"
                class="vben-crud-table-tool-button"
                :disabled="exportableFields.length === 0 || exportLimitChecking"
                :loading="exportLimitChecking"
                @click="openExportModal"
              >
                <template #icon>
                  <IconifyIcon class="size-4" icon="lucide:upload" />
                </template>
              </Button>
            </Tooltip>

            <Tooltip :mouse-enter-delay="0.1" v-if="!moveActions" title="导入">
              <Button
                v-if="canImport && isListOperationVisible('tool:import')"
                aria-label="导入"
                class="vben-crud-table-tool-button"
                @click="openImportModal"
              >
                <IconifyIcon class="size-4" icon="lucide:download" />
              </Button>
            </Tooltip>

            <Tooltip :mouse-enter-delay="0.1" title="刷新">
              <Button
                v-if="isListOperationVisible('tool:refresh')"
                aria-label="刷新"
                class="vben-crud-table-tool-button"
                :disabled="listPending"
                @click="refreshTable"
              >
                <template #icon>
                  <IconifyIcon class="size-4" icon="lucide:refresh-cw" />
                </template>
              </Button>
            </Tooltip>

            <Tooltip :mouse-enter-delay="0.1"
              v-if="
                canManagePageDisplaySettings &&
                (previewRem || isListOperationVisible('settings:display-v2'))
              "
              title="页面展示设置"
            >
              <Button
                aria-label="页面展示设置"
                class="vben-crud-table-tool-button"
                @click="pageDisplaySettingsOpen = true"
              >
                <template #icon>
                  <IconifyIcon class="size-4" icon="lucide:panel-right" />
                </template>
              </Button>
            </Tooltip>

            <Tooltip :mouse-enter-delay="0.1" :title="tableFullscreen ? '退出全屏' : '全屏'">
              <Button
                v-if="isListOperationVisible('tool:fullscreen')"
                :aria-label="tableFullscreen ? '退出全屏' : '全屏'"
                class="vben-crud-table-tool-button"
                :aria-pressed="tableFullscreen"
                @click="toggleTableFullscreen"
              >
                <IconifyIcon
                  class="size-4"
                  :icon="
                    tableFullscreen ? 'lucide:minimize-2' : 'lucide:maximize-2'
                  "
                />
              </Button>
            </Tooltip>

            <Popover
              v-if="
                canCustomizeTableColumnsLocally &&
                isListOperationVisible('tool:columns')
              "
              v-model:open="columnSettingsOpen"
              placement="bottomRight"
              trigger="click"
              overlay-class-name="vben-crud-column-popover"
            >
              <template #content>
                <div class="relative w-[23.75rem] max-w-[80vw]">
                  <p class="text-muted-foreground mb-2 text-xs">
                    调整后自动保存，仅在当前浏览器生效。
                  </p>
                  <div class="border-border mb-2 border-b pb-2">
                    <Checkbox
                      v-ui-local
                      :checked="allTableColumnsVisible"
                      :indeterminate="tableColumnsIndeterminate"
                      @change="
                        (event) =>
                          setAllTableColumnsVisible(event.target.checked)
                      "
                    >
                      全部显示
                    </Checkbox>
                  </div>
                  <div class="flex max-h-96 flex-col overflow-auto">
                    <div
                      v-for="(field, index) in orderedTableFields"
                      :key="field.key"
                      class="vben-crud-column-setting-row"
                      :data-column-key="field.key"
                      :class="{'column-drop-target':overColumn===field.key,'column-drop-above':dropAbove && overColumn===field.key,'column-dragging':dragColumn===field.key}"
                      @pointerdown="startColumnDrag(field.key,$event)"
                      @dragstart.prevent
                    >
                      <span class="column-grip" aria-hidden="true">
                        <IconifyIcon icon="lucide:grip-vertical" class="size-4"/>
                      </span>
                      <Checkbox
                        v-ui-local
                        :checked="isTableColumnVisible(field.key)"
                        @change="
                          (event) =>
                            setTableColumnVisible(
                              field.key,
                              event.target.checked,
                            )
                        "
                      >
                        {{
                          getPageDisplayHeader(field.key)?.title || field.label
                        }}
                      </Checkbox>
                      <span class="ml-auto flex shrink-0 gap-1">
                        <Button
                          size="small"
                          v-ui-local
                          :aria-label="`上移${field.label}`"
                          :disabled="index === 0"
                          @click="shiftTableColumn(index, -1)"
                          >↑</Button
                        >
                        <Button
                          size="small"
                          v-ui-local
                          :aria-label="`下移${field.label}`"
                          :disabled="
                            index === orderedTableFields.length - 1
                          "
                          @click="shiftTableColumn(index, 1)"
                          >↓</Button
                        >
                      </span>
                    </div>
                  </div>
                  <div class="border-border mt-3 flex border-t pt-3">
                    <Button
                      type="link"
                      class="p-0"
                      :disabled="!hasStoredTableColumnPreference"
                      v-ui-local
                      @click="resetTableColumns"
                    >
                      恢复默认
                    </Button>
                  </div>
                </div>
              </template>
              <span class="inline-flex">
                <Tooltip :title="columnSettingsOpen ? undefined : '显示列'" :mouse-enter-delay="0.1">
                  <Button v-ui-local aria-label="列设置" :aria-expanded="columnSettingsOpen" class="vben-crud-table-tool-button">
                    <IconifyIcon class="size-4" icon="lucide:settings-2" />
                  </Button>
                </Tooltip>
              </span>
            </Popover>
          </Space>
        </div>

        <span class="sr-only" role="status">{{ showListLoading ? '正在加载数据…' : '' }}</span>
        <div
          class="crud-list-frame"
          :class="{ 'crud-cursor-frame': cursorMode }"
          :inert="listPending"
          :aria-busy="listPending"
          @mouseenter="handleCrudTableMouseEnter"
          @mouseleave="handleCrudTableMouseLeave"
          @scroll.capture="handleCrudTableScrollActivity"
          @wheel.capture="handleCrudTableScrollActivity"
          @touchstart.capture="handleCrudTableScrollActivity"
          @touchmove.capture="handleCrudTableScrollActivity"
          :style="showListLoading ? {
            '--loading-body-limit': listHeightPolicy.showAllPageRows ? '9rem' : tableScrollY + 'px',
          } : undefined"
        >
        <Table
          :columns="resizeColumns"
          :data-source="visibleDataSource"
          :pagination="
            cursorMode
              ? false
              : {
                  current: pagination.current,
                  pageSize: pagination.pageSize,
                  showTotal: renderPaginationTotal,
                  pageSizeOptions: CRUD_PAGE_SIZES,
                  showSizeChanger: true,
                  total: pagination.total,
                }
          "
          :row-class-name="agentRowClass"
          :custom-row="detailRow"
          :row-selection="rowSelection"
          :scroll="tableScroll"
          :row-key="recordKey"
          @change="handleTableChange"
          @resize-column="handleTableColumnResize"
          class="vben-crud-table crud-record-table"
          :class="{
            'crud-table-scroll-active-x': tableScrollActive.x || tableHorizontalHoverVisible,
            'crud-table-scroll-active-y': tableScrollActive.y,
          }"
        >
          <template v-if="listPending" #emptyText><span></span></template>
          <template v-else-if="$slots.emptyText" #emptyText>
            <slot name="emptyText"></slot>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="hasTableCellSlot(column.key)">
              <slot
                :name="resolveTableCellSlotName(column.key)"
                :column="column"
                :field="getTableField(column.key)"
                :record="record"
                :value="getTableCellValue(record, column.key)"
              ></slot>
            </template>
            <template v-else-if="column.key === '__actions'">
              <div
                class="crud-record-actions flex flex-wrap items-center"
                data-no-row-detail
                :class="{ 'vben-crud-large-actions': actionFontSize > 14 }"
              >
                <RowButtons :record="record" :footer="false"/>
              </div>
            </template>
            <template v-else>
              <pre
                v-if="hasCustomTableCellDisplay(column.key)"
                class="m-0 whitespace-pre-wrap break-words text-sm leading-6"
                >{{ getTableCellValue(record, column.key) }}</pre
              >
              <!-- 空值先显示普通占位符，避免进入标签化、状态标签或快捷开关。 -->
              <span v-else-if="isCrudEmptyTableCellPlaceholder(getTableField(column.key), getTableCellValue(record, column.key))">-</span>
              <Switch
                v-else-if="
                  canQuickUpdateBooleanEnableField(
                    getTableField(column.key),
                    record,
                  )
                "
                :checked="Boolean(getRecordValue(record, column.key))"
                :loading="
                  quickSwitchLoadingState[
                    getQuickSwitchLoadingKey(record, column.key)
                  ]
                "
                checked-children="启用"
                un-checked-children="禁用"
                @change="
                  (checked) =>
                    updateBooleanEnableField(
                      record,
                      getTableField(column.key)!,
                      Boolean(checked),
                    )
                "
              />
              <Tooltip
                v-else-if="
                  shouldShowActionLogTooltip(getTableField(column.key), record)
                "
                :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                overlay-class-name="vben-crud-action-log-tooltip"
              >
                <template #title>
                  <div class="vben-crud-action-log-tooltip-content">
                    <div
                      v-for="item in getActionLogTooltipItems(record)"
                      :key="item.key"
                      class="vben-crud-action-log-tooltip-item"
                    >
                      <span class="vben-crud-action-log-tooltip-point"></span>
                      <div class="vben-crud-action-log-tooltip-row">
                        <span class="vben-crud-action-log-tooltip-label">
                          操作时间
                        </span>
                        <span class="vben-crud-action-log-tooltip-value">
                          {{ item.occurTime }}
                        </span>
                      </div>
                      <div class="vben-crud-action-log-tooltip-row">
                        <span class="vben-crud-action-log-tooltip-label">
                          操作人
                        </span>
                        <span class="vben-crud-action-log-tooltip-value">
                          {{ item.operator }}
                        </span>
                      </div>
                      <div class="vben-crud-action-log-tooltip-transition">
                        {{ item.transition }}
                      </div>
                      <div
                        v-if="item.remark"
                        class="vben-crud-action-log-tooltip-row"
                      >
                        <span class="vben-crud-action-log-tooltip-label">
                          备注
                        </span>
                        <span class="vben-crud-action-log-tooltip-value">
                          {{ item.remark }}
                        </span>
                      </div>
                    </div>
                  </div>
                </template>
                <ListBeautifyCell
                  v-if="shouldBeautifyTableCell(column.key, record)"
                  v-bind="getTableBeautifyProps(column.key, record)"
                />
                <Tag
                  v-else
                  class="crud-status"
                  :data-enum-description="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key))"
                  :tabindex="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key)) ? 0 : undefined"
                  :color="
                    getStatusTagColor(
                      getTableField(column.key),
                      getRecordValue(record, column.key),
                    )
                  "
                >
                  {{
                    getStatusTagText(
                      getTableField(column.key),
                      getRecordValue(record, column.key),
                    )
                  }}
                </Tag>
              </Tooltip>
              <Tooltip
                v-else-if="shouldBeautifyTableCell(column.key, record)"
                :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                overlay-class-name="vben-crud-cell-tooltip"
                :title="
                  shouldUseCellTooltip(
                    getTableField(column.key),
                    getTableCellValue(record, column.key),
                  )
                    ? getCellTooltipText(
                        getTableField(column.key),
                        getTableCellValue(record, column.key),
                      )
                    : undefined
                "
              >
                <ListBeautifyCell
                  v-bind="getTableBeautifyProps(column.key, record)"
                />
              </Tooltip>
              <Tag
                class="crud-status"
                  :data-enum-description="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key))"
                  :tabindex="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key)) ? 0 : undefined"
                v-else-if="
                  isStatusLikeField(getTableField(column.key)) &&
                  shouldRenderStatusTag(
                    getTableField(column.key),
                    getRecordValue(record, column.key),
                  )
                "
                :color="
                  getStatusTagColor(
                    getTableField(column.key),
                    getRecordValue(record, column.key),
                  )
                "
              >
                {{
                  getStatusTagText(
                    getTableField(column.key),
                    getRecordValue(record, column.key),
                  )
                }}
              </Tag>
              <Image
                v-else-if="
                  isImageUploadField(getTableField(column.key)!) &&
                  getTableImageUrl(record, column.key)
                "
                height="2.5rem"
                :src="getTableImageUrl(record, column.key)"
                width="2.5rem"
                class="rounded object-cover"
              />
              <a
                v-else-if="
                  getTableField(column.key)?.type === 'file' &&
                  getTableFileUrl(record, column.key)
                "
                :href="getTableFileUrl(record, column.key)"
                rel="noopener noreferrer"
                target="_blank"
              >
                查看文件
              </a>
              <a
                v-else-if="
                  isListBeautifyLinkField(
                    getTableField(column.key),
                    getTableCellValue(record, column.key),
                  )
                "
                :href="String(getTableCellValue(record, column.key) || '')"
                rel="noopener noreferrer"
                target="_blank"
              >
                {{
                  formatCellValue(
                    getTableField(column.key)!,
                    getTableCellValue(record, column.key),
                  )
                }}
              </a>
              <div
                v-else-if="getTableField(column.key)?.type === 'tenant'"
                class="leading-5"
              >
                <div class="font-medium">
                  {{ getTenantDisplay(record).name }}
                </div>
                <div
                  v-if="getTenantDisplay(record).id"
                  class="text-muted-foreground text-xs"
                >
                  {{ getTenantDisplay(record).id }}
                </div>
              </div>
              <div v-else-if="getTableField(column.key) && summaryKind(getTableField(column.key)!)" class="leading-5">
                <div v-if="getRecordValue(record, column.key) != null && getRecordValue(record, column.key) !== ''">
                  <template v-for="(part, index) in summaryParts(summaryKind(getTableField(column.key)!)!, getRecordValue(record, column.key), summaryTenant(record))" :key="part.id">
                    <span v-if="index > 0">, </span><span :class="{ 'line-through': part.disabled }">{{ part.label }}</span>
                  </template>
                </div>
                <div v-else>-</div>
                <div v-if="getTableField(column.key) && hasSummary(record, getTableField(column.key)!)" class="text-muted-foreground text-xs">
                  {{ Array.isArray(getRecordValue(record, column.key)) ? getRecordValue(record, column.key).join(', ') : getRecordValue(record, column.key) }}
                </div>
              </div>
              <Tooltip
                v-else-if="
                  isNumericField(getTableField(column.key)) &&
                  getCrudMoneyUnitHint(
                    getTableField(column.key),
                    getTableCellValue(record, column.key),
                  )
                "
                :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                :title="
                  getCrudMoneyUnitHint(
                    getTableField(column.key),
                    getTableCellValue(record, column.key),
                  )
                "
              >
                <span class="inline-block min-w-[6rem] text-right tabular-nums">
                  {{
                    formatNumericValue(
                      getTableField(column.key),
                      getTableCellValue(record, column.key),
                      'list',
                    )
                  }}
                </span>
              </Tooltip>
              <span
                v-else-if="isNumericField(getTableField(column.key))"
                class="inline-block min-w-[6rem] text-right tabular-nums"
              >
                {{
                  formatNumericValue(
                    getTableField(column.key),
                    getTableCellValue(record, column.key),
                    'list',
                  )
                }}
              </span>
              <span v-else>
                <template
                  v-if="
                    getTableField(column.key)?.type === 'tags' ||
                    getTableField(column.key)?.multiple
                  "
                >
                  <Tooltip
                    v-if="
                      shouldUseCellTooltip(
                        getTableField(column.key),
                        getTableCellValue(record, column.key),
                      )
                    "
                    :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                    overlay-class-name="vben-crud-cell-tooltip"
                    :title="
                      getCellTooltipText(
                        getTableField(column.key),
                        getTableCellValue(record, column.key),
                      )
                    "
                  >
                    <span
                      class="vben-crud-cell-text"
                      :data-enum-description="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key))"
                      :tabindex="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key)) ? 0 : undefined"
                      :style="cellTextStyle(getTableField(column.key))"
                    >
                      {{
                        getCellDisplayText(
                          getTableField(column.key),
                          getTableCellValue(record, column.key),
                        )
                      }}
                    </span>
                  </Tooltip>
                  <Space v-else style="gap: 0.25rem" wrap
                    :data-enum-description="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key))"
                    :tabindex="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key)) ? 0 : undefined"
                  >
                    <Tag
                      v-for="tag in getDisplayTagValues(
                        getTableField(column.key),
                        getTableCellValue(record, column.key),
                      ).slice(0, 3)"
                      :key="tag"
                    >
                      {{ tag }}
                    </Tag>
                    <Tooltip
                      v-if="
                        getDisplayTagValues(
                          getTableField(column.key),
                          getTableCellValue(record, column.key),
                        ).length > 3
                      "
                      :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                      overlay-class-name="vben-crud-cell-tooltip"
                      :title="
                        getTagTooltipText(
                          getTableField(column.key),
                          getTableCellValue(record, column.key),
                        )
                      "
                    >
                      <Tag>...</Tag>
                    </Tooltip>
                  </Space>
                </template>
                <Tooltip
                  v-else-if="
                    shouldUseCellTooltip(
                      getTableField(column.key),
                      getTableCellValue(record, column.key),
                    )
                  "
                  :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                  overlay-class-name="vben-crud-cell-tooltip"
                  :title="
                    getCellTooltipText(
                      getTableField(column.key),
                      getTableCellValue(record, column.key),
                    )
                  "
                >
                  <span
                    class="vben-crud-cell-text"
                      :data-enum-description="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key))"
                      :tabindex="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key)) ? 0 : undefined"
                    :style="cellTextStyle(getTableField(column.key))"
                  >
                    {{ getCellDisplayText(getTableField(column.key), getTableCellValue(record, column.key)) }}
                  </span>
                </Tooltip>
                <span
                  v-else
                  class="vben-crud-cell-text"
                      :data-enum-description="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key))"
                      :tabindex="getEnumCellDescription(getTableField(column.key), getTableCellValue(record, column.key)) ? 0 : undefined"
                  :style="cellTextStyle(getTableField(column.key))"
                >
                  {{ getCellDisplayText(getTableField(column.key), getTableCellValue(record, column.key)) }}
                </span>
              </span>
            </template>
          </template>
        </Table>
        <Transition name="crud-list-fade">
          <CrudListLoading
            v-if="showListLoading"
            :initial="!loadedTables.has(activeListTableStateKey)"
          />
        </Transition>
        </div>
        <Space v-if="cursorMode" class="crud-cursor-footer mt-2 flex shrink-0 flex-wrap justify-end" aria-label="游标分页">
          <Button
            :disabled="listPending || activeCursorState.index === 0"
            @click="changeCursorPage('previous')"
          >
            上一页
          </Button>
          <span>
            第 {{ activeCursorState.index + 1 }} 页 · 本页
            {{ dataSource.length }} 条
          </span>
          <Button
            :disabled="listPending || !activeCursorState.hasMore"
            @click="changeCursorPage('next')"
          >
            下一页
          </Button>
        </Space>
      </div>
    </div>

    <CrudExportPanel
      v-model:open="exportModalOpen"
      :can-list-templates="mayUseTemplate('list')"
      :can-save-templates="mayUseTemplate('create')"
      :all-fields-selected="allExportFieldsSelected"
      :confirm-loading="exporting"
      :field-aliases="exportFieldAliases"
      :field-converters="exportFieldConverters"
      :field-widths="displayedExportFieldWidths"
      :fields-indeterminate="exportFieldsIndeterminate"
      :ordered-fields="orderedExportFields"
      :selected-field-keys="exportSelectedFieldKeys"
      :selected-template="selectedExportTemplate"
      :selected-template-can-delete="selectedExportTemplateCanDelete"
      :selected-template-id="selectedExportTemplateId"
      :template-loading="exportTemplateLoading"
      :template-options="exportTemplateOptions"
      :template-saving="exportTemplateSaving"
      @confirm="handleExportConfirm()"
      @delete-template="
        selectedExportTemplate &&
        deleteTemplate(selectedExportTemplate, 'export')
      "
      @move-field="moveExportField"
      @save-template="promptSaveExportTemplate"
      @set-all-fields-selected="setAllExportFieldsSelected"
      @set-field-selected="setExportFieldSelected"
      @template-change="handleExportTemplateChange"
      @update-field-alias="updateExportFieldAlias"
      @update-field-converter="updateExportFieldConverter"
      @update-field-width="updateExportFieldWidth"
    />

    <CrudImportPanel
      v-model:console-open="importConsoleOpen"
      v-model:open="importModalOpen"
      :can-start="importCanStart"
      :console-lines="importConsoleLines"
      :file-name="importFileName"
      :header-options="importHeaderOptions"
      :importable-fields="importableFields"
      :importing="importing"
      :mappings="importMappings"
      :missing-required-fields="missingRequiredImportFieldLabels"
      :preview-columns="importPreviewColumns"
      :preview-rows="importPreviewRows"
      :row-count="importSheet?.rows.length || 0"
      :row-errors="importPreviewResult.rowErrors"
      :selected-template="selectedImportTemplate"
      :selected-template-can-delete="selectedImportTemplateCanDelete"
      :selected-template-id="selectedImportTemplateId"
      :stop-requested="importStopRequested"
      :template-loading="importTemplateLoading"
      :template-options="importTemplateOptions"
      :template-saving="importTemplateSaving"
      @clear-console="clearImportConsole"
      @confirm="handleImportConfirm"
      @copy-console="copyImportConsole"
      @delete-template="
        selectedImportTemplate &&
        deleteTemplate(selectedImportTemplate, 'import')
      "
      @file-change="handleImportFileChange"
      @save-template="promptSaveImportTemplate"
      @stop="stopImport"
      @template-change="handleImportTemplateChange"
      @update-mapping="updateImportMapping"
    />

    <Modal
      v-if="canCreate || (canEdit && editingRecord)"
      :body-style="formModalBodyStyle"
      :class="formModalWrapClass"
      :confirm-loading="submitting"
      :cancel-button-props="{ disabled: submitting }"
      :closable="!submitting"
      :keyboard="!submitting"
      :ok-button-props="{
        disabled:
          !!focusedJsonFieldKey && (!focusedSchemaReady || !focusedJsonValid),
      }"
      :mask-closable="false"
      :modal-render="renderFormModal"
      :open="modalOpen"
      :ok-text="
        wizardActive && wizardStep < wizardSteps.length - 1 ? '下一步' : '保存'
      "
      :style="[modalStyle, modalGradientVariables]"
      :wrap-class-name="['crud-content-shell', 'crud-form-content-shell', formModalWrapClass].filter(Boolean).join(' ')"
      :width="modalWidth"
      destroy-on-close
      @cancel="requestFormClose"
      @ok="handleFormOk"
    >
      <template #title>
        <div class="vben-crud-modal-title">
          <span class="min-w-0 break-words">
            {{
              focusedJsonFieldKey
                ? `编辑${effectiveFields.find((field) => field.key === focusedJsonFieldKey)?.label || ''}`
                : editingRecord
                  ? `编辑${getBusinessTitle(config.title)}`
                  : config.createFormTitle ||
                    `新增${getBusinessTitle(config.title)}`
            }}
          </span>
          <Checkbox
            v-if="wizardSteps.length >= 3 && !focusedJsonFieldKey"
            class="shrink-0 whitespace-nowrap font-normal"
            v-ui-local="!briefActive || !config.briefOnExit"
            :checked="wizardActive"
            :disabled="submitting"
            @update:checked="setWizardRequested($event)"
          >
            分步填写
          </Checkbox>
          <Checkbox
            v-if="briefPlan.eligible"
            class="shrink-0 whitespace-nowrap font-normal"
            :checked="briefActive"
            :disabled="submitting"
            @update:checked="setBriefRequested($event)"
          >
            简要表单
          </Checkbox>
          <Checkbox
            v-if="!focusedJsonFieldKey && !singlePageForm"
            class="shrink-0 whitespace-nowrap font-normal"
            v-ui-local="!briefActive || !config.briefOnExit"
            :checked="quickFillActive"
            :disabled="submitting || !quickFillPlan.eligible"
            :title="quickFillPlan.eligible ? undefined : '没有可填写的必填字段'"
            @update:checked="setQuickFillRequested($event)"
          >
            快捷填写
          </Checkbox>
        </div>
      </template>
      <!-- 步骤来源于已授权且可见的字段，不开放跳过校验的导航。 -->
      <div :class="{ 'vben-crud-step-layout': wizardActive }">
        <nav
          v-if="wizardActive"
          class="vben-crud-step-nav"
          aria-label="填写步骤"
        >
          <ol>
            <li
              v-for="(step, index) in wizardSteps"
              :key="step.key"
              :class="{
                'is-current': index === wizardStep,
                'is-complete': index !== wizardStep && validatedSteps.has(step.key),
              }"
            >
              <button
                type="button"
                :aria-current="index === wizardStep ? 'step' : undefined"
                :disabled="submitting"
                v-ui-local
                @click="selectWizardStep(index)"
              >
                <span class="vben-crud-step-number" aria-hidden="true">{{
                  index !== wizardStep && validatedSteps.has(step.key) ? '✓' : index + 1
                }}</span>
                <span>{{ step.title }}</span>
              </button>
            </li>
          </ol>
        </nav>
        <!-- 业务表单的口令和密钥不能由浏览器保存的后台登录凭据自动填入。 -->
        <Form
          layout="vertical"
          class="w-full max-w-full"
          autocomplete="off"
          :style="formContainerStyle"
        >
          <div v-if="wizardActive" class="mb-3 text-xs text-muted-foreground" aria-live="polite">
            {{ wizardStep + 1 }} / {{ wizardSteps.length }}
          </div>
          <div
            ref="formFieldsContainer"
            class="grid gap-x-4 gap-y-4"
            :style="formGridStyle"
            @focusout="handleFormFieldsFocusOut"
          >
            <CrudFormBlockTree
              :blocks="displayedFormBlocks"
              :collapsed="complexGroupCollapsed"
              :grid-template-columns="formGridStyle.gridTemplateColumns"
              :quick-fill-active="compactFormActive"
            >
              <template #header="{ block }">
                <div
                  class="border-border flex cursor-pointer items-center gap-2 border-b px-4 py-3 text-sm font-semibold"
                  @click="
                    toggleComplexGroupFromHeader(block.complexGroupKey, $event)
                  "
                >
                  <Checkbox
                    :checked="complexGroupEnabled[block.complexGroupKey]"
                    @update:checked="
                      changeComplexGroupEnabled(block.complexGroupKey, $event)
                    "
                  >
                    {{ getComplexGroupTitle(block.complexGroupKey) }}
                  </Checkbox>
                  <template v-if="!complexGroupEnabled[block.complexGroupKey]">
                    <span class="text-destructive text-xs">
                      {{
                        getComplexGroupDepth(block.complexGroupKey) > 0
                          ? '当前未勾选将清除该部分信息'
                          : '当前未勾选将不提交该部分信息'
                      }}
                    </span>
                  </template>
                  <Button
                    v-ui-local
                    class="vben-crud-complex-toggle ml-auto"
                    type="link"
                    size="small"
                    :aria-expanded="
                      !complexGroupCollapsed[block.complexGroupKey]
                    "
                    @click="toggleComplexGroup(block.complexGroupKey)"
                  >
                    <template #icon>
                      <ChevronDown
                        class="vben-crud-toggle-icon"
                        :class="{
                          'is-expanded':
                            !complexGroupCollapsed[block.complexGroupKey],
                        }"
                        aria-hidden="true"
                      />
                    </template>
                    {{
                      complexGroupCollapsed[block.complexGroupKey]
                        ? '展开'
                        : '收起'
                    }}
                  </Button>
                </div>
              </template>
              <template #fields="{ block }">
                <template v-for="field in block.fields" :key="field.key">
                  <div
                    v-if="
                      (quickFillActive &&
                        field.key === quickFillPlan.firstOptionalKey) ||
                      (briefActive && field.key === briefPlan.firstOptionalKey)
                    "
                    class="vben-crud-quick-fill-divider"
                  >
                    <Button v-ui-local="!briefActive || !config.briefOnExit" type="link" @click="showCompleteForm">
                      <template #icon>
                        <ChevronDown
                          class="vben-crud-toggle-icon"
                          aria-hidden="true"
                        />
                      </template>
                      更多
                    </Button>
                  </div>
                  <div
                    v-if="
                      !compactFormActive &&
                      !field.complexGroupKey &&
                      shouldShowFormGroupTitle(field)
                    "
                    class="col-span-full mt-3 flex items-center justify-between text-sm font-semibold"
                    :class="getFormGroupTitleClass(field)"
                  >
                    <span class="vben-crud-group-title">
                      {{ field.layoutGroupTitle }}
                    </span>
                    <div
                      v-if="field.displayGroup"
                      class="vben-crud-group-actions"
                    >
                      <Checkbox
                        v-if="field.displayGroup.showSubmitCheckbox === true"
                        :checked="
                          groupSubmitChecked[field.displayGroup.key] !== false
                        "
                        :disabled="submitting"
                        :aria-label="`${field.layoutGroupTitle}提交数据`"
                        @update:checked="
                          changeGroupSubmitChecked(field, $event)
                        "
                      >
                        提交数据
                      </Checkbox>
                      <Button
                        type="link"
                        size="small"
                        v-ui-local
                        :aria-expanded="
                          isPageDisplayGroupExpanded(field.displayGroup.key)
                        "
                        @click="togglePageDisplayGroup(field.displayGroup.key)"
                      >
                        <template #icon>
                          <ChevronDown
                            class="vben-crud-toggle-icon"
                            :class="{
                              'is-expanded': isPageDisplayGroupExpanded(
                                field.displayGroup.key,
                              ),
                            }"
                            aria-hidden="true"
                          />
                        </template>
                        {{
                          getPageDisplayGroupToggleLabel(field.displayGroup.key)
                        }}
                      </Button>
                    </div>
                  </div>
                  <Form.Item
                    v-if="
                      compactFormActive ||
                      wizardActive ||
                      (isComplexGroupFieldVisible(field) &&
                        isPageDisplayGroupFieldVisible(field))
                    "
                    v-show="
                      !compactFormActive ||
                      (briefActive
                        ? briefPlan.selectedKeys.has(field.key)
                        : quickFillPlan.requiredKeys.has(field.key))
                    "
                    :data-agent-focus="agentHighlight === 'form:' + field.key"
                    :data-crud-form-field="field.key"
                    :data-sensitive="!publicField(field) || isSensitiveField(getFormFieldLabel(field)) || undefined"
                    :data-control-placeholder="getPlaceholder(field)"
                    :label="getFormFieldLabel(field)"
                    :required="
                      (field.required ||
                        (briefActive && field.briefRequired)) &&
                      isComplexGroupEnabled(field)
                    "
                    :tooltip="field.formTooltip"
                    :extra="getFormFieldHelp(field)"
                    class="mb-0 w-full"
                    :class="{
                      'vben-crud-form-item-new-row':
                        !compactFormActive && field.layoutNewRow,
                      'col-span-full': shouldFormItemSpanFullRow(field),
                      'md:col-span-2': shouldFormItemSpanTwoColumns(field),
                    }"
                    :style="
                      getFormItemStyle(
                        compactFormActive
                          ? { ...field, layoutNewRow: false }
                          : field,
                      )
                    "
                  >
                    <div
                      v-if="hasFormFieldSlot(field)"
                      :inert="isFormFieldInteractionDisabled(field)"
                    >
                      <slot
                        :name="resolveFormFieldSlotName(field)"
                        :editing-record="editingRecord"
                        :field="field"
                        :form-state="
                          isFormFieldInteractionDisabled(field)
                            ? readonly(formState)
                            : formState
                        "
                        :disabled="isFormFieldInteractionDisabled(field)"
                      ></slot>
                    </div>
                    <Input.Password
                      v-else-if="field.type === 'password'"
                      autocomplete="new-password"
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      class="w-full"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :maxlength="field.maxLength"
                      :placeholder="getPlaceholder(field)"
                    />
                    <Cascader
                      v-else-if="field.type === 'area-cascader'"
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :allow-clear="true"
                      :change-on-select="
                        !isAreaCascaderLevelRestricted(field, formState)
                      "
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :loading="optionLoadingState[field.key]"
                      :options="getFieldOptions(field, formState)"
                      :placeholder="getPlaceholder(field)"
                      class="w-full"
                      :show-search="{ filter: filterCrudLocalCascaderOption }"
                      @dropdown-visible-change="
                        (open) =>
                          handleAreaCascaderDropdownVisibleChange(
                            field,
                            open,
                            formState,
                          )
                      "
                    />
                    <UserOrgSelector
                      v-else-if="
                        field.type === 'org-tree-select' ||
                        field.type === 'user-tree-select'
                      "
                      :ref="(instance) => bindAgentSelector('form:' + field.key, instance)"
                      :key="`${field.key}:${formTenantId(field) || ''}`"
                      :model-value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:model-value="updateFormFieldInput(field, $event)"
                      :allow-clear="true"
                      class="w-full"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :multiple="Boolean(field.multiple)"
                      load-on-initial-value
                      :max-select-count="field.multiple ? 0 : 1"
                      :org-types="field.orgTypes"
                      :org-categories="field.orgCategories"
                      :user-types="field.userTypes"
                      :user-categories="field.userCategories"
                      :compress-unmatched-nodes="field.compressUnmatchedNodes"
                      :show-match-hint="field.showMatchHint"
                      :org-load-api="
                        field.type === 'org-tree-select' || formTenantId(field)
                          ? getCrudOrgLoadApi(
                              field.type === 'user-tree-select'
                                ? {
                                    ...field,
                                    loadOptions: undefined,
                                    tenantLoadOptions: undefined,
                                    options: undefined,
                                  }
                                : field,
                              formTenantId(field),
                            )
                          : undefined
                      "
                      :user-load-api="
                        field.type === 'user-tree-select'
                          ? getCrudUserLoadApi(
                              field,
                              config.apiModuleBase ?? '',
                              formTenantId(field),
                            )
                          : undefined
                      "
                      :user-search-api="
                        field.type === 'user-tree-select'
                          ? getCrudUserSearchApi(
                              field,
                              config.apiModuleBase ?? '',
                              formTenantId(field),
                            )
                          : undefined
                      "
                      :resolve-records="
                        field.type === 'user-tree-select'
                          ? getCrudUserResolveRecords(
                              field,
                              config.apiModuleBase ?? '',
                              formTenantId(field),
                            )
                          : undefined
                      "
                      :user-api-module-base="config.apiModuleBase ?? ''"
                      :placeholder="getPlaceholder(field)"
                      :selectable-types="[
                        field.type === 'user-tree-select' ? 'user' : 'org',
                      ]"
                      value-mode="id"
                    />
                    <div
                      v-else-if="isFileUploadField(field)"
                      @mouseleave="handleUploadMouseLeave(field)"
                      @mousemove="
                        handleUploadAreaMouseMove(field, $event as MouseEvent)
                      "
                    >
                      <Upload
                        :disabled="isFormFieldInteractionDisabled(field)"
                        :accept="
                          isImageUploadField(field) ? 'image/*' : undefined
                        "
                        :custom-request="
                          (options) => uploadCrudFile(field, options)
                        "
                        :file-list="getUploadFileList(field)"
                        :item-render="
                          ({ originNode, file }) =>
                            renderUploadItem(field, originNode, file)
                        "
                        :list-type="
                          isImageUploadField(field) ? 'picture-card' : 'text'
                        "
                        :max-count="getUploadMaxCount(field)"
                        :multiple="isMultiUploadField(field)"
                        @preview="handleUploadPreview"
                        @remove="(file) => removeCrudUploadFile(field, file)"
                      >
                        <Button
                          v-if="
                            !isImageUploadField(field) &&
                            shouldShowUploadTrigger(field)
                          "
                        >
                          上传{{ field.label }}
                        </Button>
                        <div
                          v-else-if="shouldShowUploadTrigger(field)"
                          class="flex h-full w-full items-center justify-center"
                        >
                          <Plus class="size-5" />
                        </div>
                      </Upload>
                    </div>
                    <JsonEditorField
                      :key="`json-${jsonEditSession}-${field.key}`"
                      @validity="handleJsonEditorValidity(field.key, $event)"
                      :inline="focusedJsonFieldKey === field.key"
                      v-else-if="
                        field.type === 'json' &&
                        !shouldUseJsonSchemaEditor(field, formState[field.key])
                      "
                      :model-value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:model-value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :modal-style="modalStyle"
                      :modal-width="modalWidth"
                      :title="field.label"
                    />
                    <JsonSchemaEditorField
                      :key="`schema-${jsonEditSession}-${field.key}`"
                      @validity="handleJsonEditorValidity(field.key, $event)"
                      v-else-if="
                        shouldUseJsonSchemaEditor(field, formState[field.key])
                      "
                      :model-value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:model-value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :inline="
                        focusedJsonFieldKey === field.key ||
                        isCrudFieldJsonSchemaInline(field)
                      "
                      @ready="handleJsonEditorReady(field.key, $event)"
                      :modal-style="modalStyle"
                      :modal-width="modalWidth"
                      :schema-source="
                        getFormJsonSchemaSource(field, formState[field.key])
                      "
                      :title="field.label"
                    />
                    <CronExpressionField
                      v-else-if="field.type === 'cron'"
                      :model-value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:model-value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :modal-style="modalStyle"
                      :modal-width="modalWidth"
                      :placeholder="getPlaceholder(field)"
                      :title="field.label"
                    />
                    <RichTextEditorField
                      v-else-if="field.type === 'html'"
                      :model-value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:model-value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                    />
                    <CodeEditorField
                      v-else-if="field.type === 'code' || field.type === 'css'"
                      :model-value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:model-value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :language="getCodeEditorLanguage(field)"
                      :modal-style="modalStyle"
                      :modal-width="modalWidth"
                      :title="field.label"
                    />
                    <Input.TextArea
                      v-else-if="
                        field.type === 'textarea' ||
                        field.type === 'string-array'
                      "
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :auto-size="{ minRows: 3, maxRows: 8 }"
                      class="w-full"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :maxlength="field.maxLength"
                      :placeholder="getPlaceholder(field)"
                    />
                    <DatePicker
                      :disabled="isFormFieldInteractionDisabled(field)"
                      v-else-if="
                        field.type === 'datetime' || field.type === 'date'
                      "
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      class="w-full"
                      :placeholder="getPlaceholder(field)"
                      :show-time="field.type === 'datetime'"
                      :value-format="
                        field.type === 'datetime'
                          ? 'YYYY-MM-DDTHH:mm:ss'
                          : 'YYYY-MM-DD'
                      "
                    />
                    <TimePicker
                      :disabled="isFormFieldInteractionDisabled(field)"
                      v-else-if="field.type === 'time'"
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      class="w-full"
                      :placeholder="getPlaceholder(field)"
                      value-format="HH:mm:ss"
                    />
                    <InputNumber
                      :disabled="isFormFieldInteractionDisabled(field)"
                      v-else-if="field.type === 'number'"
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      class="w-full"
                      :placeholder="getPlaceholder(field)"
                    />
                    <Checkbox.Group
                      v-else-if="
                        shouldUseInlineChoiceOptions(
                          field,
                          editingRecord ? 'edit' : 'create',
                        ) && field.multiple
                      "
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :options="
                        getInlineChoiceOptions(
                          field,
                          editingRecord ? 'edit' : 'create',
                        )
                      "
                      class="flex flex-wrap gap-x-3 gap-y-2"
                    />
                    <Radio.Group
                      v-else-if="
                        shouldUseInlineChoiceOptions(
                          field,
                          editingRecord ? 'edit' : 'create',
                        )
                      "
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :options="
                        getInlineChoiceOptions(
                          field,
                          editingRecord ? 'edit' : 'create',
                        )
                      "
                      class="flex flex-wrap gap-2"
                      option-type="button"
                    />
                    <AutoComplete
                      :key="`${field.key}:${formTenantId(field) || ''}`"
                      v-bind="selectViewport.select"
                      v-else-if="
                        (field.type === 'select' ||
                          field.type === 'role-select') &&
                        field.allowInput &&
                        getFormValueScope(field) === undefined &&
                        !field.multiple
                      "
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :allow-clear="true"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :options="getFormFieldOptions(field)"
                      :placeholder="getPlaceholder(field)"
                      :filter-option="
                        isRemoteSearchField(field)
                          ? false
                          : filterCrudLocalSelectOption
                      "
                      :loading="optionLoadingState[field.key]"
                      class="w-full"
                      @blur="() => restoreRemoteFieldOptions(field, true)"
                      @dropdown-visible-change="
                        (open) =>
                          handleSelectDropdownVisibleChange(field, open, true)
                      "
                      @search="handleSelectSearch(field, $event)"
                    />
                    <Select
                      v-bind="selectViewport.select"
                      v-else-if="
                        field.type === 'select' || field.type === 'role-select'
                      "
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :allow-clear="true"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      :mode="field.multiple ? 'multiple' : undefined"
                      :options="getFormFieldOptions(field)"
                      :placeholder="getPlaceholder(field)"
                      :filter-option="
                        isRemoteSearchField(field)
                          ? false
                          : filterCrudLocalSelectOption
                      "
                      :loading="optionLoadingState[field.key]"
                      class="w-full"
                      show-search
                      @blur="() => restoreRemoteFieldOptions(field, true)"
                      @change="(value) => handleSelectChange(field, value)"
                      @dropdown-visible-change="
                        (open) =>
                          handleSelectDropdownVisibleChange(field, open, true)
                      "
                      @search="handleSelectSearch(field, $event)"
                    />
                    <Select
                      v-bind="selectViewport.select"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      v-else-if="field.type === 'tags'"
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :options="getFormFieldOptions(field)"
                      :placeholder="getPlaceholder(field)"
                      :filter-option="
                        isRemoteSearchField(field)
                          ? false
                          : filterCrudLocalSelectOption
                      "
                      :loading="optionLoadingState[field.key]"
                      class="w-full"
                      :mode="
                        getFormValueScope(field) === undefined
                          ? 'tags'
                          : 'multiple'
                      "
                      show-search
                      @blur="() => restoreRemoteFieldOptions(field, true)"
                      @dropdown-visible-change="
                        (open) =>
                          handleSelectDropdownVisibleChange(field, open, true)
                      "
                      @search="handleSelectSearch(field, $event)"
                    />
                    <Switch
                      :disabled="isFormFieldInteractionDisabled(field)"
                      v-else-if="field.type === 'switch'"
                      :checked="formState[field.key]"
                      @update:checked="updateFormFieldInput(field, $event)"
                      :checked-children="
                        getCrudBooleanDisplayText(field, true) || '是'
                      "
                      :un-checked-children="
                        getCrudBooleanDisplayText(field, false) || '否'
                      "
                    />
                    <Input
                      v-else
                      :aria-label="field.formTooltip ? getFormFieldLabel(field) : undefined"
                      :title="field.formTooltip"
                      :value="
                        getInteractionModelValue(
                          formState[field.key],
                          isFormFieldInteractionDisabled(field),
                        )
                      "
                      @update:value="updateFormFieldInput(field, $event)"
                      :disabled="isFormFieldInteractionDisabled(field)"
                      class="w-full"
                      :maxlength="field.maxLength"
                      :placeholder="getPlaceholder(field)"
                    />
                  </Form.Item>
                </template>
              </template>
            </CrudFormBlockTree>
            <div
              v-if="
                compactFormActive &&
                !(briefActive
                  ? briefPlan.firstOptionalKey
                  : quickFillPlan.firstOptionalKey)
              "
              class="vben-crud-quick-fill-divider"
            >
              <Button v-ui-local="!briefActive || !config.briefOnExit" type="link" @click="showCompleteForm">更多</Button>
            </div>
            <slot
              v-if="briefActive"
              name="brief-extra"
              :editing-record="editingRecord"
              :form-state="formState"
            ></slot>
          </div>
        </Form>
      </div>
      <!-- 返回时保留已填写的数据，并继续沿用原有逐步和最终校验。 -->
      <template v-if="wizardActive" #footer>
        <Button :disabled="submitting" @click="requestFormClose">取消</Button>
        <Button
          v-if="wizardStep > 0"
          :disabled="submitting"
          @click="previousWizardStep"
        >
          上一步
        </Button>
        <Button type="primary" :loading="submitting" @click="handleFormOk">
          {{ wizardStep < wizardSteps.length - 1 ? '下一步' : '保存' }}
        </Button>
      </template>
    </Modal>

    <Drawer v-if="actionResultUsesRetrievePolicy && actionResultMode==='showForm'"
      v-model:open="actionResultOpen" placement="right" :closable="false" :mask-closable="true" :keyboard="true"
      :width="drawerLayout.width"
      :body-style="{overflowY:'auto',...(detailModalWrapClass ? detailGradientBackground : {})}"
      class="crud-detail-drawer"
    >
      <template #title><div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ actionResultTitle }}</span>
        <Checkbox v-ui-local v-if="actionResultEntries.length>10" v-model:checked="actionResultHideEmptyValues">不展示空值</Checkbox>
      </div></template>
      <DetailDisplayPanel
        ref="drawerPanel"
        v-model:hide-empty-values="actionResultHideEmptyValues"
        :entries="actionResultEntries"
        :beautify="getDetailBeautifyConfig"
        :drawer-columns="drawerLayout.columns"
      />
      <template v-if="drawerHasActions" #footer>
        <div class="crud-detail-actions flex flex-wrap items-center justify-end">
          <RowButtons v-if="activeDetailSource" :record="activeDetailSource" :footer="true"/>
        </div>
      </template>
    </Drawer>
    <Modal v-else
      v-model:open="actionResultOpen"
      :body-style="detailModalBodyStyle"
      :class="detailModalWrapClass"
      :footer="null"
      :modal-render="renderDetailModal"
      :title="undefined"
      :style="[
        actionResultMode === 'showForm'
          ? {
              top: modalLength('min(6.25rem, 5vh)'),
              '--crud-shell-height': detailHeightLimit,
              maxHeight: detailHeightLimit,
              maxWidth:detailWidth,
            }
          : undefined,
        modalGradientVariables,
      ]"
      :width="
        actionResultMode === 'showForm'
          ? detailWidth
          : modalLength('45rem')
      "
      :wrap-class-name="actionResultMode==='showForm' ? ['crud-content-shell',detailModalWrapClass].filter(Boolean).join(' ') : detailModalWrapClass"
    >
      <template #title>
        <!-- 标题与详情筛选操作分别停靠在标题栏两端。 -->
        <div class="vben-crud-modal-title">
          <span>{{ actionResultTitle }}</span>
          <Checkbox
            v-if="
              actionResultMode === 'showForm' && actionResultEntries.length > 10
            "
            v-ui-local
            v-model:checked="actionResultHideEmptyValues"
          >
            不展示空值
          </Checkbox>
        </div>
      </template>
      <div
        v-if="actionResultMode === 'showQrCode'"
        class="flex flex-col items-center gap-4 py-4"
      >
        <QRCode :value="String(actionResultQrValue || '')" />
        <div
          class="text-muted-foreground max-w-full break-all text-center text-sm"
        >
          {{ actionResultQrValue }}
        </div>
      </div>
      <div
        v-else-if="actionResultMode === 'showImage' && actionResultMediaUrl"
        class="flex justify-center py-4"
      >
        <Image :src="actionResultMediaUrl" />
      </div>
      <div
        v-else-if="actionResultMode === 'showVideo' && actionResultMediaUrl"
        class="py-4"
      >
        <video class="max-h-[70vh] w-full rounded-lg bg-black" controls>
          <source :src="actionResultMediaUrl" />
        </video>
      </div>
      <div
        v-else-if="actionResultMode === 'showIFrame' && actionResultMediaUrl"
        class="py-2"
      >
        <iframe
          :src="actionResultMediaUrl"
          class="border-border h-[70vh] w-full rounded-lg border"
        ></iframe>
      </div>
      <DetailDisplayPanel
        v-else-if="
          actionResultMode === 'showForm' &&
          typeof visibleActionResultData === 'object' &&
          !Array.isArray(visibleActionResultData)
        "
        :entries="actionResultEntries"
        :beautify="getDetailBeautifyConfig"
        v-model:hide-empty-values="actionResultHideEmptyValues"
      />
      <div
        v-else
        class="bg-muted max-h-[60vh] overflow-auto rounded p-3 text-sm"
      >
        <pre>{{
          typeof visibleActionResultData === 'string'
            ? visibleActionResultData
            : JSON.stringify(visibleActionResultData, null, 2)
        }}</pre>
      </div>
    </Modal>

    <slot
      name="modals"
      :editing-record="editingRecord"
      :form-state="formState"
      :load-list="loadList"
    ></slot>

    <div
      v-if="hoveredImageUploadTarget"
      class="border-border bg-popover text-popover-foreground pointer-events-none fixed z-[9999] rounded-md border px-2 py-1 text-xs shadow"
      :style="{
        left: `${uploadPasteTipPosition.x}px`,
        top: `${uploadPasteTipPosition.y}px`,
      }"
    >
      按 Ctrl/⌘ + V 粘贴截图到这
      <span v-if="hoveredImageUploadTarget.mode === 'replace'">
        ，替换当前图片
      </span>
    </div>

    <Image
      :preview="{
        visible: uploadPreviewOpen,
        onVisibleChange: (visible: boolean) => {
          uploadPreviewOpen = visible;
        },
      }"
      :src="uploadPreviewUrl"
      class="hidden"
    />

    <PageDisplaySettingsDrawerV2
      v-if="canManagePageDisplaySettings && (pageDisplaySettingsOpen || previewRem)"
      :open="pageDisplaySettingsOpen"
      :agent-context="pageDisplayAgentContext"
      :previewing="!!previewRem"
      @preview="previewPageDisplay"
      @update:open="closePageDisplay"
      :action-candidates="actionDisplayCandidates"
      :list-operation-candidates="listOperationCandidates"
      :code="pageDisplaySettingCode"
      :menu-id="String(route.meta.pageMenuId || '')"
      :default-query-auto-search="props.config.defaultQueryAutoSearch"
      :display-base-settings="displayBaseSettings"
      :display-base-setting-code="displayBaseSettingCode"
      :display-derived="displayDerived"
      :display-settings-override="(route.meta as any).displaySettings"
      :default-keep-alive="routeDefaultKeepAlive"
      :domain-object="props.config.domainObject"
      :fields="effectiveFields"
      :sort-targets="sortTargets"
      :sort-field-prefix="props.config.sortFieldPrefix"
      :complex-groups="props.config.complexGroups"
      :form-elements="formElementRegistry.elements"
      :detail-fields="detailSettingsFields"
      :initial-scope="pageDisplayScope"
      :scope-load-version="pageDisplayScopeLoadVersion"
      :model-value="displayEditorConfig"
      :saving="pageDisplaySettingSaving"
      :setting-record="pageDisplayTitleRecord"
      :show-operation-column="hasAvailableOperationColumn"
      :script-test-context="pageDisplayScriptTestContext"
      @save="savePageDisplaySettings"
      @load="() => loadPageDisplaySettings(true, true)"
    />
  </Page>
</template>

<style>
.vben-crud-table .crud-row-opens-detail{cursor:pointer}
.crud-detail-drawer .ant-drawer-footer {
  max-height: 40%;
  overflow-y: auto;
  padding: 1rem 1.25rem;
}
.crud-detail-drawer .crud-detail-actions {
  gap: 0.75rem;
}
.crud-detail-drawer .crud-detail-actions .ant-btn {
  max-width: 100%;
  height: auto;
  min-height: 2rem;
  white-space: normal;
  overflow-wrap: anywhere;
  margin-inline: 0;
}
.crud-detail-drawer .crud-detail-actions .ant-btn-link {
  padding-inline: 0;
  border-inline-width: 0;
}
.crud-detail-drawer .ant-drawer-title{margin-inline-end:1rem}
.crud-more-popover .ant-btn {text-align:start;width:100%}

/* 标题和操作区按真实高度占位，只有正文分配剩余高度并滚动。 */
.crud-content-shell .ant-modal { padding-bottom:0; }
html .ant-modal-wrap.crud-content-shell .ant-modal-content {
  display:flex;
  flex-direction:column;
  max-height:var(--crud-shell-height);
  box-sizing:border-box;
}
html .ant-modal-wrap.crud-form-content-shell .ant-modal-body {padding-block-start:1rem}
.crud-content-shell .ant-modal-header,
.crud-content-shell .ant-modal-footer { flex:none; }
html .ant-modal-wrap.crud-content-shell .ant-modal-body { flex:1 1 auto; min-height:0; max-height:none !important; overscroll-behavior:contain; }
</style>
<style scoped>
/* 帮助入口在截图期间显示持续活动的加载条。 */
.crud-help-progress {
  position: relative;
  width: 6rem;
  height: 0.25rem;
  overflow: hidden;
  border-radius: 62.4375rem;
  background: hsl(var(--primary) / 0.15);
}
.crud-help-progress__bar {
  position: absolute;
  width: 40%;
  height: 100%;
  border-radius: inherit;
  background: hsl(var(--primary));
  animation: crud-help-progress 1.1s ease-in-out infinite;
}
@keyframes crud-help-progress {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(250%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .crud-help-progress__bar {
    animation: none;
    width: 100%;
  }
}

.vben-crud-step-layout {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
}
.vben-crud-step-layout > form {
  min-width: 0;
  flex: 1;
}
.vben-crud-step-nav {
  flex: 0 0 9.5rem;
  border-right: 1px solid hsl(var(--border));
  padding-right: 0.5rem;
}
.vben-crud-step-nav ol {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.vben-crud-step-nav li {
  position: relative;
  border-radius: 0.375rem;
  color: hsl(var(--muted-foreground));
}
.vben-crud-step-nav li > button {
  width: 100%;
  text-align: start;
  color: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0.375rem;
  border-radius: 0.375rem;
}
.vben-crud-step-nav li:not(.is-current) > button:hover {
  background: hsl(var(--primary) / 7%);
}
.vben-crud-step-nav button:focus-visible {
  outline: 0.125rem solid hsl(var(--primary));
}
.vben-crud-step-nav li:not(:last-child)::after {
  pointer-events: none;
  position: absolute;
  z-index: 1;
  top: calc(50% + 0.75rem);
  left: 1.125rem;
  --step-line-width: 2px;
  width: var(--step-line-width);
  height: calc(100% - 1.125rem);
  background: hsl(var(--border));
  content: '';
}
.vben-crud-step-nav li.is-complete::after {
  background: hsl(var(--primary) / 55%);
}
.vben-crud-step-nav li.is-current {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 10%);
  font-weight: 600;
}
.vben-crud-step-nav li.is-complete {
  color: hsl(var(--foreground));
}
.vben-crud-step-number {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 1.5rem;
  height: 1.5rem;
  border: 1px solid currentColor;
  border-radius: 50%;
  background: hsl(var(--background));
}
.is-current .vben-crud-step-number {
  color: white;
  background: hsl(var(--primary));
  border-color: hsl(var(--primary));
}
.is-complete .vben-crud-step-number {
  color: hsl(var(--primary));
}
@media (width < 48rem) {
  .vben-crud-modal-title {
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 0.5rem 0.75rem;
  }
  .vben-crud-modal-title > span:first-child {
    flex: 0 0 100%;
  }
  .vben-crud-step-layout {
    flex-direction: column;
    gap: 1rem;
  }
  .vben-crud-step-nav {
    flex: auto;
    width: 100%;
    padding-right: 0;
    border-right: 0;
  }
  .vben-crud-step-nav ol {
    flex-direction: row;
    flex-wrap: wrap;
  }
  .vben-crud-step-nav li > button {
    min-height: 2.25rem;
  }
  .vben-crud-step-nav li::after {
    display: none;
  }
}

/* 多行操作也保留行间距，避免按钮与相邻行贴在一起。 */
.vben-crud-large-actions :deep(.ant-btn-link.ant-btn-sm) {
  padding-inline: 0.375rem;
}

/* 按钮文字继承配置的截断或换行规则，尺寸直接作用在按钮上。 */
.vben-crud-configured-action :deep(.vben-crud-action-label) {
  min-width: 0;
  overflow: inherit;
  text-overflow: inherit;
  white-space: inherit;
}
.vben-crud-cell-text {
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  overflow-wrap: anywhere;
  text-overflow: ellipsis;
  white-space: normal;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
}

.vben-crud-page {
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  contain: inline-size;
}

@media (max-width: 40rem) {
  .vben-crud-page {
    width: 100%;
    max-width: 100vw;
    overflow-x: hidden;
  }
}

/* 查询面板按字段自然撑开，空间不足时整页滚动，不能压缩或裁切分页。 */
.vben-crud-page > .vben-crud-search-section {
  flex: none;
}

.vben-crud-page:not(.vben-crud-page--all-page-rows):has(> .vben-crud-search-section) {
  overflow-y: auto;
}

.vben-crud-page > .vben-crud-search-section ~ .vben-crud-list-section--fit {
  flex-shrink: 0;
}

.vben-crud-page--all-page-rows {
  height: auto;
  min-height: 100%;
  flex-shrink: 0;
}

.vben-crud-page--all-page-rows > .vben-crud-section {
  flex: none;
}

.vben-crud-page--all-page-rows :deep(.vben-crud-table) {
  flex: none;
  overflow: visible;
}

.vben-crud-list-tabs-float {
  position: absolute;
  z-index: 20;
  display: inline-flex;
  gap: 0.375rem;
  align-items: flex-start;
  max-width: calc(100% - 2rem);
  padding: 0.5rem 0.625rem;
  background: hsl(var(--primary) / 5%);
  border: 1px solid hsl(var(--primary));
  border-radius: var(--radius);
  opacity: 1;
  box-shadow: var(--shadow-sm);
  transition:
    width 0.15s ease,
    height 0.15s ease,
    border-radius 0.15s ease,
    opacity 0.15s ease;
  user-select: none;
  touch-action: none;
}

.vben-crud-list-tabs-float.is-collapsed {
  width: 0;
  height: 0;
  padding: 0 !important;
  background: transparent !important;
  border-color: transparent;
  border-width: 0;
  box-shadow: none !important;
}

.vben-crud-list-tabs-handle {
  position: absolute;
  top: -0.625rem;
  left: -0.625rem;
  display: inline-flex;
  width: 1.375rem;
  height: 1.375rem;
  padding: 0;
  align-items: center;
  justify-content: center;
  color: hsl(var(--muted-foreground));
  cursor: grab;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 624.9375rem;
  box-shadow: var(--shadow-sm);
  touch-action: none;
  user-select: none;
}

.vben-crud-list-tabs-handle:hover {
  color: hsl(var(--foreground));
}

.vben-crud-list-tabs-float.is-dragging .vben-crud-list-tabs-handle {
  cursor: grabbing;
}

.vben-crud-list-tabs {
  min-width: 0;
  max-width: 100%;
}

.vben-crud-list-tabs :deep(.ant-tabs-nav) {
  margin: 0;
}

.vben-crud-list-tabs :deep(.ant-tabs-content-holder) {
  display: none;
}

.vben-crud-list-tabs :deep(.ant-tabs-tab) {
  justify-content: center;
  min-width: 6rem;
  padding: 0.375rem 0.625rem;
  margin: 0;
}

.vben-crud-group-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  justify-content: flex-end;
}

.vben-crud-modal-title {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding-right: 2rem;
}

.vben-crud-quick-fill-divider {
  display: flex;
  grid-column: 1 / -1;
  gap: 0.75rem;
  align-items: center;
  margin-block: 0.5rem;
}

.vben-crud-quick-fill-divider::before,
.vben-crud-quick-fill-divider::after {
  flex: 1;
  height: 1px;
  content: '';
  background: hsl(var(--border));
}

.vben-crud-toggle-icon {
  display: inline-block;
  width: 1rem;
  height: 1rem;
  margin-inline-end: 0.25rem;
  vertical-align: -0.1875rem;
  transition: transform 150ms ease;
}

.vben-crud-search-actions .crud-query-toggle.ant-btn {margin-inline-start:-.5rem}
.crud-inline-fields .crud-query-reset.ant-btn {padding-inline:.25rem}
.crud-query-toggle.ant-btn {
  display:inline-flex;
  align-items:center;
  justify-content:center;
  width:2rem;
  height:2rem;
  padding:0;
}
.crud-query-toggle .vben-crud-toggle-icon{margin:0}
.vben-crud-toggle-icon.is-expanded {
  transform: rotate(180deg);
}

.vben-crud-complex-toggle :deep(.ant-btn-icon) {
  margin-inline-end: 0;
}

.vben-crud-complex-toggle .vben-crud-toggle-icon {
  margin-inline-end: 0;
}

.vben-crud-search-form :deep(.crud-query-span-two) {grid-column:span 2}
.vben-crud-search-form :deep(.crud-query-start-row) {grid-column-start:1}
.vben-crud-search-actions {
  display: flex;
  align-self: end;
  align-items: center;
  justify-content: flex-end;
  min-height: 2.25rem;
}


.vben-crud-search-form :deep(.ant-form-item-row) {
  flex-wrap: nowrap;
}

.vben-crud-search-form :deep(.ant-form-item-label) {
  flex: 0 1 auto;
  max-width: 50%;
  white-space: normal;
}

.vben-crud-search-form :deep(.ant-form-item-control) {
  flex: 1 1 0;
  min-width: 0;
}

.vben-crud-section--fullscreen {
  position: fixed;
  inset: 1rem;
  z-index: 1000;
  height: auto;
  max-height: none;
  overflow: auto;
  box-shadow: var(--shadow-lg);
}

.crud-list-frame {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  isolation: isolate;
}

.vben-crud-page--all-page-rows .crud-list-frame {
  flex: none;
}

.vben-crud-page--all-page-rows .crud-list-frame[aria-busy="true"] { min-height: 12rem; }

.crud-list-fade-leave-active { transition: opacity 150ms; }
.crud-list-fade-leave-to { opacity: 0; }

.vben-crud-table {
  /* 限制固定列、吸顶表头等内部层级，加载遮罩与表格同级。 */
  isolation: isolate;
  flex: 1;
  overflow: hidden;
  min-height: 0;
}

.vben-crud-table :deep(.ant-table-wrapper),
.vben-crud-table :deep(.ant-spin-nested-loading),
.vben-crud-table :deep(.ant-spin-container) {
  min-height: 0;
}

.vben-crud-table :deep(.ant-table) {
  min-height: 0;
  border-radius: var(--radius);
}

.vben-crud-table :deep(.ant-table-container) {
  position: relative;
  min-height: 0;
}

/* 只在慢请求显示遮罩时撑开表体，分页跟随表体下移，不超过可用高度。 */
.crud-list-frame:has(.crud-list-loading) :deep(.ant-table-body) {
  min-height: min(9rem, var(--loading-body-limit, 0px));
}

/* Ant 固定空态容器的默认负边距与紧凑单元格不匹配，会出现多余纵向滚动。 */
.crud-cursor-frame :deep(.ant-table-placeholder .ant-table-expanded-row-fixed) {
  margin-block: 0 !important;
  padding-block: 0 !important;
}

.vben-crud-table :deep(.ant-table-body) {
  overflow-y: auto !important;
}

.vben-crud-table :deep(.ant-table-column-sorters) {
  min-width: 0;
}

.vben-crud-table :deep(.ant-table-column-title) {
  min-width: 0;
  overflow: hidden;
}

.vben-crud-table :deep(.vben-crud-table-header-content) {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.25rem;
}

.vben-crud-table :deep(.vben-crud-table-header-fixed-toggle) {
  flex: none;
  width: 1.375rem;
  height: 1.375rem;
  padding: 0;
  color: hsl(var(--muted-foreground));
}

.vben-crud-table
  :deep(.vben-crud-table-header-fixed-toggle[aria-pressed='true']) {
  color: hsl(var(--primary));
}

.vben-crud-table :deep(.vben-crud-table-header-title) {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vben-crud-table :deep(.ant-pagination) {
  margin-top: 0.5rem;
  margin-bottom: 0;
}

 .column-grip {cursor:grab;touch-action:none;color:hsl(var(--muted-foreground));padding:.2rem}
.vben-crud-column-setting-row.column-dragging {
  opacity: 0.25;
  cursor: grabbing;
}
.vben-crud-column-setting-row.column-drag-preview {
  position: absolute;
  inset: 0 auto auto 0;
  z-index: 2;
  pointer-events: none;
  background: hsl(var(--card));
  box-shadow: 0 0.25rem 0.75rem hsl(var(--foreground) / 18%);
  outline: 1px solid hsl(var(--primary) / 60%);
  opacity: 0.9;
}
.vben-crud-column-setting-row.column-drop-target {
  position: relative;
  background: hsl(var(--primary) / 10%);
}
.column-drop-target::after {
  position: absolute;
  z-index: 3;
  inset: auto 0 0;
  height: 0.1875rem;
  background: hsl(var(--primary));
  content: '';
  pointer-events: none;
}
.column-drop-above::after { top: 0; bottom: auto; }
.vben-crud-page--single .vben-crud-section{--crud-list-top-gap:1.25rem;border-radius:.875rem;padding:1.25rem}
/* 行内查询上下留白共用列表顶部尺寸，避免紧贴表头。 */
.vben-crud-list-toolbar.vben-crud-list-toolbar--inline-query { flex-wrap: nowrap; margin-bottom: var(--crud-list-top-gap, .75rem); }
.vben-crud-list-toolbar--inline-query > :not(.crud-query-dock) { flex-shrink: 0; flex-wrap: nowrap; }
.vben-crud-page .vben-crud-list-section--fit {
  padding-bottom: 0.5rem;
}

.vben-crud-list-section--fit,
.vben-crud-list-section--fit .crud-list-frame,
.vben-crud-list-section--fit .vben-crud-table {
  flex: 0 1 auto;
}

.crud-query-dock {flex:1 1 20rem;min-width:0}
.crud-inline-fields {position:relative;display:flex;flex-wrap:nowrap;align-items:center;gap:.625rem}
.crud-inline-fields > :deep(.ant-form-item){flex:0 0 auto;width:max-content;max-width:100%;margin-bottom:0}
.crud-inline-fields .vben-crud-search-actions{flex:none}
.crud-inline-fields .vben-crud-search-actions > div { flex-wrap: nowrap; white-space: nowrap; }
.crud-inline-fields > :deep(.crud-query-overflow){position:absolute;visibility:hidden;pointer-events:none;inset:0 auto auto 0;max-width:none}

.vben-crud-column-setting-row {
  touch-action:none;
  user-select:none;
  cursor:grab;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  padding: 0.25rem 0;
  border-radius: var(--radius);
  transition: background-color 0.15s ease;
}

.vben-crud-column-setting-row:hover {
  background: hsl(var(--muted) / 60%);
}

.vben-crud-column-setting-row :deep(.ant-checkbox-wrapper) {
  min-width: 0;
  flex: 1;
}

.vben-crud-column-setting-row :deep(.ant-checkbox + span) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vben-crud-row-action-content {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.vben-crud-row-action-badge {
  position: absolute;
  top: -0.5rem;
  right: -0.5625rem;
  display: inline-flex;
  min-width: 0.9375rem;
  height: 0.9375rem;
  align-items: center;
  justify-content: center;
  padding: 0 0.25rem;
  color: hsl(var(--primary-foreground));
  font-size: 0.625rem;
  font-weight: 600;
  line-height: 0.9375rem;
  background: hsl(var(--primary));
  border: 1px solid hsl(var(--background));
  border-radius: 62.4375rem;
  box-shadow: 0 0.125rem 0.375rem hsl(var(--primary) / 28%);
}

.vben-crud-row-action-badges {
  display: inline-flex;
  gap: 0.125rem;
  margin-left: 0.125rem;
  transform: translateY(-0.25rem);
}

.vben-crud-row-action-badges sup {
  display: inline-flex;
  min-width: 0.75rem;
  height: 0.75rem;
  align-items: center;
  justify-content: center;
  padding: 0 0.125rem;
  color: white;
  font-size: 0.5625rem;
  font-weight: 600;
  line-height: 0.75rem;
  border-radius: 62.4375rem;
}

.vben-crud-row-action-badge--success {
  background: #22c55e;
}

.vben-crud-row-action-badge--danger {
  background: #ef4444;
}

.vben-crud-row-action-badge--menu {
  background: #3b82f6;
}

.vben-crud-row-action-badge--action {
  background: #d97706;
}

.vben-crud-row-action-badge--field {
  background: #8b5cf6;
}

:global(.vben-crud-action-log-tooltip) {
  max-width: min(26.25rem, calc(100vw - 3rem));
}

:global(.vben-crud-action-log-tooltip .ant-tooltip-inner) {
  width: min(21.25rem, calc(100vw - 3rem));
  max-height: min(40vh, 20rem);
  overflow: auto;
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
}

:global(.vben-crud-cell-tooltip) {
  max-width: min(26.25rem, calc(100vw - 3rem));
}

:global(.vben-crud-cell-tooltip .ant-tooltip-inner) {
  max-width: min(26.25rem, calc(100vw - 3rem));
  max-height: min(40vh, 20rem);
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.vben-crud-action-log-tooltip-content {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  width: 100%;
  font-size: 0.75rem;
  line-height: 1.5;
}

.vben-crud-action-log-tooltip-item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding-left: 1.125rem;
}

.vben-crud-action-log-tooltip-item:not(:last-child)::after {
  position: absolute;
  top: 0.875rem;
  bottom: -0.625rem;
  left: 0.3125rem;
  width: 1px;
  background: hsl(var(--primary) / 45%);
  content: '';
}

.vben-crud-action-log-tooltip-point {
  position: absolute;
  top: 0.25rem;
  left: 1px;
  width: 0.5625rem;
  height: 0.5625rem;
  border: 2px solid hsl(var(--primary));
  border-radius: 50%;
  background: hsl(var(--background));
}

.vben-crud-action-log-tooltip-row {
  display: grid;
  grid-template-columns: 4.25rem minmax(0, 1fr);
  gap: 0.5rem;
}

.vben-crud-action-log-tooltip-label {
  white-space: nowrap;
  opacity: 0.76;
}

.vben-crud-action-log-tooltip-value {
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.vben-crud-action-log-tooltip-transition {
  overflow-wrap: anywhere;
  color: hsl(var(--primary));
  font-weight: 600;
  white-space: pre-wrap;
}

:global(
  .vben-crud-form-modal--create .ant-modal-content,
  .vben-crud-form-modal--edit .ant-modal-content,
  .vben-crud-detail-form-modal .ant-modal-content,
  .ant-modal-content.vben-crud-form-modal--create,
  .ant-modal-content.vben-crud-form-modal--edit,
  .ant-modal-content.vben-crud-detail-form-modal
) {
  background-color: hsl(var(--background)) !important;

}

:global(.vben-crud-form-modal--create .ant-modal-content, .ant-modal-content.vben-crud-form-modal--create) { background-image: var(--surface-crudCreateForm) !important; }
:global(.vben-crud-form-modal--edit .ant-modal-content, .ant-modal-content.vben-crud-form-modal--edit) { background-image: var(--surface-crudEditForm) !important; }
:global(.vben-crud-detail-form-modal .ant-modal-content, .ant-modal-content.vben-crud-detail-form-modal) { background-image: var(--surface-crudDetailForm) !important; }

:global(
  .vben-crud-form-modal--create .ant-modal-header,
  .vben-crud-form-modal--create .ant-modal-body,
  .vben-crud-form-modal--create .ant-modal-footer,
  .vben-crud-form-modal--edit .ant-modal-header,
  .vben-crud-form-modal--edit .ant-modal-body,
  .vben-crud-form-modal--edit .ant-modal-footer,
  .vben-crud-detail-form-modal .ant-modal-header,
  .vben-crud-detail-form-modal .ant-modal-body,
  .vben-crud-detail-form-modal .ant-modal-footer,
  .ant-modal-content.vben-crud-form-modal--create .ant-modal-header,
  .ant-modal-content.vben-crud-form-modal--create .ant-modal-body,
  .ant-modal-content.vben-crud-form-modal--create .ant-modal-footer,
  .ant-modal-content.vben-crud-form-modal--edit .ant-modal-header,
  .ant-modal-content.vben-crud-form-modal--edit .ant-modal-body,
  .ant-modal-content.vben-crud-form-modal--edit .ant-modal-footer,
  .ant-modal-content.vben-crud-detail-form-modal .ant-modal-header,
  .ant-modal-content.vben-crud-detail-form-modal .ant-modal-body,
  .ant-modal-content.vben-crud-detail-form-modal .ant-modal-footer
) {
  background: transparent !important;
}

:global(.vben-crud-export-save-template-form) {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-height: 15rem;
  padding-top: 0.5rem;
}

:global(.vben-crud-export-save-template-field) {
  display: grid;
  grid-template-columns: 5.375rem minmax(0, 1fr);
  gap: 0.625rem;
  align-items: center;
}

:global(.vben-crud-export-save-template-label) {
  display: inline-flex;
  gap: 0.125rem;
  align-items: center;
  justify-content: flex-end;
  white-space: nowrap;
}

:global(.vben-crud-export-save-template-required) {
  color: hsl(var(--destructive));
}

:global(.vben-crud-export-save-template-scope) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.875rem 1.5rem;
  padding-left: 5.375rem;
}

:global(.vben-crud-export-save-template-scope-option) {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  min-width: 0;
  cursor: pointer;
}

:global(.vben-crud-export-save-template-scope-option input) {
  width: 0.875rem;
  height: 0.875rem;
  margin: 0;
  accent-color: hsl(var(--primary));
  cursor: pointer;
}

:global(.vben-crud-export-save-template-scope-option span) {
  min-width: 0;
  white-space: normal;
}

.vben-crud-form-item-new-row {
  grid-column-start: 1 !important;
}
</style>

<style scoped>
.agent-field-focus, [data-agent-focus="true"] {
  outline: 0.125rem solid hsl(var(--primary) / 65%);
  outline-offset: 0.125rem;
  border-radius: 0.25rem;
}
.vben-crud-table :deep(.agent-selected-row > td) {
  background: hsl(var(--primary) / 12%);
  box-shadow: inset 0 -0.125rem hsl(var(--primary));
}
</style>

<style scoped>
.crud-action-progress {
  position: relative;
}

.crud-action-progress::after {
  position: absolute;
  inset: auto 0 0;
  height: 0.125rem;
  content: '';
  pointer-events: none;
  background: linear-gradient(90deg, transparent, var(--ant-color-primary, #1677ff), transparent) no-repeat;
  background-size: 55% 100%;
  animation: crud-request 1s linear infinite;
}

@keyframes crud-request {
  from { background-position: -120% 0; }
  to { background-position: 220% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .crud-action-progress::after {
    background-position: center;
    animation: none;
  }
}
</style>

<style scoped>
/* 自然模式字段各占内容宽度；按钮容器吞掉余量，组内右下对齐。 */
.crud-natural-fields { display: flex; flex-wrap: wrap; align-items: flex-end; gap: .625rem; }
.crud-natural-fields > :deep(.ant-form-item) { flex: 0 1 auto; min-width: 0; margin-bottom: 0; }
.vben-crud-search-actions-space { display: flex; min-width: max-content; align-self: stretch; align-items: flex-end; justify-content: flex-end; }
.crud-natural-fields > .vben-crud-search-actions-space { flex: 1 0 auto; }
.crud-inline-fields.crud-natural-fields > .vben-crud-search-actions-space { flex: 0 0 auto; }
/* 独立面板用额外容器占满该行余量并在容器内靠右；表头行内只按按钮内容宽度，紧跟字段靠左。 */
.crud-query-actions-panel { margin-inline-start: auto; }
.crud-query-actions-panel > .vben-crud-search-actions { margin-inline-start: auto; }
.crud-query-actions-inline { flex: 0 0 auto; justify-content: flex-start; margin-inline-start: 0; }
.crud-query-actions-inline > .vben-crud-search-actions { margin-inline-start: 0; }
/* 固定列阴影 bottom:-1px 会制造一像素纵向溢出，再挤出横向滚动条。 */
.vben-crud-table :deep(.ant-table-cell-fix-left-first::after),
.vben-crud-table :deep(.ant-table-cell-fix-left-last::after),
.vben-crud-table :deep(.ant-table-cell-fix-right-first::after),
.vben-crud-table :deep(.ant-table-cell-fix-right-last::after) { bottom: 0; }
/* 空态仅去底线，滚动能力保留。默认透明避免改变滚动条占位。 */
.vben-crud-table :deep(.ant-table-placeholder > td) { border-bottom: 0 !important; }
.vben-crud-table :deep(.ant-table-container:has(.ant-table-placeholder)) { border-bottom: 0 !important; }
.vben-crud-table :deep(*::-webkit-scrollbar-thumb) { background-color: transparent; }
/* 横纵滚动条沿用全局 --admin-scroll-* 细条标准，各自只在对应方向滚动或滚动尝试期间显示。 */
.vben-crud-table.crud-table-scroll-active-x :deep(*::-webkit-scrollbar-thumb:horizontal),
.vben-crud-table.crud-table-scroll-active-y :deep(*::-webkit-scrollbar-thumb:vertical) { background-color: var(--admin-scroll-thumb); }
.vben-crud-table.crud-table-scroll-active-x :deep(*::-webkit-scrollbar-thumb:horizontal:hover),
.vben-crud-table.crud-table-scroll-active-y :deep(*::-webkit-scrollbar-thumb:vertical:hover) { background-color: var(--admin-scroll-hover); }
/* Chrome 中 scrollbar-color 非 auto 会禁用 ::-webkit-scrollbar，回退限定在无该能力的浏览器。 */
@supports not selector(::-webkit-scrollbar) {
  .vben-crud-table :deep(.ant-table-body),
  .vben-crud-table :deep(.ant-table-content) { scrollbar-width: thin; scrollbar-color: transparent transparent; }
  .vben-crud-table:is(.crud-table-scroll-active-x, .crud-table-scroll-active-y) :deep(.ant-table-body),
  .vben-crud-table:is(.crud-table-scroll-active-x, .crud-table-scroll-active-y) :deep(.ant-table-content) { scrollbar-color: var(--admin-scroll-thumb) transparent; }
  .vben-crud-table:is(.crud-table-scroll-active-x, .crud-table-scroll-active-y) :deep(.ant-table-body:hover),
  .vben-crud-table:is(.crud-table-scroll-active-x, .crud-table-scroll-active-y) :deep(.ant-table-content:hover) { scrollbar-color: var(--admin-scroll-hover) transparent; }
}
</style>
