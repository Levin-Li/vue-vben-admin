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
import { formatVersionLabel } from '../design-versions';
import { dataModelService } from '../../api/data-model-service';
import { copyStructure, newModelKey, templateFields } from './builder';
import PagePreview from './page-preview.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{
  scopes: { label: string; value: DataModelScopeKind }[];
  source?: DataModelDefinition;
  resume?: boolean;
  canPreview: boolean;
  canSubmit: boolean;
  canHistory: boolean;
  canConfigure: boolean;
  revision: number;
}>();
const emit = defineEmits<{
  fields: [model: DataModelDefinition];
  operations: [model: DataModelDefinition];
  preview: [model: DataModelDefinition];
  submit: [model: DataModelDefinition];
  history: [model: DataModelDefinition];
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
    choose('blank');
    return;
  }
  busy.value = true;
  try {
    const original = await dataModelService.getDefinition(props.source.key);
    if (props.resume) {
      model.value = original;
      step.value = original.status === 'Draft' ? 1 : 3;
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
      ['基本信息', '字段设置', '查询设置', '页面预览', '提交审核'].map(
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
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <h3>{{ model.title }}</h3>
        <span>{{
          model.baseVersion
            ? `基础版本 ${formatVersionLabel(model.baseVersion, model.baseVersionAt)}`
            : '首次设计'
        }}</span>
        <span>{{
          model.onlineVersion
            ? `当前线上 ${formatVersionLabel(model.onlineVersion, model.onlineVersionAt)}`
            : '未上线'
        }}</span>
        <Button v-if="canHistory" @click="emit('history', model)"
          >历史版本</Button
        >
      </div>
      <Alert
        v-if="model.rejectionReason"
        type="warning"
        class="mb-3"
        :message="`打回原因：${model.rejectionReason}`"
      />
      <Alert
        v-if="model.status !== 'Draft'"
        type="info"
        message="当前内容只读，请返回列表查看设计状态。"
      />
      <template v-if="step === 1 && model.status === 'Draft'">
        <p>
          {{
            model.fields.length
              ? model.fields.map((f) => f.title).join('、')
              : '请先添加业务字段'
          }}
        </p>
        <Button class="my-3" @click="emit('fields', model)">设置字段</Button>
      </template>
      <template v-if="step === 2 && model.status === 'Draft'">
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
      <template v-if="step === 4 && model.status === 'Draft'">
        <Alert
          type="info"
          message="提审后内容只读。审核通过时生成正式版本，发布上线后才会用于业务记录。"
        />
        <div class="mt-3 flex flex-wrap gap-2">
          <Button v-if="canPreview" @click="emit('preview', model)"
            >检查变更</Button
          >
          <Button v-if="canSubmit" type="primary" @click="emit('submit', model)"
            >提交审核</Button
          >
        </div>
      </template>
    </div>
  </Spin>
  <div class="mt-4 flex justify-end gap-2">
    <Button :disabled="busy" @click="emit('close')">{{
      model ? '退出引导' : '取消'
    }}</Button>
    <Button
      v-if="step > 1 && model?.status === 'Draft'"
      :disabled="busy"
      @click="step--"
      >上一步</Button
    >
    <Button v-if="step === 0" :loading="busy" type="primary" @click="create"
      >保存草稿</Button
    >
    <Button
      v-if="step > 0 && step < 4 && model?.status === 'Draft'"
      :disabled="busy || !model?.fields.length"
      type="primary"
      @click="step++"
      >下一步</Button
    >
  </div>
</template>
