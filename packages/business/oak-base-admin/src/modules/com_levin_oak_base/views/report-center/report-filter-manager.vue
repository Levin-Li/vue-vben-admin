<script setup lang="ts">
import type { ReportPageDesign, ReportParameter, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { DatasetParameterChoice } from './report-filter-bindings';
import { computed, ref } from 'vue';
import { Button, Checkbox, Input, message, Modal, Popconfirm, Switch } from 'ant-design-vue';
import { addParameter } from './report-design';
import { bindDatasetParameter, boundPageParameter, datasetParameterChoices } from './report-filter-bindings';

const props = defineProps<{ design: ReportPageDesign; catalog: ReportSourceCatalog; disabled?: boolean }>();
const selecting = ref(false);
const selectedKey = ref<string>();
const chosen = ref<string[]>([]);
const choices = computed(() => props.design.datasets.flatMap((dataset) => datasetParameterChoices(dataset, props.catalog)));
const pageParameters = computed(() => props.design.parameters.filter((item) => !item.owner));
const selectedParameter = computed(() => pageParameters.value.find((item) => item.key === selectedKey.value));
const typeLabels: Record<string, string> = { TEXT: '文本', NUMBER: '数值', DATE: '日期', DATE_RANGE: '日期范围', DATETIME: '日期时间', DATETIME_RANGE: '日期时间范围', BOOLEAN: '是 / 否', ORGANIZATION: '组织', ENUM: '选项', TIME_GRAIN: '统计周期' };
const choiceId = (item: DatasetParameterChoice) => `${item.datasetId}:${item.localKey}`;
const selectedOptions = computed(() => choices.value.filter((item) => chosen.value.includes(choiceId(item))));
const effectiveType = computed(() => selectedParameter.value?.type || selectedOptions.value[0]?.type);
const label = (id: string) => props.design.datasets.find((item) => item.id === id)?.title || id;
function count(parameter: ReportParameter) { return choices.value.filter((item) => boundPageParameter(props.design, item) === parameter.key).length; }
function isBound(parameter: ReportParameter) {
  return count(parameter) > 0 || props.design.components.some((item) => Object.values(item.bindings).includes(parameter.key));
}
function openBinding(parameter?: ReportParameter) {
  selectedKey.value = parameter?.key;
  chosen.value = parameter ? choices.value.filter((item) => boundPageParameter(props.design, item) === parameter.key).map(choiceId) : [];
  selecting.value = true;
}
function toggle(item: DatasetParameterChoice, checked: boolean) {
  const id = choiceId(item);
  chosen.value = checked ? [...chosen.value, id] : chosen.value.filter((value) => value !== id);
}
function blocked(item: DatasetParameterChoice) {
  const current = boundPageParameter(props.design, item);
  return Boolean((effectiveType.value && item.type !== effectiveType.value) || (current && current !== selectedKey.value));
}
function saveBinding() {
  if (!selectedOptions.value.length) { message.warning('请至少选择一个数据集参数'); return; }
  const snapshot = JSON.parse(JSON.stringify(props.design)) as ReportPageDesign;
  let parameter = selectedParameter.value;
  if (!parameter) {
    parameter = addParameter(props.design);
    parameter.title = selectedOptions.value[0]!.label.split(' / ').at(-1) || '筛选条件';
    parameter.type = selectedOptions.value[0]!.type;
    parameter.required = parameter.type === 'TIME_GRAIN';
  }
  for (const candidate of choices.value) {
    const existing = boundPageParameter(props.design, candidate) === parameter.key;
    const wanted = chosen.value.includes(choiceId(candidate));
    // 用户确认已勾选的历史绑定时，也要将该明确选择应用到新加入的图表。
    if ((wanted || existing !== wanted) && !bindDatasetParameter(props.design, candidate, parameter, wanted)) {
      Object.assign(props.design, snapshot);
      if (!snapshot.layoutRows) delete props.design.layoutRows;
      message.warning('该参数已被其他条件使用，请先解除原绑定'); return;
    }
  }
  // 用户重新确认绑定范围后，旧版“所有图表联动”改为本次显式选择。
  parameter.requiredForAll = false;
  selecting.value = false;
}
function remove(parameter: ReportParameter) {
  for (const choice of choices.value) if (boundPageParameter(props.design, choice) === parameter.key)
    bindDatasetParameter(props.design, choice, parameter, false);
  for (const dataset of props.design.datasets) for (const [key, value] of Object.entries(dataset.parameterBindings || {}))
    if (value === parameter.key) delete dataset.parameterBindings![key];
  for (const component of props.design.components) for (const [key, value] of Object.entries(component.bindings))
    if (value === parameter.key) delete component.bindings[key];
  props.design.parameters = props.design.parameters.filter((item) => item.key !== parameter.key);
}
</script>
<template>
  <div class="filter-manager">
    <div v-for="parameter in pageParameters" :key="parameter.key" :data-report-parameter="parameter.key" class="filter-item">
      <Input v-model:value="parameter.title" :disabled="disabled" :maxlength="128" aria-label="筛选条件名称" placeholder="筛选条件名称" />
      <span>{{ typeLabels[parameter.type] || parameter.type }}</span><label><Switch v-model:checked="parameter.required" :disabled="disabled || parameter.type === 'TIME_GRAIN'" size="small" /> 必填</label><span>已绑定 {{ count(parameter) }} 个参数</span>
      <Button size="small" :disabled="disabled" @click="openBinding(parameter)">绑定</Button>
      <Popconfirm title="删除后将解除组件绑定，确定删除？" :disabled="disabled || !isBound(parameter)" @confirm="remove(parameter)"><Button danger type="link" :disabled="disabled" @click="!isBound(parameter) && remove(parameter)">删除</Button></Popconfirm>
    </div>
    <div v-if="!pageParameters.length" class="filter-empty">尚未添加筛选条件</div>
    <Button :disabled="disabled || !choices.length" @click="openBinding()">＋ 添加筛选</Button>
    <span v-if="!choices.length" class="filter-empty">请先在数据集中配置可筛选参数</span>
    <Modal v-model:open="selecting" title="选择数据集参数" :get-container="false" ok-text="完成" cancel-text="取消" @ok="saveBinding">
      <div v-for="dataset in design.datasets" :key="dataset.id" class="filter-dataset">
        <strong>{{ label(dataset.id) }}</strong>
        <div v-for="choice in choices.filter((item) => item.datasetId === dataset.id)" :key="choice.localKey" class="filter-choice">
          <Checkbox :checked="chosen.includes(choiceId(choice))" :disabled="disabled || (!chosen.includes(choiceId(choice)) && blocked(choice))" @change="(event) => toggle(choice, event.target.checked)">{{ choice.label }}</Checkbox>
          <span>{{ typeLabels[choice.type] || choice.type }}</span>
        </div>
        <span v-if="!choices.some((item) => item.datasetId === dataset.id)" class="filter-empty">没有可筛选参数</span>
      </div>
    </Modal>
  </div>
</template>
<style scoped>
.filter-manager { display: flex; flex-direction: column; gap: 10px; }
.filter-item { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.filter-item :deep(input) { max-width: 200px; }
.filter-item > span, .filter-empty { color: #8190a5; font-size: 12px; }
.filter-dataset { padding: 10px; margin-bottom: 8px; border: 1px solid #e2e8f2; border-radius: 8px; }
.filter-choice { display: flex; justify-content: space-between; gap: 8px; padding-top: 8px; }
.filter-choice > span { color: #8190a5; font-size: 12px; }
</style>
