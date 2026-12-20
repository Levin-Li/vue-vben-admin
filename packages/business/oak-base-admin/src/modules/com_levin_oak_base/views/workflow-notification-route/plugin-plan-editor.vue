<script setup lang="ts">
import type {
  DeliveryPlugin,
  WorkflowPluginPlan,
} from '../../api/workflow-plugin-plan';

import { computed } from 'vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import { Alert, Form, Select, Switch } from 'ant-design-vue';

import {
  planSummary,
  providerOrders,
  smsOrder,
} from '../../api/workflow-plugin-plan';

const props = defineProps<{
  channel: DeliveryPlugin;
  disabled: boolean;
  available: string[];
}>();
const model = defineModel<WorkflowPluginPlan>();
const viewport = useSelectViewport();
const other = computed(() => (props.channel === 'Email' ? 'Sms' : 'Email'));
const sequences = computed(() => [
  { value: 'one', label: props.channel === 'Email' ? '仅邮件' : '仅短信' },
  {
    value: 'both',
    label: props.channel === 'Email' ? '邮件 → 短信' : '短信 → 邮件',
    disabled: !props.available.includes(other.value),
  },
]);
function toggle(enabled: boolean) {
  model.value = enabled
    ? { channels: [props.channel], retries: 0, onFailure: 'Stop' }
    : undefined;
}
function changeOrder(value: string) {
  if (!model.value) return;
  model.value.channels =
    value === 'both' ? [props.channel, other.value] : [props.channel];
  if (!model.value.channels.includes('Sms')) delete model.value.smsProviders;
}
function changeProviders(value: string) {
  if (!model.value) return;
  model.value.smsProviders = smsOrder(value);
}
</script>
<template>
  <div class="space-y-3">
    <Switch
      :checked="!!model"
      :disabled="disabled"
      aria-label="启用插件编排"
      data-testid="plan-toggle"
      @update:checked="toggle(Boolean($event))"
    />
    <span class="ml-2 text-sm">{{
      model ? '自定义投递顺序及失败处理' : '沿用默认投递规则'
    }}</span>
    <template v-if="model">
      <div class="grid gap-x-3 sm:grid-cols-2">
        <Form.Item label="插件执行顺序">
          <Select
            v-bind="viewport.select"
            :disabled="disabled"
            :options="sequences"
            :value="model.channels.length === 2 ? 'both' : 'one'"
            data-testid="plan-order"
            @update:value="changeOrder(String($event))"
          />
        </Form.Item>
        <Form.Item v-if="model.channels.includes('Sms')" label="短信主备插件">
          <Select
            v-bind="viewport.select"
            :disabled="disabled"
            :options="providerOrders"
            :value="model.smsProviders?.join(',') || 'default'"
            data-testid="plan-provider"
            @update:value="changeProviders(String($event))"
          />
        </Form.Item>
        <Form.Item label="最大重试次数">
          <Select
            v-bind="viewport.select"
            v-model:value="model.retries"
            :disabled="disabled"
            :options="[0, 1, 2].map((n) => ({ value: n, label: n + ' 次' }))"
            data-testid="plan-retries"
          />
        </Form.Item>
        <Form.Item label="重试用尽或明确失败后">
          <Select
            v-bind="viewport.select"
            v-model:value="model.onFailure"
            :disabled="disabled"
            :options="[
              { value: 'Stop', label: '停止后续插件' },
              { value: 'Continue', label: '继续下一个插件' },
            ]"
          />
        </Form.Item>
      </div>
      <Alert
        show-icon
        type="info"
        :message="planSummary(model)"
        description="仅通知流程确定的收件人。请核对适用流程、节点、事件和附加条件，同一事件的同一渠道只能匹配一份编排。"
      />
      <Alert
        v-if="model.smsProviders?.includes('Sms4J')"
        type="warning"
        message="Sms4J 当前仅支持验证码，请使用支持通知的插件或配置可用备用插件和重试次数。"
      />
    </template>
  </div>
</template>
