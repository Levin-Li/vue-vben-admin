<script setup lang="ts">
import type {
  DataModelDefinition,
  DataModelOperationParameter,
  DataModelRecordScope,
} from '../../api/data-model-service';

import { computed, onMounted, ref } from 'vue';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { Alert, Button } from 'ant-design-vue';

import { useModelMetadataContext } from '../domain-data-dynamic-model/model-metadata';
import WorkflowCrudEntry from '../workflow-crud-entry.vue';
import ModelQueryRunner from './model-query-runner.vue';
import RelationSelect from './relation-select.vue';
import { clearRelated } from './relations';
import ScopeFields from './scope-fields.vue';
import { createDynamicCrudAdapter } from './standard-crud-adapter';

const props = defineProps<{ model: DataModelDefinition }>();
const metadataContext = useModelMetadataContext();
const adapter = createDynamicCrudAdapter(
  props.model,
  () => metadataContext.value,
);
const queries=computed(()=>(props.model.operations??[]).filter(op=>op.executionType==='QUERY_DATASET'&&op.available&&op.authorized&&adapter.allowed(op.code)));
const page = ref<{
  openCreate: () => Promise<void>;
  reload: () => Promise<void>;
}>();
const related = computed(() =>
  props.model.fields.filter((field) => field.relation),
);
const queryRelated = computed(() =>
  (props.model.queryInputs || []).flatMap((input) => {
    const field = related.value.find((item) => item.name === input.field);
    return field?.relation ? [{ ...input, link: field.relation }] : [];
  }),
);
function querySource(state: Record<string, unknown>) {
  return Object.fromEntries(
    (props.model.queryInputs || []).map((input) => [
      input.field,
      state[input.key],
    ]),
  );
}
function setLinked(
  state: Record<string, unknown>,
  key: string,
  value: unknown,
) {
  if (state[key] === value) return;
  state[key] = value;
  clearRelated(props.model.fields, state, key);
}
const formReferences = computed(() => {
  const candidates = [
    ...(props.model.operations || []).flatMap(
      (operation) => operation.requestParams,
    ),
    ...(adapter.form.context?.fields || []),
  ];
  return [
    ...new Map(
      candidates
        .filter((field) => field.source === 'SCOPE' && field.referenceType)
        .map((field) => [field.name, field]),
    ).values(),
  ];
});
const queryReferences = computed(() =>
  (props.model.queryInputs || []).filter((field) => field.referenceType),
);
function formReference(name: string): DataModelOperationParameter {
  return (
    adapter.form.context?.fields.find((field) => field.name === name) ||
    formReferences.value.find((field) => field.name === name)!
  );
}
function queryValue(slot: unknown, key: string): string | undefined {
  const value = queryState(slot)[key];
  return typeof value === 'string' ? value : undefined;
}
function queryState(slot: unknown): Record<string, unknown> {
  return (slot as { searchState: Record<string, unknown> }).searchState;
}
function queryReference(key: string): DataModelOperationParameter {
  const field = queryReferences.value.find((input) => input.key === key)!;
  return {
    ...field,
    name: key,
    source: 'SCOPE',
    nullable: true,
    referenceType:
      field.referenceType as DataModelOperationParameter['referenceType'],
  };
}
onMounted(() => {
  void adapter.loadQueryContext().catch((error_) => notifyApiErrorOnce(error_));
});
async function changeScope(
  name: string,
  value: string | undefined,
  state: Record<string, unknown>,
) {
  try {
    await adapter.changeScope(name, value, state);
  } catch (error_) {
    notifyApiErrorOnce(error_);
  }
}
async function openCreate(code: 'CREATE' | `CUSTOM_${string}`, source?: Record<string, unknown>) {
  adapter.chooseCreate(code,source);
  await page.value?.openCreate();
}
</script>

<template>
  <WorkflowCrudEntry
    v-if="
      model.operations?.some((operation) => adapter.allowed(operation.code))
    "
    :config="adapter.config"
    :state-business-type="`data-model:${model.key}`"
    :can-read-record="adapter.allowed('DETAIL')"
    v-slot="workflow"
  >
    <DynamicCrudPage ref="page" :config="adapter.config" embedded>
      <template v-if="workflow.supported || adapter.allowed('CREATE')" #row-actions="{ record, reload }">
        <Button v-if="adapter.allowed('CREATE')" type="link" size="small" @click="openCreate('CREATE',record)">
          复制新增
        </Button>
        <Button
          v-if="workflow.supported && workflow.canOpen(record)"
          type="link"
          size="small"
          @click="workflow.open(record, reload)"
        >
          业务流程
        </Button>
      </template>
      <template #toolbar-extra>
        <Button v-if="adapter.config.apiService?.batchCreate" @click="adapter.downloadTemplate">
          下载导入模板
        </Button>
        <ModelQueryRunner v-if="queries.length" :context="String(metadataContext)" :model-key="model.key" :operations="queries"/>
        <Button
          v-if="adapter.allowed('CREATE')"
          type="primary"
          @click="openCreate('CREATE')"
        >
          新增
        </Button>
        <Button
          v-for="operation in adapter.customCreates"
          :key="operation.code"
          @click="openCreate(operation.code as `CUSTOM_${string}`)"
        >
          {{ operation.title }}
        </Button>
      </template>
      <template
        v-for="item in related"
        :key="item.name"
        #[`form-field-${item.name}`]="{ formState, disabled }"
      >
        <RelationSelect
          :link="item.relation!"
          :refresh-version="adapter.relationRevision.value"
          :state="formState"
          :disabled="disabled"
          :value="formState[item.name]"
          @select="setLinked(formState, item.name, $event)"
        />
      </template>
      <template
        v-for="item in queryRelated"
        :key="item.key"
        #[`search-field-${item.key}`]="slot"
      >
        <RelationSelect
          query
          :link="item.link"
          :state="querySource(queryState(slot))"
          :disabled="slot.disabled"
          :value="queryState(slot)[item.key]"
          @select="queryState(slot)[item.key] = $event"
        />
      </template>
      <template
        v-for="parameter in formReferences"
        :key="parameter.name"
        #[`form-field-${parameter.name}`]="{ formState, disabled }"
      >
        <ScopeFields
          control-only
          :field="formReference(parameter.name)"
          :model-value="formState[parameter.name]"
          :options="adapter.form.context?.options || {}"
          :disabled="disabled"
          @update:model-value="changeScope(parameter.name, $event, formState)"
        />
      </template>
      <template
        v-for="input in queryReferences"
        :key="input.key"
        #[`search-field-${input.key}`]="slot"
      >
        <ScopeFields
          control-only
          :field="queryReference(input.key)"
          :option-key="input.field as keyof DataModelRecordScope"
          :model-value="queryValue(slot, input.key)"
          :options="adapter.queryContext.value?.options || {}"
          :disabled="slot.disabled"
          @update:model-value="queryState(slot)[input.key] = $event"
        />
      </template>
    </DynamicCrudPage>
  </WorkflowCrudEntry>
  <Alert v-else type="info" message="当前模型未开放操作或当前用户未获授权" />
</template>
