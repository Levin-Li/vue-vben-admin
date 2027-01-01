<script setup lang="ts">
import { ColorPicker } from '@vben/common-ui/color-picker';
import { useChartTheme } from '../report-view/visuals/theme';
import ReportPixels from './report-pixels.vue';
import ReportDesignLength from './report-design-length.vue';
import ReportFontScale from './report-font-scale.vue';
import type { ReportDecoration } from '../../api/report-definition-management-service';
import { Button, Input, InputNumber, message, Select } from 'ant-design-vue';
import { backgroundImage } from '../report-view/report-background';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

// 系统主色仅用于取色器预览，确认后保留动态标识。
const systemColor = useChartTheme(() => undefined);
const props = defineProps<{ value: ReportDecoration; disabled?: boolean }>();
const emit = defineEmits<{ imagePending: [boolean] }>();

// 图片只保留可解析的受限 PNG/JPEG 数据，读取中禁止上层保存。
function chooseImage(event: Event, item: ReportDecoration['items'][number]) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0]; input.value = '';
  if (!file || props.disabled) return;
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size < 1 || file.size > 256 * 1024) { message.warning('请选择不超过 256 KiB 的 PNG 或 JPEG 图片'); return; }
  emit('imagePending', true);
  const reader = new FileReader();
  reader.onerror = () => { message.warning('图片读取失败'); emit('imagePending', false); };
  reader.onload = () => {
    const value = reader.result;
    if (typeof value !== 'string' || !backgroundImage(value)) { message.warning('图片格式不受支持'); emit('imagePending', false); return; }
    const image = new Image();
    image.onerror = () => { message.warning('图片无法解析'); emit('imagePending', false); };
    image.onload = () => {
      if (!props.disabled && image.naturalWidth > 0 && image.naturalHeight > 0 && image.naturalWidth <= 2048 && image.naturalHeight <= 2048) item.value = value;
      else if (!props.disabled) message.warning('图片宽高均不能超过 2048 像素');
      emit('imagePending', false);
    };
    image.src = value;
  };
  reader.readAsDataURL(file);
}
</script>
<template>
  <div class="decoration-editor">
    <!-- 排列选项控制该图表内的静态元素。 -->
    <div class="decoration-row"><span>排列</span><Select v-bind="selectViewport.select" v-model:value="value.direction" :disabled="disabled" aria-label="装饰排列方向" :options="[{label:'横向',value:'HORIZONTAL'}, {label:'纵向',value:'VERTICAL'}]" /><span>对齐</span><Select v-bind="selectViewport.select" v-model:value="value.align" :disabled="disabled" aria-label="装饰对齐方式" :options="[{label:'起始',value:'START'}, {label:'居中',value:'CENTER'}, {label:'末尾',value:'END'}]" /><span>间距</span><ReportDesignLength :value="value.gap" @change="n => value.gap = n" :disabled="disabled" aria-label="装饰元素间距" /></div>
    <div v-for="(item, index) in value.items" :key="index" class="decoration-row">
      <span>{{ item.type === 'TEXT' ? '文字' : item.type === 'IMAGE' ? '图片' : '图标' }}</span>
      <Input v-if="item.type === 'TEXT'" v-model:value="item.value" :maxlength="512" :disabled="disabled" aria-label="装饰文字" placeholder="请输入文字" />
      <input v-else-if="item.type === 'IMAGE'" type="file" accept="image/png,image/jpeg" :disabled="disabled" aria-label="装饰图片" @change="(event) => chooseImage(event, item)" />
      <Select v-bind="selectViewport.select" v-else v-model:value="item.value" :disabled="disabled" aria-label="装饰图标" :options="[{label:'星形',value:'star'}, {label:'图表',value:'chart'}, {label:'提示',value:'info'}, {label:'旗帜',value:'flag'}, {label:'闪光',value:'sparkles'}, {label:'圆形',value:'circle'}]" />
      <ColorPicker v-if="item.type !== 'IMAGE'" label="装饰颜色" :model-value="item.color || '#000000'"
        :system-color="systemColor" hide-transparency :z-index="12000"
        :disabled="disabled" @confirm="color => { if (!disabled) item.color = color; }">颜色</ColorPicker>
      <label v-if="item.type === 'IMAGE'">图片大小 (rem) <InputNumber :value="(item.size || 128) / 16" @change="n => item.size = typeof n === 'number' ? Math.round(n * 16) : 128" placeholder="8" :min="0.5" :max="16" :step="0.25"  :disabled="disabled" aria-label="图片大小" /><ReportPixels :rem="(item.size || 128) / 16" /></label>
      <ReportFontScale v-else v-model="item.fontScale" :label="item.type === 'TEXT' ? '文字字号倍率' : '图标大小倍率'" :fallback="item.type === 'TEXT' ? 1 : 1.5" :disabled="disabled" />
      <Button danger :disabled="disabled" :aria-label="`删除装饰 ${index + 1}`" @click="value.items.splice(index, 1)">删除</Button>
    </div>
    <div class="decoration-row"><Button :disabled="disabled || value.items.length >= 12" @click="value.items.push({type:'TEXT',value:'',color:'#333333',fontScale:1})">＋ 文字</Button><Button :disabled="disabled || value.items.length >= 12" @click="value.items.push({type:'IMAGE',value:'',size:128})">＋ 图片</Button><Button :disabled="disabled || value.items.length >= 12" @click="value.items.push({type:'ICON',value:'star',color:'#7064f5',fontScale:1.5})">＋ 图标</Button></div>
  </div>
</template>
<style scoped>
.decoration-editor { display: grid; gap: 0.625rem; }
.decoration-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.decoration-row :deep(.ant-select) { min-width: 6.875rem; }
.decoration-row :deep(.ant-input) { width: 12.5rem; }
.decoration-row :deep(.ant-input-number) { width: 4.6875rem; }
</style>
