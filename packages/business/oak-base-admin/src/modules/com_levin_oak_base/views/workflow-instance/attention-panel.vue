<script setup lang="ts">
import { computed } from 'vue';

import { Alert, Button } from 'ant-design-vue';

import { attentionDetails } from './attention';

const props = defineProps<{ reasons?: string[] }>();
const emit = defineEmits<{ refresh: [] }>();
const issues = computed(() => attentionDetails(props.reasons));
</script>

<template>
  <section v-if="issues.length > 0" aria-label="需关注事项" class="mb-4">
    <div class="mb-2 flex items-center justify-between">
      <strong>需关注事项</strong>
      <Button size="small" @click="emit('refresh')">刷新处理情况</Button>
    </div>
    <Alert
      v-for="item in issues"
      :key="item.value"
      class="mb-2"
      type="warning"
      show-icon
      :message="item.label"
      :description="item.advice"
    />
  </section>
</template>
