<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';
import { Alert, Button, Spin } from 'ant-design-vue';
import {
  dataModelService,
  type DataModelQueryPlan,
} from '../../api/data-model-service';
import type { ReportSourceCatalog } from '../../api/report-definition-management-service';
import { newReportDesign } from '../report-center/report-design';
import {
  removeDatasetBranch,
  reportDatasetCatalog,
  syncModelSources,
} from '../report-center/report-dataset-catalog';
import QueryEditor from '../report-center/report-query-dataset.vue';
import {
  reportQueryValidationKey,
  type QueryEditorValidation,
} from '../report-center/report-query-validation';

const props = defineProps<{ modelKey: string }>();
const plan = defineModel<DataModelQueryPlan>();
const catalog = ref<ReportSourceCatalog & { root: string }>();
const loading = ref(false),
  failed = ref(false);
const checks = new Map<symbol, QueryEditorValidation>();
provide(reportQueryValidationKey, checks);
const design = computed(() => {
  if (!plan.value) return;
  return {
    ...newReportDesign('模型查询'),
    datasets: [plan.value.dataset],
    parameters: plan.value.parameters,
  };
});
const scoped = computed(() =>
  catalog.value && plan.value
    ? reportDatasetCatalog(plan.value.dataset, catalog.value, {})
    : undefined,
);
let serial = 0;
async function load() {
  const current = ++serial;
  failed.value = false;
  loading.value = true;
  catalog.value = undefined;
  try {
    const result = await dataModelService.querySources(props.modelKey);
    if (current !== serial) return;
    if (
      !result.sources.some(
        (x) => x.id === result.root && x.modelKey === props.modelKey,
      )
    )
      throw Error('无权查看主对象');
    catalog.value = result;
    const initial: DataModelQueryPlan = plan.value ?? {
      dataset: {
        id: 'data',
        root: result.root,
        permissionModel: 'DATASET',
        fields: [],
        filters: [],
        relations: [],
      },
      parameters: [],
    };
    syncModelSources(initial.dataset, result);
    if (!plan.value) plan.value = initial;
  } catch {
    if (current === serial) failed.value = true;
  } finally {
    if (current === serial) loading.value = false;
  }
}
watch(() => props.modelKey, load, { immediate: true });
function remove(id: string) {
  if (plan.value && catalog.value) {
    removeDatasetBranch(plan.value.dataset, catalog.value, id);
    syncModelSources(plan.value.dataset, catalog.value);
  }
}
function validate() {
  if (
    !plan.value ||
    !catalog.value ||
    plan.value.dataset.root !== catalog.value.root
  )
    return '请检查当前模型与查询权限';
  const dataset = plan.value.dataset;
  if (!dataset.fields.length) return '请选择输出字段';
  syncModelSources(dataset, catalog.value);
  for (const check of checks.values()) {
    const error = check.validate();
    if (error) return error;
  }
}
defineExpose({ validate });
</script>
<template>
  <section class="model-query">
    <Spin v-if="loading" />
    <Alert
      v-else-if="failed"
      type="warning"
      show-icon
      message="无法读取查询目录，请检查同步状态、模型查询和维护权限。"
      ><template #action
        ><Button size="small" @click="load">重试</Button></template
      ></Alert
    >
    <template v-else-if="scoped && plan && design">
      <p>
        主对象固定为当前模型。选择关联模型和输出字段，在查询参数中定义输入。保存并同步后按接口单独授权。
      </p>
      <QueryEditor
        :dataset="plan.dataset"
        :design="design"
        :catalog="scoped"
        standalone
        model-query
        @remove-relation="remove"
      />
      <details v-if="plan.dataset.fields.length">
        <summary>接口返回字段</summary>
        <div v-for="field in plan.dataset.fields" :key="field.fieldId">
          <code>{{ field.fieldId }}</code> · {{ field.title || field.name }} ·
          {{ field.aggregation }}
        </div>
      </details>
    </template>
  </section>
</template>
<style scoped>
.model-query {
  min-width: 0;
}
.model-query p {
  color: hsl(var(--muted-foreground));
  margin-bottom: 0.625rem;
}
.model-query :deep(.query-field-row),
.model-query :deep(.query-field-head) {
  grid-template-columns: minmax(10rem, 1.5fr) minmax(8rem, 1fr) 8rem 7rem;
}
</style>
