<script setup lang="ts">
import QueryDateRange from '@levin/admin-framework/framework-commons/shared/query-date-range.vue';
import type { Period } from './report-presets';

defineProps<{ showTime: boolean; value?: [string,string] }>();
const emit = defineEmits<{ change: [value: unknown, period?: Period] }>();
</script>

<template>
  <QueryDateRange :value="value" :show-time="showTime"
    @change="(dates, _labels, rule) => emit('change', dates, rule)" />
</template>
