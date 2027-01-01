<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';

// 只移动展示位置，不修改字段标识、排序优先级或授权。
defineProps<{ index: number; count: number; disabled?: boolean }>();
defineEmits<{ move: [step: number] }>();
</script>

<template>
  <Tooltip title="上移输出字段" :trigger="['hover','focus']">
    <button type="button" aria-label="上移输出字段" :disabled="disabled || !index" @click="$emit('move',-1)">↑</button>
  </Tooltip>
  <Tooltip title="下移输出字段" :trigger="['hover','focus']">
    <button type="button" aria-label="下移输出字段" :disabled="disabled || index+1>=count" @click="$emit('move',1)">↓</button>
  </Tooltip>
</template>
