<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Modal, message } from 'ant-design-vue';
import type {
  DataModelConditionDefinition as Node,
  DataModelQueryInput,
  DataModelContextVariable,
} from '../../api/data-model-service';
import type {
  ReportFormula,
  ReportSourceCatalog,
  ReportDataset,
} from '../../api/report-definition-management-service';
import { queryOperatorLabels } from './field-usage';
import { buildConditionDefinition } from '../data-model-record/condition-tree';
import type { ConditionRow } from '../report-center/report-condition-tree';
import {
  conditionRowsFromExpression,
  conditionExpressionFromRows,
  expressionPreview,
  type ExpressionCondition,
  type ExpressionVariable,
} from '../report-center/report-query-expression';
import Tree from '../report-center/report-condition-tree-editor.vue';
import Simulation from '../report-center/report-simulation.vue';
const props = defineProps<{
  inputs: DataModelQueryInput[];
  combined: boolean;
}>();
const node = defineModel<Node>({ required: true });
const env = {
  currentUserId: '当前用户',
  currentTenantId: '当前租户',
  currentOrgId: '当前组织',
  authorizedOrgIds: '当前用户可访问的组织',
};
const environment = {
  currentUserId: 'CURRENT_USER_ID',
  currentTenantId: 'CURRENT_TENANT_ID',
  currentOrgId: 'CURRENT_ORG_ID',
  authorizedOrgIds: 'AUTHORIZED_ORG_IDS',
};
function encode(n: Node): ReportFormula {
  const guard = n.enabledWhen ? { enabledWhen: n.enabledWhen } : {};
  if (n.type === 'NOT') return { ...guard, op: 'NOT', args: [encode(n.child)] };
  if ('children' in n)
    return { ...guard, op: n.type, args: n.children.map(encode) };
  return {
    ...guard,
    op: n.type,
    name: n.key,
    ...(n.type === 'VARIABLE' ? { value: n.variable } : {}),
  };
}
function decode(n: ReportFormula): Node {
  const guard = n.enabledWhen ? { enabledWhen: n.enabledWhen } : {};
  if (n.op === 'NOT')
    return { ...guard, type: 'NOT', child: decode(n.args![0]!) };
  if (n.op === 'AND' || n.op === 'OR')
    return { ...guard, type: n.op, children: n.args!.map(decode) };
  if (n.op === 'VARIABLE')
    return {
      ...guard,
      type: 'VARIABLE',
      key: n.name!,
      variable: n.value as DataModelContextVariable,
    };
  return { ...guard, type: 'PARAM', key: n.name! };
}
const rows = ref<ExpressionCondition[]>([]);
let emitted = '';
watch(
  node,
  (n) => {
    if (JSON.stringify(n) !== emitted)
      rows.value = conditionRowsFromExpression(encode(n));
  },
  { immediate: true, deep: true },
);
function changed() {
  const next = decode(conditionExpressionFromRows(rows.value));
  emitted = JSON.stringify(next);
  node.value = next;
}
const selected = ref(''),
  variable = ref<DataModelContextVariable | ''>('');
const editing = ref<ExpressionCondition>();
let cancelNew: (() => void) | undefined;
function create(): ExpressionCondition | undefined {
  const input =
    props.inputs.find(
      (i) => !rows.value.some((r) => r.condition.name === i.key),
    ) ?? props.inputs[0];
  if (!input) {
    message.warning('请先添加查询参数');
    return;
  }
  return { condition: { op: 'PARAM', name: input.key } };
}
function edit(item: ConditionRow, undo?: () => void) {
  const row = item as ExpressionCondition;
  editing.value = row;
  cancelNew = undo;
  selected.value = row.condition.name ?? '';
  variable.value = (row.condition.value ?? '') as DataModelContextVariable | '';
}
const chosen = computed(() =>
  props.inputs.find((i) => i.key === selected.value),
);
function confirm() {
  if (!chosen.value || !editing.value) return message.warning('请选择查询参数');
  if (
    variable.value &&
    (chosen.value.operator !== 'EQ' || chosen.value.type !== 'STRING')
  )
    return message.warning('用户变量需要字符串等于条件');
  editing.value.condition = variable.value
    ? { op: 'VARIABLE', name: selected.value, value: variable.value }
    : { op: 'PARAM', name: selected.value };
  editing.value = undefined;
  cancelNew = undefined;
  changed();
}
function summary(item: ConditionRow) {
  const n = (item as ExpressionCondition).condition;
  const input = props.inputs.find((i) => i.key === n.name);
  return input
    ? [
        input.field,
        queryOperatorLabels[input.operator],
        n.op === 'PARAM'
          ? input.title
          : env[n.value as DataModelContextVariable],
      ].join(' ')
    : '参数已移除，请重新选择';
}
const kind = (
  value: string,
): import('../../api/report-definition-management-service').ReportFieldType =>
  ['INTEGER', 'MONEY', 'BIG_INTEGER', 'DECIMAL'].includes(value)
    ? 'DECIMAL'
    : value === 'BOOLEAN' || value === 'DATE' || value === 'DATETIME'
      ? value
      : 'STRING';
const variables = computed<ExpressionVariable[]>(() => [
  ...props.inputs
    .filter(
      (i) =>
        !rows.value.some(
          (row) =>
            row.condition.op === 'VARIABLE' && row.condition.name === i.key,
        ),
    )
    .map((i) => ({
      page: true,
      id: i.key,
      title: i.title,
      type: kind(i.type),
    })),
  ...Object.entries(env).map(([key, title]) => ({
    id: environment[key as DataModelContextVariable],
    title,
    type: key === 'authorizedOrgIds' ? 'LIST:STRING' : 'STRING',
  })),
]);
function predicate(n: Node): ReportFormula {
  const guard = n.enabledWhen ? { enabledWhen: n.enabledWhen } : {};
  if ('children' in n)
    return { ...guard, op: n.type, args: n.children.map(predicate) };
  if (n.type === 'NOT')
    return { ...guard, op: 'NOT', args: [predicate(n.child)] };
  const field = props.inputs.find((i) => i.key === n.key);
  if (!field) throw Error('请确认查询参数');
  return {
    ...guard,
    op:
      n.type === 'VARIABLE' && n.variable === 'authorizedOrgIds'
        ? 'IN'
        : field.operator === 'GTE'
          ? 'GE'
          : field.operator === 'LTE'
            ? 'LE'
            : field.operator,
    args: [
      { op: 'FIELD', name: 'model:' + field.field },
      n.type === 'VARIABLE'
        ? { op: 'ENV', name: environment[n.variable] }
        : { op: 'PARAM', name: n.key },
    ],
  };
}
const preview = computed(() => {
  if (!props.inputs.length) return;
  try {
    const tree: Node = props.combined
      ? buildConditionDefinition(node.value, props.inputs)
      : {
          type: 'AND',
          children: props.inputs.map((i) => ({ type: 'PARAM', key: i.key })),
        };
    const fields = [
      ...new Map(
        props.inputs.map((i) => [
          i.field,
          { id: i.field, title: i.field, type: kind(i.type) },
        ]),
      ).values(),
    ];
    const catalog: ReportSourceCatalog = {
      relations: [],
      sources: [{ id: 'model', title: '当前模型', fields }],
    };
    const dataset: ReportDataset = {
      id: 'query',
      root: 'model',
      relations: [],
      filters: [],
      fields: fields.map((f) => ({
        source: 'model',
        name: f.id,
        aggregation: 'NONE',
      })),
      whereExpression: predicate(tree),
    };
    return {
      catalog,
      dataset,
      sql: expressionPreview(
        dataset.whereExpression!,
        fields.map((f) => ({ ...f, key: 'model:' + f.id, code: f.id })),
      ),
    };
  } catch {
    return;
  }
});
</script>
<template>
  <Tree
    v-if="combined"
    :rows="rows"
    :create="create"
    :activation="variables"
    :summary="summary"
    @edit="edit"
    @change="changed"
  />
  <Modal
    v-if="editing"
    open
    :get-container="false"
    :z-index="1400"
    title="配置查询条件"
    ok-text="确定"
    cancel-text="取消"
    @ok="confirm"
    @cancel="
      editing = undefined;
      cancelNew?.();
      cancelNew = undefined;
    "
  >
    <label
      >查询参数<select
        v-model="selected"
        aria-label="查询参数"
        @change="variable = ''"
      >
        <option v-for="item in inputs" :key="item.key" :value="item.key">
          {{ item.title }} · {{ queryOperatorLabels[item.operator] }}
        </option>
      </select></label
    >
    <label
      >条件值来源<select v-model="variable" aria-label="条件值来源">
        <option value="">查询时填写</option>
        <template v-if="chosen?.type === 'STRING' && chosen.operator === 'EQ'"
          ><option v-for="(title, key) in env" :key="key" :value="key">
            {{ title }}
          </option></template
        >
      </select></label
    >
  </Modal>
  <template v-if="preview"
    ><details>
      <summary>筛选 SQL 结构预览</summary>
      <pre>WHERE {{ preview.sql }}</pre>
      <p>
        只展示已配置的业务条件。实际空参数会跳过，隐藏条件、权限和固定范围由服务端另行添加。
      </p>
    </details>
    <Simulation
      :dataset="preview.dataset"
      :catalog="preview.catalog"
      :variables="variables"
  /></template>
</template>
<style scoped>
label {
  display: grid;
  gap: 0.5rem;
  margin-block: 0.75rem;
}
select {
  padding: 0.5rem;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
details {
  margin-block: 0.625rem;
}
</style>
