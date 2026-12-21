<script setup lang="ts">
import type {
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type {
  ReportExternalMetadata,
  ReportDatabaseType,
} from '../../api/report-data-source-service';
import type { ReportExternalSourceProvider } from './report-external-provider';
import { computed, ref, watch } from 'vue';
import { Button, Modal, message } from 'ant-design-vue';
import { eligible, recipes, roleLabels, type Role } from './report-recipes';
import { planReport } from '../../agent-report-design';
import { externalCatalog } from './report-external-catalog';
import ReportExternalDatasetPicker from './report-external-dataset-picker.vue';
const design = defineModel<ReportPageDesign>({ required: true });
const props = defineProps<{
  catalog: ReportSourceCatalog;
  disabled?: boolean;
  contextKey: string;
  external?: boolean;
  types?: ReportDatabaseType[];
  metadata: Record<string, ReportExternalMetadata>;
  provider?: ReportExternalSourceProvider;
  queueMetadata?: (read: () => Promise<void>) => Promise<void>;
}>();
const emit = defineEmits<{ directory: [ReportExternalMetadata] }>();
const open = ref(false),
  picker = ref(false),
  scenario = ref<string>('集团经营'),
  root = ref('');
const year = ref(new Date().getFullYear()),
  month = ref(1);
const mapping = ref<Partial<Record<Role, string>>>({});
const metadata = ref<ReportExternalMetadata>();
const roles = computed(
  () =>
    (recipes.find((r) => r[0] === scenario.value)?.slice(1) ?? []) as Role[],
);
// 来源、身份切换后原映射失效，避免同名字段进入另一来源。
function reset() {
  open.value = false;
  picker.value = false;
  root.value = '';
  mapping.value = {};
  metadata.value = undefined;
}
watch(
  () => [
    props.contextKey,
    props.external,
    props.disabled,
    props.types?.join('|'),
  ],
  reset,
  { flush: 'sync' },
);
watch(
  [root, scenario],
  () => {
    mapping.value = {};
  },
  { flush: 'sync' },
);
const selected = computed(() => {
  const data = metadata.value;
  if (!data) return props.catalog.sources.find((s) => s.id === root.value);
  return externalCatalog(data, {
    root: root.value,
    id: 'recipe',
    fields: [],
    relations: [],
    filters: [],
    dataSourceId: data.dataSourceId,
  }).sources.find((s) => s.id === root.value);
});
function choose(data: ReportExternalMetadata, table: string) {
  if (!picker.value || props.disabled || !props.external) return;
  picker.value = false;
  metadata.value = data;
  root.value = table;
  mapping.value = {};
}
function apply() {
  if (!open.value || props.disabled || !selected.value) return;
  try {
    const data = metadata.value;
    if (data && !props.external) throw Error('外部来源已不可用');
    const recipe = JSON.stringify({
      scenario: scenario.value,
      year: year.value,
      startMonth: month.value,
      fields: mapping.value,
    });
    const current = JSON.parse(JSON.stringify(design.value));
    const { design: next } = planReport(
      {
        recipe,
        source: root.value,
        ...(data ? { connection: data.dataSourceId } : {}),
      },
      props.catalog,
      {
        name: current.title,
        definitionVersion: 1,
        optimisticLock: 0,
        reportId: 'local',
        draft: current,
      },
      {
        metadata: {
          ...props.metadata,
          ...(data ? { [data.dataSourceId]: data } : {}),
        },
        imports: [],
      },
    );
    if (data) emit('directory', data);
    design.value = next;
    reset();
  } catch (error) {
    message.warning(error instanceof Error ? error.message : '无法生成分析');
  }
}
</script>
<template>
  <Button size="small" :disabled="disabled" @click="open = true"
    >业务分析</Button
  >
  <Modal
    :open="open"
    title="业务分析"
    :width="'42rem'"
    :get-container="false"
    ok-text="添加到报表"
    cancel-text="取消"
    :ok-button-props="{
      disabled: disabled || !selected || roles.some((r) => !mapping[r]),
    }"
    @ok="apply"
    @cancel="reset"
  >
    <div class="analysis-form">
      <label
        >分析场景<select aria-label="分析场景" v-model="scenario">
          <option v-for="r in recipes" :key="r[0]">{{ r[0] }}</option>
        </select></label
      >
      <label v-if="!metadata"
        >业务对象<select aria-label="分析来源" v-model="root">
          <option value="">选择来源</option>
          <option v-for="s in catalog.sources" :key="s.id" :value="s.id">
            {{ s.title }}
          </option>
        </select></label
      >
      <div v-else>
        {{ selected?.title }}
        <button
          type="button"
          class="text-primary"
          @click="
            metadata = undefined;
            root = '';
          "
        >
          改用内置来源
        </button>
      </div>
      <Button v-if="external" @click="picker = true">选择外部表</Button>
      <label
        >起始年<input
          aria-label="起始年"
          type="number"
          min="1001"
          max="9998"
          v-model.number="year"
      /></label>
      <label
        >起始月<input
          aria-label="起始月"
          type="number"
          min="1"
          max="12"
          v-model.number="month"
      /></label>
      <p>
        {{
          scenario === '留存'
            ? '逐个列出首月客户及次月购买次数，次月有购买即为留存。'
            : '从起始月 1 日起统计十二个月。'
        }}{{
          scenario === '集团经营'
            ? '自动带入上年同期。'
            : scenario === '库存'
              ? '期初为零，按有记录月份累计。'
              : scenario === '账龄'
                ? '仅统计超过 30 天的金额。'
                : ''
        }}
      </p>
      <template v-if="selected">
        <label v-for="k in roles" :key="k"
          >{{ roleLabels[k] }}
          <select v-model="mapping[k]" :aria-label="'映射' + roleLabels[k]">
            <option disabled value="">请选择</option>
            <option
              v-for="f in selected.fields.filter((f) => eligible(k, f.type))"
              :key="f.id"
              :value="f.id"
            >
              {{ f.title }}
            </option>
          </select>
        </label>
      </template>
      <small
        >请确认金额币种和统计口径一致。添加后可继续调整字段、筛选和图表，保存前请预览真实数据。</small
      >
    </div>
  </Modal>
  <ReportExternalDatasetPicker
    v-if="external && picker"
    :open="picker"
    :allow-create="false"
    :context-key="contextKey"
    :supported-types="types || []"
    :provider="provider"
    :queue-metadata="queueMetadata"
    @cancel="picker = false"
    @select="choose"
  />
</template>
<style scoped>
.analysis-form {
  display: grid;
  gap: 0.75rem;
  max-height: 65vh;
  overflow: auto;
  padding: 0.5rem;
}
label {
  display: grid;
  grid-template-columns: 8rem minmax(0, 1fr);
  align-items: center;
}
select,
input {
  border: 1px solid hsl(var(--border));
  background: hsl(var(--background));
  border-radius: 0.375rem;
  padding: 0.375rem;
  color: inherit;
}
</style>
