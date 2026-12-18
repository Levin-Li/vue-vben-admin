<script setup lang="ts">
import type {
  DataModelField,
  DataModelDefinition,
} from '../../api/data-model-service';
import type { Relation } from '../data-model-record/relations';
import { computed, ref, watch } from 'vue';
import { Button, Form, Select, Switch, Alert } from 'ant-design-vue';
import { dataModelService } from '../../api/data-model-service';
import { buildEnumOptionsLoader, buildDictOptionsLoader } from '../api-module';
import { isPeople, sources, newMatch } from '../data-model-record/relations';
import RelationRule from './relation-rule.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
const props = defineProps<{
  relation: Relation;
  fields: DataModelField[];
  modelKey: string;
}>();
const emit = defineEmits<{ change: [relation: Relation] }>();
const models = ref<DataModelDefinition[]>([]);
const error = ref('');
const people = computed(() => isPeople(props.relation.target));
const available = computed(() =>
  models.value.find((m) => m.key === props.relation.model),
);
const columns = computed(() => {
  if (props.relation.target === 'MODEL')
    return (available.value?.fields || [])
      .filter(
        (f) =>
          available.value?.operationFields?.LIST?.includes(f.name) &&
          f.type !== 'JSON',
      )
      .map((f) => ({ label: f.title, value: f.name }));
  const labels = people.value
    ? {
        name: '名称',
        id: '编号',
        orgId: '所属组织编号',
        parentId: '上级组织编号',
        type: '类型',
        category: '分类',
      }
    : {
        name: '名称',
        shortName: '简称',
        groupName: '分组',
        type: '类型',
        level: '等级',
        businessOrgId: '业务组织编号',
        legalSubjectId: '法律主体编号',
        ...(props.relation.target === 'CUSTOMER'
          ? { channelPartnerId: '渠道伙伴编号' }
          : {}),
      };
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
});
const typeFields = [
  {
    key: 'orgTypes',
    label: '组织类型',
    load: () =>
      buildEnumOptionsLoader('com.levin.oak.base.entities.Org$Type')(''),
  },
  {
    key: 'orgCategories',
    label: '组织类别',
    load: () =>
      buildDictOptionsLoader('com.levin.oak.base.entities.Org.category')(''),
  },
  {
    key: 'userTypes',
    label: '用户类型',
    load: () =>
      buildDictOptionsLoader('com.levin.oak.base.entities.User.type')(''),
  },
  {
    key: 'userCategories',
    label: '用户分类',
    load: () =>
      buildEnumOptionsLoader('com.levin.oak.base.entities.User$Category')(''),
  },
] as const;
const choices = ref<Record<string, { label: string; value: string }[]>>({});
watch(
  () => props.relation.target,
  async (target) => {
    error.value = '';
    try {
      if (target === 'MODEL')
        models.value = (await dataModelService.catalog()).filter(
          (m) =>
            m.key !== props.modelKey &&
            m.operations?.some(
              (o) => o.code === 'QUERY' && o.authorized && o.available,
            ),
        );
      if (isPeople(target))
        await Promise.all(
          typeFields
            .filter((t) => target !== 'ORG' || !t.key.startsWith('user'))
            .map(async (t) => {
              const items = await t.load();
              choices.value[t.key] = items.map((item) => ({
                label: String(item.label),
                value: String(item.value),
              }));
            }),
        );
    } catch {
      if (target === props.relation.target)
        error.value = '部分选项加载失败，请确认查看权限后重试';
    }
  },
  { immediate: true },
);
</script>
<template>
  <section class="col-span-full rounded border p-3">
    <Alert v-if="error" type="warning" :message="error" />
    <div
      class="grid gap-3"
      style="
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 11.875rem), 1fr));
      "
    >
      <Form.Item label="关联对象"
        ><Select
          v-bind="selectViewport.select"
          :value="relation.target"
          :options="
            Object.entries(sources).map(([value, label]) => ({ label, value }))
          "
          @change="
            (target) =>
              emit('change', {
                target: target as Relation['target'],
                label: target === 'MODEL' ? '' : 'name',
                multiple: relation.multiple,
              })
          "
      /></Form.Item>
      <Form.Item v-if="relation.target === 'MODEL'" label="选择动态对象"
        ><Select
          v-bind="selectViewport.select"
          :value="relation.model"
          :options="models.map((m) => ({ label: m.title, value: m.key }))"
          placeholder="请选择已生效的对象"
          @change="
            (v) =>
              emit('change', {
                target: 'MODEL',
                model: String(v),
                label: '',
                multiple: relation.multiple,
              })
          "
      /></Form.Item>
      <Form.Item v-if="!people" label="显示内容"
        ><Select v-bind="selectViewport.select" v-model:value="relation.label" :options="columns"
      /></Form.Item>
      <Form.Item label="允许多选"
        ><Switch v-model:checked="relation.multiple"
      /></Form.Item>
      <template v-if="people">
        <Form.Item
          v-for="t in typeFields.filter(
            (t) => relation.target !== 'ORG' || !t.key.startsWith('user'),
          )"
          :key="t.key"
          :label="t.label"
        >
          <Select
            v-bind="selectViewport.select"
            v-model:value="relation[t.key]"
            allow-clear
            mode="multiple"
            placeholder="不限"
            :options="choices[t.key]"
          />
        </Form.Item>
      </template>
    </div>
    <p class="mb-2 text-sm">
      多选时符合任一所选值即可。附加条件只筛选当前有权查看的候选。
    </p>
    <Button
      v-if="!relation.rule"
      @click="relation.rule = { mode: 'AND', children: [newMatch()] }"
      >添加筛选条件</Button
    >
    <RelationRule
      v-else
      :rule="relation.rule"
      :depth="1"
      :columns="columns"
      :fields="fields.map((f) => ({ value: f.name, label: f.title }))"
      @remove="relation.rule = undefined"
    />
  </section>
</template>
