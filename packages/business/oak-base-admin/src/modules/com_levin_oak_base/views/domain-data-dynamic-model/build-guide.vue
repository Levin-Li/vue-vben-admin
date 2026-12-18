<script setup lang="ts">
import type {
  DataModelDefinition,
  DataModelScopeKind,
} from '../../api/data-model-service';
import { ref, computed, onMounted, watch } from 'vue';
import {
  Steps,
  Alert,
  Form,
  Input,
  Select,
  Button,
  Spin,
} from 'ant-design-vue';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { dataModelService } from '../../api/data-model-service';
import { copyStructure, newModelKey, templateFields } from './builder';
import PagePreview from './page-preview.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{
  scopes: { label: string; value: DataModelScopeKind }[];
  source?: DataModelDefinition;
  resume?: boolean;
  canPublish: boolean;
  canMenu: boolean;
  canConfigure: boolean;
  revision: number;
}>();
const emit = defineEmits<{
  fields: [model: DataModelDefinition];
  operations: [model: DataModelDefinition];
  sync: [model: DataModelDefinition];
  menu: [model: DataModelDefinition];
  saved: [];
  close: [];
}>();
const name = ref(props.source ? props.source.name + '副本' : '');
const key = ref(newModelKey());
const title = ref('');
const selected = ref<DataModelScopeKind>();
const step = ref(0);
const busy = ref(false);
const problem = ref('');
const template = ref(props.source ? 'copy' : 'purchase');
const model = ref<DataModelDefinition>();
const source = ref<DataModelDefinition>();
const templateLabel = computed(
  () =>
    ({
      purchase: '采购申请',
      asset: '资产登记',
      copy: '复制字段',
      blank: '空白表单',
    })[template.value] || '',
);
const current = computed(
  () =>
    model.value &&
    model.value.syncedVersion === model.value.version &&
    !!model.value.syncedVersion,
);
const templates = [
  { label: '采购申请', value: 'purchase' },
  { label: '资产登记', value: 'asset' },
  { label: '空白表单', value: 'blank' },
];
function choose(value: string) {
  template.value = value;
  name.value = templateLabel.value === '空白表单' ? '' : templateLabel.value;
}
async function refresh() {
  if (!model.value) return;
  const id = model.value.key;
  busy.value = true;
  try {
    model.value = await dataModelService.getDefinition(id);
    problem.value = '';
  } catch (e) {
    problem.value = '读取失败，请重新打开';
    notifyApiErrorOnce(e);
  } finally {
    busy.value = false;
  }
}

watch(() => props.revision, refresh);
onMounted(async () => {
  if (!props.source) {
    choose('purchase');
    return;
  }
  busy.value = true;
  try {
    const original = await dataModelService.getDefinition(props.source.key);
    if (props.resume) {
      model.value = original;
      step.value = current.value ? 4 : 1;
    } else source.value = original;
  } catch (e) {
    problem.value = '读取原对象失败，请重新打开';
    notifyApiErrorOnce(e);
  } finally {
    busy.value = false;
  }
});
async function create() {
  if (
    !selected.value ||
    !name.value.trim() ||
    !/^[a-z][a-z0-9_]{0,47}$/.test(key.value)
  ) {
    problem.value = '请填写名称、归属范围，并检查编号';
    return;
  }
  if (props.source && !source.value) return;
  busy.value = true;
  problem.value = '';
  try {
    const structure = source.value
      ? copyStructure(source.value)
      : { fields: templateFields(template.value), permissionGroups: [] };
    model.value = await dataModelService.save({
      key: key.value,
      name: name.value.trim(),
      title: title.value.trim() || name.value.trim(),
      scopeKind: selected.value,
    });
    step.value = 1;
    if (structure.fields.length)
      model.value = await dataModelService.saveFields({
        key: key.value,
        expectedVersion: model.value.version!,
        ...structure,
        includeNewFields: true,
      });
  } catch (e) {
    problem.value = model.value
      ? '基础信息已保存，字段未保存。请检查字段后再继续。'
      : '请检查归属范围和编号后重试';
    notifyApiErrorOnce(e);
  } finally {
    busy.value = false;
    if (model.value) emit('saved');
  }
}
</script>
<template>
  <Steps
    size="small"
    :current="step"
    :items="
      ['基本信息', '字段设置', '查询设置', '页面预览', '发布使用'].map(
        (title) => ({ title }),
      )
    "
  />
  <Alert class="my-3" v-if="problem" type="warning" :message="problem" />
  <Spin :spinning="busy">
    <Form
      v-if="step === 0"
      id="data-model-build-guide"
      name="dataModelBuildGuide"
      data-form-id="data-model-build-guide"
      data-form-name="创建模型向导"
      class="mt-5"
      layout="vertical"
    >
      <Alert
        v-if="source"
        type="info"
        message="仅复制字段和分组结构。记录、角色授权、操作和隐藏条件不会复制，请在发布前重新核对。"
      />
      <Form.Item v-else label="从哪里开始"
        ><Select
          v-bind="selectViewport.select"
          :value="template"
          :options="templates"
          @change="(v) => choose(String(v))"
      /></Form.Item>
      <Form.Item label="名称" required
        ><Input
          v-model:value="name"
          placeholder="例如采购申请"
          :maxlength="128"
      /></Form.Item>
      <Form.Item label="归属范围" required
        ><Select
          v-bind="selectViewport.select"
          v-model:value="selected"
          :options="scopes"
          placeholder="请选择谁可以使用这份定义"
      /></Form.Item>
      <Form.Item label="菜单名称"
        ><Input
          v-model:value="title"
          :maxlength="128"
          :placeholder="name || '默认使用上面的名称'"
      /></Form.Item>
      <details>
        <summary class="cursor-pointer">高级设置（自动编号）</summary>
        <Input v-model:value="key" :maxlength="48" />
        <p>
          编号须以小写字母开头，可包含小写字母、数字和下划线。保存后不可改。
        </p>
      </details>
    </Form>
    <div v-if="model" class="my-4">
      <h3 class="mb-3">{{ model.title }}</h3>
      <template v-if="step === 1">
        <p>
          {{
            model.fields.length
              ? model.fields.map((f) => f.title).join('、')
              : '请先添加业务字段'
          }}
        </p>
        <Button class="my-3" @click="emit('fields', model)">设置字段</Button>
      </template>
      <template v-if="step === 2">
        <p>
          可查询的内容：{{
            model.fields
              .filter((f) => f.queryEnabled)
              .map((f) => f.title)
              .join('、') || '暂未设置'
          }}
        </p>
        <p class="my-2">
          通常按填写的条件一起查找即可。需要分组筛选或只查本人、本部门的数据时，打开操作设置，选择查询记录。
        </p>
        <Button v-if="canConfigure" @click="emit('operations', model)"
          >设置查询和操作</Button
        >
      </template>
      <PagePreview v-if="step === 3" :model="model" />
      <template v-if="step === 4">
        <Alert
          type="info"
          :message="
            current
              ? '当前设置已生效，请将页面添加到菜单并分配权限。'
              : '先检查变更，确认生效后才能添加菜单。'
          "
        />
        <Button
          class="my-3"
          v-if="!current && canPublish"
          type="primary"
          @click="emit('sync', model)"
          >检查变更</Button
        >
        <Button
          class="my-3"
          v-if="current && canMenu"
          :disabled="!model.enabled"
          type="primary"
          @click="emit('menu', model)"
          >添加到菜单</Button
        >
        <p v-if="!model.enabled">请先在列表中启用模型。</p>
        <p v-if="current">
          添加菜单后即可选择角色并分配权限。已有菜单可以再次打开此步骤。
        </p>
      </template>
    </div>
  </Spin>
  <div class="mt-4 flex justify-end gap-2">
    <Button :disabled="busy" @click="emit('close')">{{
      model ? '退出引导' : '取消'
    }}</Button>
    <Button v-if="step > 1" :disabled="busy" @click="step--">上一步</Button>
    <Button v-if="step === 0" :loading="busy" type="primary" @click="create"
      >保存并继续</Button
    >
    <Button
      v-if="step > 0 && step < 4"
      :disabled="busy || !model?.fields.length"
      type="primary"
      @click="step++"
      >下一步</Button
    >
  </div>
</template>
