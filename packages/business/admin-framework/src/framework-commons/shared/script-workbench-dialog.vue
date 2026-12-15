<script lang="ts" setup>
import { Button, Input, Modal, Tag, Tooltip } from 'ant-design-vue';
import { computed, reactive, ref, watch } from 'vue';

import JavaScriptCodeEditor from './javascript-code-editor.vue';
import { evaluateJavaScriptExpression } from './javascript-expression';
import { matchesPinyinFuzzySearch } from './pinyin-fuzzy-search';

export interface ScriptWorkbenchVariable {
  defaultValue?: any;
  label?: string;
  name: string;
  type?: 'boolean' | 'json' | 'number' | 'text';
}

export interface ScriptWorkbenchVariableGroup {
  label: string;
  variables: ScriptWorkbenchVariable[];
}

const props = withDefaults(defineProps<{
  modelValue?: string;
  open?: boolean;
  testContext?: Record<string, any>;
  title?: string;
  variableGroups: ScriptWorkbenchVariableGroup[];
}>(), { modelValue: '', open: false, title: '脚本工作台' });

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'update:open': [value: boolean];
  test: [payload: { script: string; variables: Record<string, any> }];
}>();

const editor = ref<InstanceType<typeof JavaScriptCodeEditor>>();
const script = ref('');
const search = ref('');
const testValues = reactive<Record<string, string>>({});
const hasResult = ref(false);
const result = ref('');
const error = ref('');
const modalBodyStyle = {
  height: 'calc(80vh - 8.75rem)',
  overflow: 'hidden',
};
const workbenchPaneHeight = 'calc(80vh - 11.75rem)';
const sidebarPaneStyle = {
  flex: '0 0 27.5rem',
  height: workbenchPaneHeight,
  minWidth: '27.5rem',
};
const shortcutPaneStyle = {
  flex: '0 0 12%',
  height: workbenchPaneHeight,
  minWidth: '6.25rem',
};
const shortcuts = [
  ['加', '+'], ['减', '-'], ['乘', '*'], ['除', '/'], ['取余', '%'],
  ['大于', '>'], ['小于', '<'], ['大于等于', '>='], ['小于等于', '<='], ['精确等于', '==='], ['不等于', '!=='],
  ['并且', '&&'], ['或者', '||'], ['取反', '!'], ['转文本', 'String()'], ['转数字', 'Number()'], ['转布尔', 'Boolean()'],
  ['四舍五入', 'Math.round()'], ['向下取整', 'Math.floor()'], ['向上取整', 'Math.ceil()'], ['最大值', 'Math.max()'], ['最小值', 'Math.min()'],
  ['绝对值', 'Math.abs()'], ['是否数组', 'Array.isArray()'], ['包含', 'includes()'], ['开头匹配', 'startsWith()'], ['结尾匹配', 'endsWith()'],
  ['转小写', 'toLowerCase()'], ['转大写', 'toUpperCase()'], ['去空格', 'trim()'], ['长度', 'length'], ['空值合并', '??'],
] as const;
const editorPaneStyle = {
  height: `calc((${workbenchPaneHeight}) * 0.7)`,
};
const outputPaneStyle = {
  height: `calc((${workbenchPaneHeight}) * 0.3)`,
};
const variableRowStyle = {
  alignItems: 'center',
  gridTemplateColumns: 'minmax(0, 1fr) 13.75rem',
  minWidth: '32.5rem',
};

const filteredGroups = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return props.variableGroups;
  return props.variableGroups.map((group) => ({
    ...group,
    variables: group.variables.filter((variable) =>
      matchesPinyinFuzzySearch(keyword, `${variable.label || variable.name} ${variable.name}`),
    ),
  })).filter((group) => group.variables.length > 0);
});

function variableLabel(variable: ScriptWorkbenchVariable) {
  return variable.label || variable.name;
}

function insertVariable(variable: ScriptWorkbenchVariable) {
  editor.value?.insertText(variable.name);
}
function insertShortcut(value: string) { editor.value?.insertText(value); }

function getContextValue(source: Record<string, any>, path: string) {
  let value = source;
  for (const key of path.split('.')) {
    if (!value || !Object.hasOwn(value, key)) return { found: false };
    value = value[key];
  }
  return { found: true, value };
}

function stringifyTestValue(value: any) {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function resetTestValues() {
  for (const key of Object.keys(testValues)) delete testValues[key];
  const testContext = cloneTestContext();

  // 页面传入的运行时上下文优先，未提供的变量才退回组件声明的安全默认值。
  for (const group of props.variableGroups) {
    for (const variable of group.variables) {
      const contextValue = getContextValue(testContext, variable.name);
      const value = contextValue.found ? contextValue.value : variable.defaultValue;
      if (value !== undefined) testValues[variable.name] = stringifyTestValue(value);
    }
  }
}

function clearTestValues() {
  for (const variable of Object.keys(testValues)) {
    testValues[variable] = '';
  }
  hasResult.value = false;
  result.value = '';
  error.value = '';
}

function buildTestValues() {
  return Object.fromEntries(Object.entries(testValues).map(([key, value]) => {
    try { return [key, JSON.parse(value)]; } catch { return [key, value]; }
  }));
}

function cloneTestContext() {
  // 页面传入的 Pinia/Vue 响应式对象不能直接 structuredClone，先序列化为独立测试快照。
  try {
    return JSON.parse(JSON.stringify(props.testContext || {}));
  } catch {
    return {};
  }
}

function buildTestContext() {
  const context = cloneTestContext();
  for (const [path, value] of Object.entries(buildTestValues())) {
    const parts = path.split('.');
    let target = context;
    for (const part of parts.slice(0, -1)) target = target[part] ||= {};
    target[parts.at(-1)!] = value;
  }
  return context;
}

function formatTestResult(value: any) {
  if (value === '') return '""（空字符串）';
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

function runTest() {
  hasResult.value = false;
  result.value = '';
  error.value = '';
  try {
    const variables = buildTestValues();
    const value = evaluateJavaScriptExpression(script.value, buildTestContext());
    result.value = formatTestResult(value);
    hasResult.value = true;
    emit('test', { script: script.value, variables });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
}

function close() { emit('update:open', false); }
function save() { emit('update:modelValue', script.value); close(); }

watch(() => props.open, (open) => {
  if (open) { script.value = props.modelValue || ''; resetTestValues(); hasResult.value = false; result.value = ''; error.value = ''; }
}, { immediate: true });

watch(
  () => props.testContext,
  () => {
    // 数据列表异步加载或热更新时，已打开的工作台也要看到最新测试上下文。
    if (props.open) resetTestValues();
  },
  { deep: true },
);

defineExpose({
  setTestError: (value: string) => error.value = value,
  setTestResult: (value: any) => {
    result.value = formatTestResult(value);
    hasResult.value = true;
  },
});
</script>

<template>
  <Modal
    :open="open"
    :title="`${title} - 编辑`"
    :width="'92vw'"
    :style="{ top: '10vh' }"
    :body-style="modalBodyStyle"
    :mask-closable="false"
    wrap-class-name="script-workbench-dialog"
    @cancel="close"
    @ok="save"
  >
    <div class="flex h-full min-h-0 w-full gap-4">
      <aside class="flex min-h-0 flex-col rounded border border-border p-3" :style="sidebarPaneStyle">
        <div class="min-h-0 flex-1 overflow-auto">
          <Input v-model:value="search" placeholder="搜索变量" class="mb-3" />
          <section v-for="group in filteredGroups" :key="group.label" class="mb-4">
            <h4 class="mb-2 text-sm font-medium">{{ group.label }}</h4>
            <div
              v-for="variable in group.variables"
              :key="variable.name"
              class="mb-1 grid gap-2"
              :style="variableRowStyle"
            >
              <Tooltip :title="variableLabel(variable)">
                <Button
                  class="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-center gap-2 text-left"
                  @click="insertVariable(variable)"
                >
                  <span class="truncate">{{ variableLabel(variable) }}</span>
                  <Tag class="m-0 max-w-full truncate justify-self-start" :title="variable.name">{{ variable.name }}</Tag>
                </Button>
              </Tooltip>
              <Input v-model:value="testValues[variable.name]" :placeholder="variable.type === 'json' ? '输入 JSON 测试值' : '输入测试值'" />
            </div>
          </section>
        </div>
        <div class="mt-3 flex justify-end gap-2 border-t border-border pt-3">
          <Button @click="clearTestValues">清空</Button>
          <Button type="primary" @click="runTest">运行测试</Button>
        </div>
      </aside>
      <aside class="flex min-h-0 flex-col rounded border border-border p-3" :style="shortcutPaneStyle">
        <h4 class="mb-3 text-sm font-medium">快捷操作</h4>
        <div class="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-auto">
          <Tooltip v-for="[label, code] in shortcuts" :key="code" :title="`插入：${code}`">
            <Button size="small" @click="insertShortcut(code)">{{ label }}</Button>
          </Tooltip>
        </div>
      </aside>
      <section class="flex min-h-0 min-w-[16.25rem] flex-1 flex-col gap-4 overflow-hidden" :style="{ height: workbenchPaneHeight }">
        <div class="min-h-0 overflow-hidden" :style="editorPaneStyle">
          <JavaScriptCodeEditor ref="editor" v-model="script" class="h-full w-full" />
        </div>
        <section
          aria-label="运行输出控制台"
          aria-live="polite"
          class="min-h-0 overflow-auto rounded border border-border bg-muted px-3 py-2 font-mono text-sm"
          :style="outputPaneStyle"
        >
          <div v-if="!hasResult && !error" class="text-muted-foreground">运行测试后将在此显示结果或错误信息。</div>
          <pre v-if="hasResult" class="m-0 whitespace-pre-wrap text-green-600 dark:text-green-400">{{ result }}</pre>
          <pre v-if="error" class="m-0 whitespace-pre-wrap text-red-600 dark:text-red-400">{{ error }}</pre>
        </section>
      </section>
    </div>
  </Modal>
</template>

<style scoped>
:global(.script-workbench-dialog .ant-modal) {
  max-width: 92vw;
  width: min(92vw, 118.75rem) !important;
}

:global(.script-workbench-dialog .ant-modal-content) {
  display: flex;
  flex-direction: column;
  max-height: 80vh;
  overflow: hidden;
}

:global(.script-workbench-dialog .ant-modal-body) {
  flex: 1;
  min-height: 0;
}
</style>
