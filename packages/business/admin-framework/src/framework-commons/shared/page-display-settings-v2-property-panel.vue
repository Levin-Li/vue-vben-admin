<script setup lang="ts">
import type { CrudDisplaySubmitMode } from './crud-page-display';
import type {
  CrudFieldConfig,
  CrudPageDisplayActionConfig,
  CrudPageDisplayFieldConfig,
  CrudPageDisplayGroupConfig,
  CrudPageDisplayHeaderConfig,
} from './types';

import { computed, ref } from 'vue';

import {
  Button,
  Form,
  Input,
  InputNumber,
  message,
  Radio,
  Select,
  Switch,
  Tooltip,
} from 'ant-design-vue';

import CrudDefaultValueEditor from './crud-default-value-editor.vue';
import {
  getDisplaySubmitMode,
  isTenantOwnershipKey,
  normalizeWrapLines,
  setDisplaySubmitMode,
  supportsInlineChoiceOptions,
} from './crud-page-display';
import {
  isCrudSingleLineTextInputField,
  isCrudTextValueField,
} from './crud-input-normalization';
import {
  canSortCrudTableField,
  isCrudTableFieldSortable,
} from './crud-table-sort-eligibility';
import { useSelectViewport } from './select-viewport';
import { publicField } from '../app/ai-agent/crud/fields';

import { requiredSubmitModeError, isRequiredSubmitField } from './crud-required-submit';

const selectViewport = useSelectViewport();

// 第二版仅接收当前选中项；所有修改交给父级草稿，读取属性时不补写响应式对象。
const props = defineProps<{
  defaultState?: Record<string, unknown>;
  fieldOptions: Array<{ label: string; value: string }>;
  item:
    | CrudPageDisplayActionConfig
    | CrudPageDisplayFieldConfig
    | CrudPageDisplayGroupConfig
    | CrudPageDisplayHeaderConfig;
  kind: 'action' | 'field' | 'group';
  platformLocked?: boolean;
  roleLoading?: boolean;
  roleOptions: Array<{ label: string; value: string }>;
  sourceField?: CrudFieldConfig;
  sortTargets?: import('./crud-table-sort-eligibility').CrudSortTarget[];
  sortFieldPrefix?: string;
  title: string;
  view: 'create' | 'detail' | 'edit' | 'list' | 'query';
}>();
const emit = defineEmits<{
  loadRoles: [];
  patch: [value: Record<string, unknown>];
  script: [
    target:
      | 'actionValue'
      | 'actionVisibility'
      | 'fieldVisibility'
      | 'groupVisibility'
      | 'headerValue'
      | 'headerVisibility',
  ];
}>();

// 视图分支只创建一份编辑器，字段、列表列和分组仍保留各自既有配置语义。
const field = computed(() => props.item as CrudPageDisplayFieldConfig);
const column = computed(() => props.item as CrudPageDisplayHeaderConfig);
const group = computed(() => props.item as CrudPageDisplayGroupConfig);
const isColumn = computed(
  () =>
    props.kind === 'action' ||
    (props.kind === 'field' && props.view === 'list'),
);
const visibilityExpression = computed(() =>
  isColumn.value
    ? column.value.visible?.expression
    : field.value.visibility?.expression,
);
const visibilityTarget = computed(() => {
  if (props.kind === 'group') return 'groupVisibility';
  if (props.kind === 'action') return 'actionVisibility';
  return props.view === 'list' ? 'headerVisibility' : 'fieldVisibility';
});
const visibilityTooltip = computed(() => {
  if (props.kind === 'group') {
    return '编写脚本决定整个分组是否展示；不展示时组内字段不提交。';
  }
  if (props.kind === 'action') {
    return '使用当前行数据、当前用户、组织和租户设置附加显示条件；表达式失败时隐藏该操作。';
  }
  return props.view === 'list'
    ? '编写脚本决定当前列是否展示。'
    : '编写脚本决定字段是否展示。';
});
const valueTooltip = computed(() =>
  props.kind === 'action'
    ? '返回非空文本时，它会以最高优先级作为按钮名称。'
    : '编写脚本转换当前字段在每一行中的展示内容。',
);
const emptyKeys: string[] = [];

// 固定选项保持稳定引用，避免切换字段时让选择器进行无意义的深层更新。
const forceUpdateOptions = [
  { label: '跟随表单', value: 'inherit' },
  { label: '强制更新', value: 'force' },
  { label: '不强制更新', value: 'skip' },
];
const textInputSwitchOptions = [
  { label: '跟随页面默认', value: 'inherit' },
  { label: '开启', value: 'on' },
  { label: '关闭', value: 'off' },
];
const defaultInputOptions = [{ label: '默认', value: 'default' }];
const inlineInputOptions = [
  ...defaultInputOptions,
  { label: '平铺选项', value: 'inline-options' },
];
const inputOptions = computed(() =>
  props.sourceField && supportsInlineChoiceOptions(props.sourceField)
    ? inlineInputOptions
    : defaultInputOptions,
);
const overflowOptions = [
  { label: '默认', value: undefined },
  { label: '截断', value: 'ellipsis' },
  { label: '换行', value: 'wrap' },
];
const fixedPositionOptions = [
  { label: '靠左', value: 'left' },
  { label: '不固定', value: 'none' },
  { label: '靠右', value: 'right' },
];
const groupStyleOptions = [
  { label: '默认', value: 'divider' },
  { label: '卡片', value: 'card' },
  { label: '边框', value: 'border' },
];
const columnFixedPosition = computed(() => {
  if (column.value.fixed) return column.value.fixed;
  if (props.sourceField?.fixed === true) return 'left';
  return props.sourceField?.fixed === 'left' ||
    props.sourceField?.fixed === 'right'
    ? props.sourceField.fixed
    : 'none';
});
const sortTarget = computed(() => {
  const name = props.sourceField?.sortField || props.sourceField?.key;
  const prefix = props.sortFieldPrefix;
  const key =
    prefix && name?.startsWith(prefix) ? name.slice(prefix.length) : name;
  return props.sortTargets?.find((target) => target.value === key);
});
const canConfigureColumnSort = computed(
  () =>
    props.kind === 'field' &&
    props.view === 'list' &&
    (column.value.virtual
      ? Boolean(props.sortTargets?.length || column.value.sortable)
      : Boolean(
          props.sourceField &&
          canSortCrudTableField(props.sourceField, sortTarget.value),
        )),
);
const columnSortable = computed(() =>
  column.value.virtual
    ? column.value.sortable === true
    : Boolean(
        props.sourceField &&
        isCrudTableFieldSortable(
          props.sourceField,
          column.value.sortable,
          sortTarget.value,
        ),
      ),
);

const expandedRowsOptions = [
  { label: '展开所有字段', value: 'all' },
  ...Array.from({ length: 10 }, (_, index) => ({
    label: `${index + 1} 行`,
    value: index + 1,
  })),
];

// 嵌套规则通过浅复制保留其它属性，避免编辑依赖项时丢失脚本或互斥条件。
function patchProperty(key: string, value: unknown) {
  emit('patch', { [key]: value });
}

const defaultEditorKey = ref(0);
const sourceRequired = computed(() => isRequiredSubmitField(props.sourceField, props.view));
const showTextTrimSetting = computed(
  () =>
    ['query', 'create', 'edit'].includes(props.view) &&
    !!props.sourceField &&
    isCrudSingleLineTextInputField(props.sourceField),
);
const showEmptyTextAsNullSetting = computed(
  () =>
    (props.view === 'create' || props.view === 'edit') &&
    !!props.sourceField &&
    isCrudTextValueField(props.sourceField),
);
function modeError(mode: CrudDisplaySubmitMode) {
  return requiredSubmitModeError(props.sourceField, field.value, props.view, props.defaultState, mode);
}
function updateDefaultValue(value: unknown) {
  const next = { ...field.value, defaultValue: { ...field.value.defaultValue, value } };
  const error = requiredSubmitModeError(props.sourceField, next, props.view, props.defaultState);
  if (error && getDisplaySubmitMode(field.value) !== 'hidden-omit') {
    message.warning(error);
    defaultEditorKey.value++;
    return;
  }
  emit('patch', { defaultValue: { ...field.value.defaultValue, value } });
}

function updateRelation(key: 'dependsOn' | 'exclusiveWith', value: unknown) {
  emit('patch', {
    visibility: {
      ...field.value.visibility,
      [key]: { fieldKeys: value as string[] },
    },
  });
}

function updateSubmitMode(value: CrudDisplaySubmitMode) {
  const error = modeError(value);
  if (error) { message.warning(error); return; }
  const next = { ...field.value };
  setDisplaySubmitMode(next, value);
  emit('patch', {
    ...(next.tenantSubmitModeExplicit ? { tenantSubmitModeExplicit: true } : {}),
    hidden: next.hidden,
    disabled: next.disabled,
    submitWhenHidden: next.submitWhenHidden,
  });
}

function scriptLabel(expression?: string) {
  return expression?.trim() ? '编辑脚本' : '添加脚本';
}
</script>

<template>
  <section
    data-test="page-display-v2-property-panel"
    class="page-display-v2-property-panel min-w-0"
  >
    <!-- 标题始终标明当前选中对象，属性名作为识别信息不参与修改。 -->
    <header class="border-border mb-4 border-b pb-3">
      <h3 class="text-base font-medium">{{ title }}</h3>
      <div class="text-muted-foreground mt-1 break-all text-xs">
        {{ item.key }}
      </div>
    </header>

    <!-- 标签与控件左右排列，常规宽度下一行两项，复杂关系跨行呈现。 -->
    <Form
      layout="horizontal"
      label-align="left"
      :label-col="{ flex: 'none' }"
      :wrapper-col="{ flex: '1 1 0' }"
      :colon="false"
      class="page-display-v2-property-form"
      @submit.prevent
    >
      <!-- 字段别名与归属统一在左侧维护，此处只保留分组对象自身的标题。 -->
      <Form.Item v-if="kind === 'group'" label="分组标题">
        <Input
          :value="group.title"
          :placeholder="title"
          aria-label="分组标题"
          @update:value="patchProperty('title', $event)"
        />
      </Form.Item>

      <template v-if="kind === 'field' && !isColumn">
        <!-- 高频显隐控制置顶，后续默认值和展示方式仍沿用原编辑逻辑。 -->
        <Form.Item
          v-if="view !== 'detail'"
          label="展示与提交"
          class="page-display-v2-property-full-row"
        >
          <Radio.Group
            :value="getDisplaySubmitMode(field)"
            button-style="solid"
            aria-label="展示与提交"
            @update:value="updateSubmitMode"
          >
            <Radio.Button value="display-submit">
              <Tooltip title="展示控件并参与提交">
                <span>展示提交</span>
              </Tooltip>
            </Radio.Button>
            <Radio.Button value="hidden-submit" :disabled="!!modeError('hidden-submit')">
              <Tooltip :title="modeError('hidden-submit') || '不展示控件仍参与提交'">
                <span>隐藏提交</span>
              </Tooltip>
            </Radio.Button>
            <Radio.Button value="disabled-submit" :disabled="!!modeError('disabled-submit')">
              <Tooltip :title="modeError('disabled-submit') || (sourceRequired ? '接口必填字段不显示控件，仍参与提交' : '表单项可见但是不可编辑')">
                <span>置灰提交</span>
              </Tooltip>
            </Radio.Button>
            <Radio.Button value="hidden-omit" :disabled="!!modeError('hidden-omit')">
              <Tooltip :title="modeError('hidden-omit') || '不展示控件也不参与校验和提交'">
                <span>不提交</span>
              </Tooltip>
            </Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item v-else label="是否展示">
          <Switch
            :checked="!field.hidden"
            checked-children="展示"
            un-checked-children="不展示"
            aria-label="是否展示"
            @update:checked="patchProperty('hidden', !$event)"
          />
        </Form.Item>
        <Form.Item v-if="view === 'query'" label="标题展示">
          <Radio.Group
            :value="field.titleVisibility || 'default'"
            button-style="solid"
            @update:value="patchProperty('titleVisibility', $event)"
          >
            <Radio.Button value="default">默认</Radio.Button>
            <Radio.Button value="visible">展示</Radio.Button>
            <Radio.Button value="hidden">不展示</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item v-if="showTextTrimSetting" label="自动去首尾空格">
          <Select
            v-bind="selectViewport.select"
            aria-label="自动去首尾空格"
            :options="textInputSwitchOptions"
            :value="field.trimTextInput === undefined ? 'inherit' : field.trimTextInput ? 'on' : 'off'"
            @update:value="
              (value) =>
                patchProperty(
                  'trimTextInput',
                  value === 'inherit' ? undefined : value === 'on',
                )
            "
          />
        </Form.Item>
        <Form.Item v-if="showEmptyTextAsNullSetting" label="空文本按 null 提交">
          <Select
            v-bind="selectViewport.select"
            aria-label="空文本按 null 提交"
            :options="textInputSwitchOptions"
            :value="field.emptyTextAsNull === undefined ? 'inherit' : field.emptyTextAsNull ? 'on' : 'off'"
            @update:value="
              (value) =>
                patchProperty(
                  'emptyTextAsNull',
                  value === 'inherit' ? undefined : value === 'on',
                )
            "
          />
        </Form.Item>
        <template v-if="view !== 'detail'">
          <Form.Item label="占位符">
            <Input :value="field.placeholder" aria-label="占位符" placeholder="留空使用默认提示"
              @update:value="patchProperty('placeholder', $event)" />
          </Form.Item>
          <Form.Item label="范围起始占位符">
            <Input :value="field.rangeStartPlaceholder" aria-label="范围起始占位符" placeholder="范围控件生效"
              @update:value="patchProperty('rangeStartPlaceholder', $event)" />
          </Form.Item>
          <Form.Item label="范围结束占位符">
            <Input :value="field.rangeEndPlaceholder" aria-label="范围结束占位符" placeholder="范围控件生效"
              @update:value="patchProperty('rangeEndPlaceholder', $event)" />
          </Form.Item>
          <Form.Item v-if="view === 'query'" label="全部选项标题">
            <Tooltip title="填写后，使用此标题添加全部选项，即使查询表单总开关关闭也生效；留空则跟随总开关。">
              <Input :value="field.emptyQueryLabel" aria-label="全部选项标题" placeholder="留空跟随总开关"
                @update:value="patchProperty('emptyQueryLabel', $event)" />
            </Tooltip>
          </Form.Item>
        </template>
        <Form.Item label="默认值">
          <div :data-agent-exclude="sourceField && !publicField(sourceField) ? '' : undefined">
          <CrudDefaultValueEditor
            :key="defaultEditorKey"
            :value="field.defaultValue?.value"
            :field="sourceField"
            @update:value="updateDefaultValue"
          />
          </div>
        </Form.Item>
        <Form.Item v-if="view === 'edit'" label="强制更新">
          <Select v-bind="selectViewport.select" aria-label="字段强制更新" :options="forceUpdateOptions"
            :value="field.forceUpdate === undefined ? 'inherit' : field.forceUpdate ? 'force' : 'skip'"
            @update:value="patchProperty('forceUpdate', $event === 'inherit' ? undefined : $event === 'force')" />
        </Form.Item>
        <Form.Item label="展示方式">
          <Select
            v-bind="selectViewport.select"
            :value="field.inputDisplay"
            :options="inputOptions"
            aria-label="展示方式"
            @update:value="patchProperty('inputDisplay', $event)"
          />
        </Form.Item>
        <Form.Item label="依赖显示项" class="page-display-v2-property-full-row">
          <Select
            v-bind="selectViewport.select"
            :value="field.visibility?.dependsOn?.fieldKeys || emptyKeys"
            mode="multiple"
            :options="fieldOptions"
            option-filter-prop="label"
            aria-label="依赖显示项"
            @update:value="updateRelation('dependsOn', $event)"
          />
        </Form.Item>
        <Form.Item label="互斥项" class="page-display-v2-property-full-row">
          <Select
            v-bind="selectViewport.select"
            :value="field.visibility?.exclusiveWith?.fieldKeys || emptyKeys"
            mode="multiple"
            :options="fieldOptions"
            option-filter-prop="label"
            aria-label="互斥项"
            @update:value="updateRelation('exclusiveWith', $event)"
          />
        </Form.Item>
      </template>

      <!-- 列和操作共享尺寸编辑外观，数值限制仍遵循各自原有边界。 -->
      <template v-if="isColumn">
        <Form.Item label="列宽">
          <InputNumber
            :value="column.width === 'auto' ? undefined : column.width"
            :min="0.000001"
            :step="0.25"
            addon-after="rem"
            placeholder="默认"
            class="w-full"
            aria-label="列宽"
            @update:value="patchProperty('width', $event)"
          />
        </Form.Item>
        <Form.Item label="最小列宽">
          <InputNumber
            :value="column.minWidth"
            :min="0.000001"
            :step="0.25"
            addon-after="rem"
            placeholder="不限制"
            class="w-full"
            aria-label="最小列宽"
            @update:value="patchProperty('minWidth', $event)"
          />
        </Form.Item>
        <Form.Item label="最大列宽">
          <InputNumber
            :value="column.maxWidth"
            :min="0.000001"
            :step="0.25"
            addon-after="rem"
            placeholder="默认"
            class="w-full"
            aria-label="最大列宽"
            @update:value="patchProperty('maxWidth', $event)"
          />
        </Form.Item>
        <Form.Item v-if="kind === 'field'" label="标签化显示">
          <Radio.Group
            aria-label="字段标签化显示"
            button-style="solid"
            option-type="button"
            :value="column.taggingDisplay ?? sourceField?.taggingDisplay ?? 'default'"
            :options="[{ label: '默认', value: 'default' }, { label: '开启', value: 'on' }]"
            @update:value="patchProperty('taggingDisplay', $event)"
          />
        </Form.Item>
        <Form.Item label="超宽展示样式">
          <Radio.Group
            :value="column.overflowStrategy"
            :options="overflowOptions"
            button-style="solid"
            option-type="button"
            aria-label="超宽展示样式"
            @update:value="patchProperty('overflowStrategy', $event)"
          />
        </Form.Item>
        <Form.Item
          v-if="kind === 'field' && column.overflowStrategy === 'wrap'"
          label="最大行数"
        >
          <InputNumber
            aria-label="最大行数"
            :value="normalizeWrapLines(column.wrapLines)"
            :min="1"
            :max="4"
            :precision="0"
            addon-after="行"
            class="w-full"
            @update:value="patchProperty('wrapLines', normalizeWrapLines($event))"
          />
        </Form.Item>
        <Form.Item v-if="kind === 'field'" label="列固定位置">
          <Radio.Group
            :value="columnFixedPosition"
            :options="fixedPositionOptions"
            button-style="solid"
            option-type="button"
            aria-label="列固定位置"
            @update:value="patchProperty('fixed', $event)"
          />
        </Form.Item>
        <Form.Item v-if="kind === 'field'" label="是否可排序">
          <Switch
            :checked="columnSortable"
            :disabled="!canConfigureColumnSort"
            checked-children="是"
            un-checked-children="否"
            aria-label="是否可排序"
            @update:checked="patchProperty('sortable', $event === true)"
          />
        </Form.Item>
        <Form.Item v-if="kind === 'field' && column.virtual && columnSortable" label="排序字段" required>
          <Select
            aria-label="排序字段"
            placeholder="请选择真实排序字段"
            :options="sortTargets"
            :value="sortTargets?.find(target => target.value === column.sortField)?.value"
            @update:value="patchProperty('sortField', $event)"
          />
        </Form.Item>
        <Form.Item
          v-if="kind === 'action' || item.key !== '__actions'"
          label="展示值脚本"
        >
          <Tooltip :title="valueTooltip">
            <Button
              aria-label="展示值脚本"
              @click="
                emit(
                  'script',
                  kind === 'action' ? 'actionValue' : 'headerValue',
                )
              "
            >
              {{ scriptLabel(column.valueDisplay?.expression) }}
            </Button>
          </Tooltip>
        </Form.Item>
      </template>

      <!-- 分组属性与字段属性分开呈现，删除操作仍由父级统一处理字段归属。 -->
      <template v-if="kind === 'group'">
        <Form.Item label="组自动折叠行数">
          <Select
            v-bind="selectViewport.select"
            :value="group.defaultExpandedRows"
            :options="expandedRowsOptions"
            aria-label="组自动折叠行数"
            @update:value="patchProperty('defaultExpandedRows', $event)"
          />
        </Form.Item>
        <Form.Item label="分组展示样式">
          <Select
            v-bind="selectViewport.select"
            :value="group.displayStyle"
            :options="groupStyleOptions"
            aria-label="分组展示样式"
            @update:value="patchProperty('displayStyle', $event)"
          />
        </Form.Item>
        <Form.Item
          v-if="view === 'create' || view === 'edit'"
          label="显示提交勾选"
        >
          <Switch
            :checked="group.showSubmitCheckbox === true"
            aria-label="显示提交勾选"
            @update:checked="patchProperty('showSubmitCheckbox', $event)"
          />
        </Form.Item>
      </template>

      <Form.Item
        v-if="kind === 'field' && field.key !== '__actions'"
        label="仅平台用户可见"
        class="page-display-v2-property-full-row"
      >
        <Switch
          aria-label="仅平台用户可见"
          :checked="platformLocked || field.visibleForPlatformUser === true"
          :disabled="platformLocked"
          @update:checked="patchProperty('visibleForPlatformUser', $event)"
        />
        <span v-if="platformLocked" class="text-muted-foreground ml-2">系统限制，无法关闭</span>
      </Form.Item>
      <!-- 角色候选按需由父级加载，脚本工作台仅在用户点击时打开。 -->
      <Form.Item label="可见角色" class="page-display-v2-property-full-row">
        <Select
          v-bind="selectViewport.select"
          :value="item.visibleRoleCodes || emptyKeys"
          mode="multiple"
          :loading="roleLoading"
          :options="roleOptions"
          option-filter-prop="label"
          :placeholder="
            kind === 'field' &&
            isTenantOwnershipKey(field.key)
              ? '平台用户（默认）'
              : '不限制'
          "
          aria-label="可见角色"
          @update:value="patchProperty('visibleRoleCodes', $event)"
          @focus="emit('loadRoles')"
          @dropdown-visible-change="(open) => open && emit('loadRoles')"
        />
      </Form.Item>
      <Form.Item label="显示脚本">
        <Tooltip :title="visibilityTooltip">
          <Button
            aria-label="显示脚本"
            @click="emit('script', visibilityTarget)"
          >
            {{ scriptLabel(visibilityExpression) }}
          </Button>
        </Tooltip>
      </Form.Item>
    </Form>
  </section>
</template>

<style scoped>
/* 按整项固有最小宽度换行，标签不拆字；最多两项同排，放不下的项目自动占整行。 */
.page-display-v2-property-panel {
  container-type: inline-size;
}

.page-display-v2-property-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1rem;
}

.page-display-v2-property-form :deep(.ant-form-item) {
  flex: 1 1 calc(50% - 0.5rem);
  min-width: min-content;
  max-width: 100%;
}

.page-display-v2-property-form :deep(.ant-form-item-row) {
  flex-wrap: nowrap;
}

.page-display-v2-property-form :deep(.ant-form-item-control) {
  min-width: 8.75rem;
  inline-size: 0;
}

.page-display-v2-property-form :deep(.ant-form-item-label) {
  min-width: 5.25rem;
  padding-inline-end: 0.5rem;
  white-space: nowrap;
}

.page-display-v2-property-form :deep(.ant-form-item-label > label) {
  white-space: nowrap;
}

.page-display-v2-property-form :deep(.page-display-v2-property-full-row) {
  flex-basis: 100%;
  min-width: 0;
}

/* 依据右侧面板自身宽度回落，不让窄屏控件挤成无法编辑的细条。 */
@container (max-width: 30rem) {
  .page-display-v2-property-form :deep(.ant-form-item) {
    flex-basis: 100%;
    min-width: 0;
  }

  .page-display-v2-property-form :deep(.ant-form-item-control) {
    min-width: 0;
  }
}
</style>
