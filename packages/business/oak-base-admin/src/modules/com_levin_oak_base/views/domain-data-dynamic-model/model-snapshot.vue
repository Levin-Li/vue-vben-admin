<script setup lang="ts">
import type { DataModelDefinition } from '../../api/data-model-service';

import { formatDateTime } from '@vben/runtime/utils';

import { Alert, Descriptions } from 'ant-design-vue';

import { formatVersionLabel } from '../design-versions';
import PagePreview from './page-preview.vue';

defineProps<{ model: DataModelDefinition }>();
</script>

<template>
  <Descriptions bordered size="small" :column="2" class="mb-3">
    <Descriptions.Item label="模型名称">{{ model.name }}</Descriptions.Item>
    <Descriptions.Item label="模型编号">{{ model.key }}</Descriptions.Item>
    <Descriptions.Item label="基础版本">
      {{
        model.baseVersion ? formatVersionLabel(model.baseVersion, model.baseVersionAt) : '首次设计'
      }}
    </Descriptions.Item>
    <Descriptions.Item label="提审人">
      {{ model.submitter || '—' }}
    </Descriptions.Item>
    <Descriptions.Item label="变更说明" :span="2">
      {{ model.changeDescription || '—' }}
    </Descriptions.Item>
  </Descriptions>
  <Alert
    v-if="model.rejectionReason"
    type="warning"
    :message="`打回原因：${model.rejectionReason}`"
  />
  <details class="my-3">
    <summary class="cursor-pointer">字段、权限组和操作定义</summary>
    <pre class="max-h-80 overflow-auto whitespace-pre-wrap break-all">{{
      JSON.stringify(
        {
          fields: model.fields,
          permissionGroups: model.permissionGroups,
          operations: model.operationDefinitions,
        },
        null,
        2,
      )
    }}</pre>
  </details>
  <details v-if="model.actionLogs?.length" class="my-3">
    <summary class="cursor-pointer">流程日志</summary>
    <ol>
      <li
        v-for="(log, index) of model.actionLogs"
        :key="index"
        class="my-2 break-words"
      >
        {{ formatDateTime(log.time) }} · {{ log.actor }} · {{ log.action }}
        <span v-if="log.opinion"> · {{ log.opinion }}</span>
      </li>
    </ol>
  </details>
  <PagePreview :model="model" />
</template>
