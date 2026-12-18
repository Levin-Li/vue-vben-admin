<script setup lang="ts">
import type { DataModelDefinition } from '../../api/data-model-service';
import { computed, ref } from 'vue';
import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Select,
  Switch,
  Table,
  Tabs,
} from 'ant-design-vue';
import { sample } from './builder';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
const props = defineProps<{ model: DataModelDefinition }>();
const tab = ref('LIST');
const uses = computed(() => props.model.operationFields);
const tabs = [
  ['LIST', '列表'],
  ['QUERY', '查询'],
  ['CREATE', '新增'],
  ['EDIT', '编辑'],
  ['DETAIL', '详情'],
];
const fields = computed(() =>
  props.model.fields.filter((field) => {
    const allowed =
      uses.value?.[
        tab.value as keyof NonNullable<DataModelDefinition['operationFields']>
      ];
    if (allowed && !allowed.includes(field.name)) return false;
    switch (tab.value) {
      case 'QUERY':
        return (
          field.queryEnabled &&
          !props.model.operationDefinitions?.find((o) => o.code === 'QUERY')
            ?.hiddenConditions?.[field.name]
        );
      case 'LIST':
        return field.listEnabled !== false;
      case 'CREATE':
        return field.createEnabled !== false;
      case 'EDIT':
        return field.editEnabled !== false;
      default:
        return field.detailEnabled !== false;
    }
  }),
);
const row = computed(() =>
  Object.fromEntries(fields.value.map((f) => [f.name, sample(f)])),
);
</script>
<template>
  <Alert
    type="info"
    show-icon
    message="以下为草稿示例，不会读取或保存业务记录。实际可见内容还取决于权限和个人显示设置。"
  />
  <Tabs v-model:active-key="tab"
    ><Tabs.TabPane v-for="[key, title] in tabs" :key="key" :tab="title"
  /></Tabs>
  <p v-if="!fields.length">这里还没有可展示的业务字段。</p>
  <Table
    v-else-if="tab === 'LIST'"
    :scroll="{ x: 'max-content' }"
    :columns="fields.map((f) => ({ title: f.title, dataIndex: f.name }))"
    :pagination="false"
    :data-source="[row]"
    :row-key="() => 'sample'"
  />
  <Descriptions v-else-if="tab === 'DETAIL'" bordered :column="2">
    <Descriptions.Item
      v-for="field in fields"
      :key="field.key"
      :label="field.title"
      >{{ row[field.name] }}</Descriptions.Item
    >
  </Descriptions>
  <Form
    v-else
    :key="tab"
    id="data-model-page-preview"
    name="dataModelPagePreview"
    data-form-id="data-model-page-preview"
    data-form-name="模型页面预览"
    layout="vertical"
    class="grid gap-x-4"
    style="
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 13.75rem), 1fr));
    "
  >
    <Form.Item
      v-for="f in fields"
      :key="f.key"
      :label="f.title"
      :required="tab !== 'QUERY' && !f.nullable"
    >
      <Select
        v-bind="selectViewport.select"
        v-if="f.relation || f.optionSource"
        :options="
          f.options?.length
            ? f.options.map((o) => ({ label: o.label, value: String(o.value) }))
            : [{ label: sample(f), value: 'sample' }]
        "
        :placeholder="'请选择' + f.title"
        :default-value="
          tab === 'EDIT'
            ? String(f.options?.[0]?.value ?? 'sample')
            : f.defaultValue == null
              ? undefined
              : String(f.defaultValue)
        "
      />
      <DatePicker
        v-else-if="f.type === 'DATE' || f.type === 'DATETIME'"
        class="w-full"
        :show-time="f.type === 'DATETIME'"
      />
      <Switch v-else-if="f.type === 'BOOLEAN'" />
      <InputNumber
        v-else-if="
          ['INTEGER', 'MONEY', 'BIG_INTEGER', 'DECIMAL'].includes(f.type)
        "
        class="w-full"
        :default-value="tab === 'EDIT' ? 12 : undefined"
      />
      <Input
        v-else
        :placeholder="'请输入' + f.title"
        :default-value="tab === 'EDIT' ? sample(f) : undefined"
      />
    </Form.Item>
  </Form>
  <Button v-if="tab !== 'DETAIL' && tab !== 'LIST'" disabled>{{
    tab === 'QUERY' ? '查询' : '保存'
  }}</Button>
</template>
