<script setup lang="ts">
import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { reportFontSize } from '../report-center/report-font';
import type { ReportDecoration } from '../../api/report-definition-management-service';
import { IconifyIcon } from '@vben/runtime/icons';
import { backgroundImage, isReportColor } from './report-background';
import { useChartTheme } from './visuals/theme';

// 文字和图标使用当前主色，保留原始设计以便主题切换时重新计算。
const systemColor = useChartTheme(() => undefined);
function decorationColor(value?: string) {
  if (value === 'SYSTEM') return systemColor.value;
  return isReportColor(value) ? value : undefined;
}

defineProps<{ decoration?: ReportDecoration }>();
const icons: Record<string, string> = { star: 'lucide:star', chart: 'lucide:chart-no-axes-combined', info: 'lucide:info', flag: 'lucide:flag', sparkles: 'lucide:sparkles', circle: 'lucide:circle' };
</script>
<template>
  <!-- 展示受控静态内容，文字始终按文本渲染。 -->
  <div v-if="decoration" class="report-decoration" :style="{ flexDirection: decoration.direction === 'VERTICAL' ? 'column' : 'row', alignItems: decoration.align === 'CENTER' ? 'center' : decoration.align === 'END' ? 'flex-end' : 'flex-start', gap: toDesignRem(Math.max(0, Math.min(64, decoration.gap))) }">
    <template v-for="(item, index) in decoration.items" :key="index">
      <span v-if="item.type === 'TEXT'" :style="{ color: decorationColor(item.color), fontSize: reportFontSize(item.fontScale), whiteSpace: 'pre-wrap' }">{{ item.value }}</span>
      <img v-else-if="item.type === 'IMAGE' && backgroundImage(item.value)" :src="item.value" alt="装饰图片" :style="{ maxWidth: toDesignRem(item.size || 128), maxHeight: toDesignRem(item.size || 128) }" />
      <IconifyIcon v-else-if="item.type === 'ICON' && icons[item.value]" :icon="icons[item.value]!" aria-hidden="true" :style="{ color: decorationColor(item.color), fontSize: reportFontSize(item.fontScale, 1.5) }" />
    </template>
  </div>
</template>
<style scoped>
.report-decoration { display: flex; flex-wrap: wrap; min-width: 0; overflow-wrap: anywhere; }
.report-decoration img { object-fit: contain; min-width: 0; }
</style>
