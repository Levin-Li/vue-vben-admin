<script setup lang="ts">
import type { PrintTemplate } from './print-types';
import { message } from 'ant-design-vue';
const props = defineProps<{
  value: PrintTemplate;
  designer?: boolean;
  locked?: boolean;
}>();
const mm = [8, 12, 20];
const variables = [
  '报表名称',
  '所属组织',
  '当前用户',
  '打印时间',
  '筛选条件',
  '当前页码',
  '总页数',
];
const fields = {
  headerLeft: '页眉左',
  headerCenter: '页眉中',
  headerRight: '页眉右',
  footerLeft: '页脚左',
  footerCenter: '页脚中',
  footerRight: '页脚右',
};
async function logo(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 262144)
    return void message.warning('请使用不超过 256 KiB 的 PNG 或 JPEG');
  const reader = new FileReader();
  reader.onload = async () => {
    const image = new Image();
    image.src = String(reader.result);
    try {
      await image.decode();
      if (image.width > 2048 || image.height > 2048) throw Error();
      props.value.logo = image.src;
    } catch {
      message.warning('图片无效或尺寸超过 2048 像素');
    }
  };
  reader.readAsDataURL(file);
}
</script>
<template>
  <div class="print-options">
    <fieldset>
      <legend>页面布局</legend>
      <label
        >纸张<select v-model="value.paper">
          <option
            v-for="x in ['A3', 'A4', 'A5', 'Letter', 'CUSTOM']"
            :key="x"
            :value="x"
          >
            {{ x === 'CUSTOM' ? '自定义' : x }}
          </option>
        </select></label
      >
      <template v-if="value.paper === 'CUSTOM'"
        ><label
          >宽 mm<input
            type="number"
            min="100"
            max="600"
            v-model.number="value.width" /></label
        ><label
          >高 mm<input
            type="number"
            min="100"
            max="600"
            v-model.number="value.height" /></label
      ></template>
      <label
        >方向<select v-model="value.direction">
          <option value="AUTO">自动</option>
          <option value="PORTRAIT">纵向</option>
          <option value="LANDSCAPE">横向</option>
        </select></label
      >
      <label
        >排列<select v-model="value.layout">
          <option value="ORIGINAL">保持原布局</option>
          <option value="STACK">纵向排列</option>
          <option value="EACH">每组件一页</option>
        </select></label
      >
      <label
        >页边距<select
          :value="value.margin"
          @change="
            value.margin = Number(($event.target as HTMLSelectElement).value)
          "
        >
          <option v-for="(v, i) in mm" :key="v" :value="v">
            {{ ['窄', '普通', '宽'][i] }}
          </option>
          <option :value="mm.includes(value.margin) ? 15 : value.margin">
            自定义
          </option>
        </select></label
      >
      <label
        >毫米<input
          v-model.number="value.margin"
          type="number"
          min="3"
          max="40"
      /></label>
      <label
        >缩放<select
          :value="value.scale"
          @change="
            value.scale = Number(($event.target as HTMLSelectElement).value)
          "
        >
          <option value="0">自动适宽</option>
          <option value="100">实际大小</option>
          <option :value="[0, 100].includes(value.scale) ? 90 : value.scale">
            自定义
          </option>
        </select></label
      >
      <label v-if="value.scale !== 0"
        >比例 %<input
          v-model.number="value.scale"
          type="number"
          min="50"
          max="150"
      /></label>
      <label
        >字号<input
          v-model.number="value.font"
          type="number"
          min="7"
          max="22" /></label
      ><label
        >表头字号<input
          v-model.number="value.headerFont"
          type="number"
          min="7"
          max="22" /></label
      ><label
        >行高 %<input
          v-model.number="value.line"
          type="number"
          min="100"
          max="220"
      /></label>
      <label><input v-model="value.gray" type="checkbox" />黑白</label
      ><label><input v-model="value.background" type="checkbox" />背景色</label>
    </fieldset>
    <fieldset>
      <legend>标题及说明</legend>
      <label><input type="checkbox" v-model="value.showTitle" />报表标题</label
      ><label><input type="checkbox" v-model="value.filters" />筛选摘要</label>
      <label><input type="checkbox" v-model="value.pageNumbers" />页码</label
      ><label
        ><input
          type="checkbox"
          v-model="value.metadata"
        />制表人、组织与时间</label
      >
      <label
        v-for="(label, key) in {
          title: '标题',
          subtitle: '副标题',
          company: '企业名称',
          signatures: '签字栏',
        }"
        :key="key"
        class="wide"
        >{{ label
        }}<input
          v-model="value[key]"
          maxlength="160"
          :placeholder="
            key === 'signatures'
              ? '制表人、审核人、负责人'
              : key === 'title'
                ? '默认使用报表名称'
                : ''
          "
      /></label>
      <label class="wide"
        >Logo<input type="file" accept="image/png,image/jpeg" @change="logo"
      /></label>
      <template v-if="value.logo"
        ><img :src="value.logo" alt="企业标志" width="56" /><button
          type="button"
          @click="value.logo = ''"
        >
          移除图片
        </button></template
      >
    </fieldset>
    <details>
      <summary>页眉、页脚和水印</summary>
      <p>支持变量 {{ variables.map((x) => '$' + '{' + x + '}').join(' ') }}</p>
      <label v-for="(label, key) in fields" :key="key" class="wide"
        >{{ label }}<input v-model="value[key]" maxlength="160"
      /></label>
      <label class="wide"
        >水印<input
          v-model="value.watermark"
          :disabled="locked"
          maxlength="160"
          placeholder="例如 内部资料"
      /></label>
      <label v-if="designer"
        ><input v-model="value.forced" type="checkbox" />强制水印</label
      >
      <span v-if="locked">设计者已锁定水印</span>
      <label
        >不透明度 %<input
          v-model.number="value.opacity"
          :disabled="locked"
          type="number"
          min="5"
          max="80"
      /></label>
      <label
        >旋转 °<input
          v-model.number="value.angle"
          :disabled="locked"
          type="number"
          min="-90"
          max="90"
      /></label>
    </details>
  </div>
</template>
<style scoped>
fieldset,
details {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5625rem 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid hsl(var(--border));
}
summary,
legend {
  font-weight: 600;
  cursor: pointer;
}
label {
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
}
input:not([type='checkbox']),
select {
  min-width: 0;
  max-width: 8.75rem;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.3125rem;
  padding: 0.25rem;
}
input[type='number'] {
  width: 3.875rem;
}
.wide {
  display: flex;
  width: 100%;
  margin-block: 0.25rem;
}
.wide input {
  flex: 1;
  max-width: 100%;
}
p {
  font-size: 0.75rem;
  overflow-wrap: anywhere;
}
</style>
