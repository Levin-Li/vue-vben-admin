<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { Button, Modal } from 'ant-design-vue';
import { simulate } from './report-simulation-engine';
import { simulationPlan, simulationStages } from './report-simulation';
import type {
  ReportDataset,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { ExpressionVariable } from './report-query-expression';
const props = defineProps<{
  dataset: ReportDataset;
  catalog: ReportSourceCatalog;
  variables: ExpressionVariable[];
  disabled?: boolean;
}>();
const open = ref(false),
  busy = ref(false),
  sql = ref(''),
  error = ref(''),
  results = ref<{ title: string; rows: unknown[][]; sql: string }[]>([]);
const stages = computed(() => simulationStages(props.dataset));
// 关闭窗口只释放本次结果，迟到的消息不能重新打开旧草稿。
let revision = 0;
function close() {
  revision++;
  busy.value = false;
  open.value = false;
  results.value = [];
  sql.value = '';
  error.value = '';
}
watch(() => [props.dataset, props.catalog, props.variables], close, {
  deep: true,
});
onBeforeUnmount(close);
async function run(compare = false) {
  close();
  open.value = true;
  const current = revision;
  try {
    busy.value = true;
    const selected = compare ? stages.value : stages.value.slice(-1);
    for (const { title, dataset } of selected) {
      sql.value = '';
      const plan = simulationPlan(dataset, props.catalog, props.variables);
      sql.value = plan.sql;
      const rows = await simulate(plan);
      if (current !== revision) return;
      results.value.push({ title, rows, sql: plan.sql });
    }
  } catch (e) {
    if (current === revision) error.value = (e as Error).message;
  } finally {
    if (current === revision) busy.value = false;
  }
}
</script>
<template>
  <Button :disabled="disabled" @click="run()">模拟执行 SQL</Button>
  <Button v-if="stages.length > 1" :disabled="disabled" @click="run(true)"
    >分步对比（模拟数据）</Button
  >
  <!-- 与数据集使用同一弹窗容器，防止应用缩放层遮住结果。 -->
  <Modal
    v-if="open"
    :get-container="false"
    :open="open"
    title="SQL 模拟 · 本地虚构数据"
    width="56rem"
    :footer="null"
    :z-index="1400"
    @cancel="close"
  >
    <p v-if="busy">正在本地执行…</p>
    <p v-else-if="error" role="alert" class="text-destructive">{{ error }}</p>
    <p v-if="!busy && !error">
      各阶段使用同一组虚构输入，最多显示 10 条。真实数据请预览已保存的草稿。
    </p>
    <section v-for="result in results" :key="result.title">
      <strong>{{ result.title }} · 显示 {{ result.rows.length }} 条</strong>
      <div class="overflow-auto">
        <table>
          <thead>
            <tr>
              <th v-for="(f, i) in dataset.fields" :key="i">
                {{
                  f.title ||
                  catalog.sources
                    .find((s) => s.id === f.source)
                    ?.fields.find((c) => c.id === f.name)?.title ||
                  f.name
                }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in result.rows" :key="i">
              <td v-for="(v, j) in row" :key="j">{{ v ?? 'NULL' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <details>
        <summary>模拟 SQL</summary>
        <pre>{{ result.sql }}</pre>
      </details>
    </section>
    <details v-if="error && sql" :open="!!error">
      <summary>模拟 SQL</summary>
      <pre>{{ sql }}</pre>
    </details>
  </Modal>
</template>
<style scoped>
table {
  margin: 1rem 0;
  width: 100%;
}
th,
td {
  padding: 0.5rem 0.75rem;
  border: 1px solid hsl(var(--border));
  text-align: left;
  white-space: nowrap;
}
th {
  background: hsl(var(--muted));
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
summary {
  cursor: pointer;
  margin-block: 0.75rem;
}
</style>
