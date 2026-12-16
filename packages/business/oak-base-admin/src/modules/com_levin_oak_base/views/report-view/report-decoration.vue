<script setup lang="ts">
import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { reportFontSize } from '../report-center/report-font';
import type { ReportDecoration } from '../../api/report-definition-management-service';
import { IconifyIcon } from '@vben/runtime/icons';
import { backgroundImage, isReportColor } from './report-background';

defineProps<{ decoration?: ReportDecoration }>();
const icons: Record<string, string> = { star: 'lucide:star', chart: 'lucide:chart-no-axes-combined', info: 'lucide:info', flag: 'lucide:flag', sparkles: 'lucide:sparkles', circle: 'lucide:circle' };
</script>
<template>
  <!-- 展示受控静态内容，文字始终按文本渲染。 -->
  <div v-if="decoration" class="report-decoration" :style="{ flexDirection: decoration.direction === 'VERTICAL' ? 'column' : 'row', alignItems: decoration.align === 'CENTER' ? 'center' : decoration.align === 'END' ? 'flex-end' : 'flex-start', gap: toDesignRem(Math.max(0, Math.min(64, decoration.gap))) }">
    <template v-for="(item, index) in decoration.items" :key="index">
      <span v-if="item.type === 'TEXT'" :style="{ color: isReportColor(item.color) ? item.color : undefined, fontSize: reportFontSize(item.fontScale), whiteSpace: 'pre-wrap' }">{{ item.value }}</span>
      <img v-else-if="item.type === 'IMAGE' && backgroundImage(item.value)" :src="item.value" alt="装饰图片" :style="{ maxWidth: `${item.size || 128}px`, maxHeight: `${item.size || 128}px` }" />
      <IconifyIcon v-else-if="item.type === 'ICON' && icons[item.value]" :icon="icons[item.value]!" aria-hidden="true" :style="{ color: isReportColor(item.color) ? item.color : undefined, fontSize: reportFontSize(item.fontScale, 1.5) }" />
    </template>
  </div>
</template>
<style scoped>
.report-decoration { display: flex; min-width: 0; }
.report-decoration img { object-fit: contain; }
</style>
