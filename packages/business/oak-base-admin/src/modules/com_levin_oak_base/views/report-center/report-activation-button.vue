<script setup lang="ts">
import { computed, ref } from 'vue';
import { Badge, Button, Modal, Tooltip, message } from 'ant-design-vue';
import type { ConditionNode, ConditionRow } from './report-condition-tree';
import {
  conditionExpressionFromRows,
  conditionRowsFromExpression,
  type ExpressionCondition,
  type ExpressionVariable,
} from './report-query-expression';
import {
  evaluateRule,
  operatorsFor,
  ruleLabels,
  ruleSize,
  ruleSummary,
} from './report-activation';
import ReportConditionTreeEditor from './report-condition-tree-editor.vue';
const props = defineProps<{
  node: Pick<ConditionNode,'enabledWhen'>;
  variables: ExpressionVariable[];
  label: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ change: [] }>();
const open = ref(false),
  conditional = ref(false),
  rows = ref<ExpressionCondition[]>([]);
const sample = ref<Record<string, string>>({});
const draft = computed(() => conditionExpressionFromRows(rows.value));
const active = computed(() => props.node.enabledWhen);
const count = computed(() => ruleSize(active.value));
const summary = (row: ConditionRow) =>
  ruleSummary((row as ExpressionCondition).condition, props.variables);
const categories = computed(() =>
  ['报表页面筛选参数', '图表独立参数', '用户环境']
    .map((label, index) => ({
      label,
      items: props.variables
        .map((v, i) => ({ v, i }))
        .filter(({ v }) => index === (v.page ? (v.local ? 1 : 0) : 2)),
    }))
    .filter((group) => group.items.length),
);
const endpoint = ref<''|'START'|'END'>('');
const dates = ref(['','']);
const withTime = ref([false,false]);
const selected = ref(0),
  op = ref('NOT_NULL'),
  input = ref('');
const editing = ref<ExpressionCondition>();
let rollback: (() => void) | undefined;
function show() {
  if (props.disabled) return;
  rows.value = conditionRowsFromExpression(
    JSON.parse(JSON.stringify(active.value ?? { op: 'AND', args: [] })),
  );
  conditional.value = !!active.value;
  sample.value = {};
  open.value = true;
}
function create(): ExpressionCondition | undefined {
  const v = categories.value[0]?.items[0]?.v;
  if (!v) {
    message.warning('请先配置请求参数或选择提供用户环境的来源');
    return;
  }
  return {
    condition: {
      op: 'NOT_NULL',
      args: [
        {
          op: v.page ? 'PARAM' : 'ENV',
          name: v.id,
          ...(v.page ? { value: v.type } : {}),
        },
      ],
    },
  };
}
function edit(row: ConditionRow, undo?: () => void) {
  const current = row as ExpressionCondition;
  const args = current.condition.args ?? [];
  selected.value = props.variables.findIndex(
    (v) => v.id === args[0]?.name && !!v.page === (args[0]?.op === 'PARAM'),
  );
  const hint=args[0]?.value;
  endpoint.value=hint?.endsWith(':START')?'START':hint?.endsWith(':END')?'END':'';
  dates.value=[args[1]?.value??'',args[2]?.value??''];
  withTime.value=dates.value.map(date=>date.includes('T'));
  op.value = current.condition.op;
  input.value = args
    .slice(1)
    .map((x) => x.value)
    .join(',');
  editing.value = current;
  rollback = undo;
}
const variable = computed(() => props.variables[selected.value]);
const comparisonType = computed(()=>{
  const type=variable.value?.type??'';
  return endpoint.value?type.replace(/_RANGE$/,''):type;
});
const dateInput = computed(()=>['DATE','DATETIME'].includes(comparisonType.value)
  && !['NOT_NULL','IS_NULL','ONE_OF','NOT_IN'].includes(op.value));
function selectEndpoint(value:''|'START'|'END'){
  endpoint.value=value;
  if(!operatorsFor(comparisonType.value).includes(op.value))op.value='NOT_NULL';
}
function resetVariable(){
  op.value='NOT_NULL';
  input.value='';
  dates.value=['',''];
  withTime.value=[false,false];
  endpoint.value='';
}
function changePrecision(index:number){
  const current=dates.value[index];
  if(current)dates.value[index]=current.slice(0,10)+(withTime.value[index]?'T00:00':'');
}
function saveItem() {
  const v = variable.value;
  if (!editing.value || !v || !operatorsFor(comparisonType.value).includes(op.value))
    return message.warning('请选择有效变量与判断方式');
  const list = ['ONE_OF', 'NOT_IN', 'BETWEEN', 'NOT_BETWEEN'].includes(
    op.value,
  );
  const values = dateInput.value
    ? dates.value.slice(0,op.value.endsWith('BETWEEN')?2:1)
    : ['IS_NULL', 'NOT_NULL'].includes(op.value)
    ? []
    : list
      ? input.value.split(/[,，]/).map((x) => x.trim())
      : [input.value];
  if (
    values.some((x) => !x.trim() || x.length > 256) ||
    values.length > 63 ||
    (op.value.endsWith('BETWEEN') && values.length !== 2)
  )
    return message.warning('请检查比较值数量和长度');
  if (
    v.type === 'BOOLEAN' &&
    values.some((x) => !['true', 'false'].includes(x))
  )
    return message.warning('布尔值请输入 true 或 false');
  const next = {
    op: op.value,
    args: [
      {
        op: v.page ? 'PARAM' : 'ENV',
        name: v.id,
        ...(v.page ? { value: v.type + (endpoint.value?':'+endpoint.value:'') } : {}),
      },
      ...values.map((value) => ({ op: 'TEXT', value })),
    ],
  };
  try {
    evaluateRule(next, props.variables);
  } catch (e) {
    return message.warning((e as Error).message);
  }
  editing.value.condition = next;
  editing.value = undefined;
  rollback = undefined;
}
const used = computed(() =>
  props.variables.filter((v) =>
    rows.value.some((row) => {
      const first = row.condition.args?.[0];
      return first?.name === v.id && !!v.page === (first?.op === 'PARAM');
    }),
  ),
);
const feedback = computed(() => {
  try {
    return evaluateRule(draft.value, props.variables, sample.value)
      ? '生效'
      : '不生效';
  } catch (e) {
    return (e as Error).message;
  }
});
function apply() {
  if (props.disabled) return;
  if (conditional.value) {
    if (!rows.value.length)
      return message.warning('请添加生效规则，或选择无条件');
    try {
      for (const row of rows.value)
        evaluateRule(row.condition, props.variables);
    } catch (e) {
      return message.warning((e as Error).message);
    }
    props.node.enabledWhen = draft.value;
  } else delete props.node.enabledWhen;
  emit('change');
  open.value = false;
}
</script>
<template>
  <Tooltip
    :title="active ? ruleSummary(active, variables) : '生效条件 · 无条件'"
    :trigger="['hover', 'focus']"
  >
    <Badge class="activation-count" :count="count" :overflow-count="Number.MAX_SAFE_INTEGER" show-zero
      :color="count ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))'">
    <Button
      type="text"
      class="activation"
      :class="{ configured: active }"
      :disabled="disabled"
      :aria-label="label + '的生效条件'" :aria-description="count + ' 条规则'"
      @click="show"
    >
      <svg
        aria-hidden="true"
        width="1rem"
        height="1rem"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
      >
        <path d="M2 5h12m4 0h4M2 12h4m4 0h12M2 19h11m4 0h5" />
        <circle cx="16" cy="5" r="2" />
        <circle cx="8" cy="12" r="2" />
        <circle cx="15" cy="19" r="2" />
      </svg>
      生效条件
    </Button>
    </Badge></Tooltip
  >
  <Modal
    v-if="open"
    :open="open"
    title="生效条件"
    width="min(48rem,96vw)"
    :style="{ top: 0, marginLeft: 'auto', marginRight: 0, paddingBottom: 0 }"
    wrap-class-name="report-activation-panel"
    :get-container="false"
    :z-index="1450"
    ok-text="确定"
    cancel-text="取消"
    @ok="apply"
    @cancel="open = false"
  >
    <p class="subject">{{ label }}</p>
    <div class="mode">
      <label
        ><input v-model="conditional" type="radio" :value="false" />
        无条件</label
      ><label
        ><input v-model="conditional" type="radio" :value="true" />
        满足规则时生效</label
      >
    </div>
    <template v-if="conditional">
      <ReportConditionTreeEditor
        :rows="rows"
        :create="create"
        :summary="summary"
        @edit="edit"
      />
      <p class="feedback">
        {{
          rows.length
            ? ruleSummary(draft, variables)
            : '点击添加，选择请求参数或用户环境。'
        }}
      </p>
      <details v-if="rows.length">
        <summary>模拟判断 · {{ feedback }}</summary>
        <p>只用于本地模拟，留空表示无值。线上身份由服务端提供。</p>
        <label
          v-for="v in used"
          :key="(v.page ? 'PARAM:' : 'ENV:') + v.id"
          class="field"
          >{{ v.title
          }}<input
            v-model="sample[(v.page ? 'PARAM:' : 'ENV:') + v.id]"
            :placeholder="v.type.endsWith('_RANGE') ? '开始/结束，例如 2027-01-01/2027-01-31' : '默认使用虚构样本'"
        /></label>
      </details>
    </template>
    <Modal
      v-if="editing"
      open
      :z-index="1500"
      :get-container="false"
      title="编辑生效规则"
      ok-text="确定"
      cancel-text="取消"
      @ok="saveItem"
      @cancel="
        editing = undefined;
        rollback?.();
        rollback = undefined;
      "
    >
      <label class="field"
        >变量<select
          v-model="selected"
          aria-label="生效变量"
          @change="resetVariable"
        >
          <optgroup
            v-for="group in categories"
            :key="group.label"
            :label="group.label"
          >
            <option v-for="{ v, i } in group.items" :key="i" :value="i">
              {{ group.label }} · {{ v.title }}
            </option>
          </optgroup>
        </select></label
      >
      <div v-if="variable?.type.endsWith('_RANGE')" class="field">
        <span>比较对象</span>
        <div class="endpoint-options" role="group" aria-label="生效规则比较对象">
          <button v-for="(text, key) in { '':'整个范围', START:'范围开始', END:'范围结束' }"
            :key="key" type="button" :aria-pressed="endpoint===key"
            @click="selectEndpoint(key)">{{text}}</button>
        </div>
        <small v-if="!endpoint">选择范围开始或结束，即可比较具体日期或时间。</small>
      </div>
      <label class="field"
        >判断方式<select v-model="op" aria-label="生效判断方式">
          <option
            v-for="key in operatorsFor(comparisonType)"
            :key="key"
            :value="key"
          >
            {{ ruleLabels[key] }}
          </option>
        </select></label
      >
      <template v-if="dateInput">
        <div v-for="i in (op.endsWith('BETWEEN')?2:1)" :key="i" class="field">
          <div class="precision">
            <span>{{op.endsWith('BETWEEN')?(i===1?'范围开始':'范围结束'):'比较值'}}</span>
            <label v-if="comparisonType==='DATETIME'">
              <input type="checkbox" v-model="withTime[i-1]" @change="changePrecision(i-1)" /> 指定时间
            </label>
          </div>
          <input v-model="dates[i-1]" :type="withTime[i-1]?'datetime-local':'date'" step="any"
            :aria-label="op.endsWith('BETWEEN')?(i===1?'生效范围开始':'生效范围结束'):'生效比较值'" />
        </div>
      </template>
      <label v-else-if="!['NOT_NULL', 'IS_NULL'].includes(op)" class="field"
        >比较值<input
          v-model="input"
          aria-label="生效比较值"
          :placeholder="
            op.endsWith('BETWEEN')
              ? '上下限以逗号分隔'
              : op.endsWith('IN') || op === 'ONE_OF'
                ? '多个值以逗号分隔'
                : '请输入比较值'
          "
      /></label>
    </Modal>
  </Modal>
</template>
<style scoped>
:global(.report-activation-panel > .ant-modal > .ant-modal-content) {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  border-radius: 0.75rem 0 0 0.75rem;
}
:global(
  .report-activation-panel > .ant-modal > .ant-modal-content > .ant-modal-body
) {
  flex: 1;
}
.activation-count { flex: none; margin: 0.375rem 0.75rem 0 0; }
.activation-count :deep(.ant-badge-count) { pointer-events: none; }
.activation {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  justify-content: center;
  color: hsl(var(--muted-foreground));
  border: none;
  background: none;
  padding: 0.375rem;
  cursor: pointer;
}
.activation.configured,
.activation:hover {
  color: hsl(var(--primary));
}
.mode {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  margin: 1rem 0;
}
.subject,
.feedback {
  overflow-wrap: anywhere;
  color: hsl(var(--muted-foreground));
}
.feedback {
  background: hsl(var(--primary) / 0.06);
  color: hsl(var(--primary));
  padding: 0.75rem;
  border-radius: 0.5rem;
}
.field {
  display: grid;
  gap: 0.5rem;
  margin-block: 0.75rem;
}
.endpoint-options {
  display: flex;
  flex-wrap: wrap;
  gap: .375rem;
}
.endpoint-options button {
  flex: 1 0 auto;
  border: 1px solid hsl(var(--border));
  border-radius: .375rem;
  background: hsl(var(--background));
  color: inherit;
  padding: .5rem .75rem;
  cursor: pointer;
}
.endpoint-options button[aria-pressed="true"] {
  color: hsl(var(--primary-foreground));
  background: hsl(var(--primary));
  border-color: hsl(var(--primary));
}
.precision {display:flex;justify-content:space-between;gap:.5rem;flex-wrap:wrap}
.field small {color:hsl(var(--muted-foreground))}
.field input:not([type="checkbox"]),
.field select {
  border: 1px solid hsl(var(--border));
  background: hsl(var(--background));
  padding: 0.5rem;
  border-radius: 0.375rem;
}
</style>
