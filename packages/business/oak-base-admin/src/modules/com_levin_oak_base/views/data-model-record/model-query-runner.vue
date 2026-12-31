<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Button, Modal, Input, Select, Table, Alert } from 'ant-design-vue';
import {
  dataModelService,
  type DataModelOperation,
} from '../../api/data-model-service';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
const selectViewport = useSelectViewport();
const props = defineProps<{
  modelKey: string;
  operations: DataModelOperation[];
  context: string;
}>();
const selected = ref<DataModelOperation>();
const inputs = computed(
  () =>
    selected.value?.requestParams.filter((p) =>
      p.wirePath?.startsWith('queryValues.'),
    ) ?? [],
);
const columns = computed(
  () =>
    selected.value?.responseParams
      .filter((p) => p.wirePath?.startsWith('items[].'))
      .map((p) => ({ title: p.title, dataIndex: p.name, key: p.name })) ?? [],
);
const values = ref<Record<string, string>>({}),
  rows = ref<Record<string, string | null>[]>([]);
const page = ref(1),
  total = ref(0),
  busy = ref(false),
  error = ref('');
let version = 0;
const keys = new WeakMap<object, number>();
function rowIdentity(row: object) {
  return keys.get(row)!;
}
function close() {
  version++;
  busy.value = false;
  selected.value = undefined;
  values.value = {};
  rows.value = [];
  page.value = 1;
  total.value = 0;
  error.value = '';
}
watch(() => [props.context, props.modelKey, props.operations], close, {
  flush: 'sync',
});
function open(item: DataModelOperation) {
  close();
  selected.value = item;
}
async function run(index = 1) {
  if (!selected.value || busy.value) return;
  const current = ++version;
  busy.value = true;
  error.value = '';
  rows.value = [];
  try {
    const data = await dataModelService.queryOperation(
      props.modelKey,
      selected.value.code,
      { ...values.value },
      index - 1,
      20,
    );
    if (current !== version) return;
    rows.value = data.items;
    rows.value.forEach((row, i) => keys.set(row, i));
    total.value = data.total;
    page.value = index;
  } catch {
    if (current === version) {
      total.value = 0;
      error.value = '查询失败，请检查参数、授权和接口同步状态。';
    }
  } finally {
    if (current === version) busy.value = false;
  }
}
</script>
<template>
  <Button v-for="item in operations" :key="item.code" @click="open(item)">{{
    item.title
  }}</Button>
  <Modal
    v-if="selected"
    open
    :title="selected.title"
    :footer="null"
    :width="designModalWidth('64rem')"
    @cancel="close"
  >
    <form class="query-controls" @submit.prevent="run()">
      <label v-for="param in inputs" :key="param.name"
        >{{ param.title }}{{ param.nullable ? '' : ' *' }}
        <Select
          v-if="param.type === 'BOOLEAN'"
          v-bind="selectViewport.select"
          v-model:value="values[param.name]"
          allow-clear
          :options="[
            { label: '是', value: 'true' },
            { label: '否', value: 'false' },
          ]"
        />
        <Input
          v-else
          v-model:value="values[param.name]"
          :required="!param.nullable"
          :maxlength="256"
          :placeholder="
            param.type.includes('RANGE')
              ? '开始/结束'
              : param.type === 'DATE'
                ? 'YYYY-MM-DD'
                : param.type === 'DATETIME'
                  ? 'YYYY-MM-DDTHH:mm:ss'
                  : param.name
          "
        />
      </label>
      <Button type="primary" html-type="submit" :loading="busy">查询</Button>
    </form>
    <Alert v-if="error" type="warning" :message="error" />
    <Table
      :columns="columns"
      :data-source="rows"
      :loading="busy"
      :row-key="rowIdentity"
      :scroll="{ x: 'max-content' }"
      :pagination="{
        current: page,
        pageSize: 20,
        total,
        showSizeChanger: false,
      }"
      @change="(p) => run(p.current)"
    />
  </Modal>
</template>
<style scoped>
.query-controls {
  display: flex;
  align-items: end;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}
.query-controls label {
  display: grid;
  gap: 0.25rem;
  width: 13rem;
  max-width: 100%;
}
</style>
