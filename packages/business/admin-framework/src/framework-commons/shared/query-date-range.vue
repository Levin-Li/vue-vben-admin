<script setup lang="ts">
import { DatePicker, Form } from 'ant-design-vue';
import dayjs from 'dayjs';
import { computed, ref, useAttrs, type PropType } from 'vue';
import { rangeShortcuts, resolvePeriod, type Period } from './date-range-shortcuts';

defineOptions({ inheritAttrs: false });
const props = defineProps({
  open: { type: Boolean, default: undefined },
  disabled: { type: [Boolean, Array] as PropType<boolean | [boolean, boolean]>, default: false },
  showTime: { type: [Boolean, Object] as PropType<boolean | Record<string, unknown>>, default: false },
  valueFormat: String,
});
const emit = defineEmits<{
  'update:value': [value: unknown];
  'update:open': [open: boolean];
  openChange: [open: boolean];
  change: [value: unknown, labels: string[], period?: Period];
}>();
const form = Form.useInjectFormItemContext();
const attrs = useAttrs();
const opened = ref(false);
const locked = computed(() => Array.isArray(props.disabled) ? props.disabled.some(Boolean) : props.disabled);
function openCalendar(open = true) {
  if (open && props.disabled === true) return;
  opened.value = open;
  emit('update:open', open);
  emit('openChange', open);
}
function change(value: unknown, labels: string[], period?: Period) {
  emit('update:value', value);
  emit('change', value, labels, period);
}
function available() {
  // 不绕过调用方的自定义日期/时间约束或特殊选择模式。
  return !locked.value && (!attrs.picker || attrs.picker === 'date') &&
    !attrs.disabledDate && !attrs['disabled-date'] && !attrs.disabledTime && !attrs['disabled-time'];
}
function selectPeriod(period: Period) {
  if (!available()) return;
  const range = resolvePeriod(period, props.showTime ? 'DATETIME_RANGE' : 'DATE_RANGE').split('/');
  const dates = range.map(s => dayjs(s));
  const format = typeof attrs.format === 'string' ? attrs.format : props.showTime ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD';
  const values = props.valueFormat ? dates.map(d => d.format(props.valueFormat)) : dates;
  change(values, dates.map(d => d.format(format)), period);
  form.onFieldChange();
  openCalendar(false);
}
defineExpose({ openCalendar, selectPeriod });
</script>

<template>
  <DatePicker.RangePicker v-bind="$attrs" :open="open ?? opened" :show-time="showTime"
    :disabled="disabled" :value-format="valueFormat" @open-change="openCalendar" @change="change">
    <template v-for="(_, slot) in $slots" :key="slot" #[slot]="data">
      <slot :name="slot" v-bind="data ?? {}" />
    </template>
    <template v-if="!$slots.renderExtraFooter && available()" #renderExtraFooter>
      <div class="query-shortcuts" role="group" aria-label="快捷日期">
        <button v-for="choice in rangeShortcuts" :key="choice.label" type="button"
          @mousedown.prevent @click.stop="selectPeriod(choice.period)">{{ choice.label }}</button>
      </div>
    </template>
  </DatePicker.RangePicker>
</template>

<style scoped>
.query-shortcuts {display:flex;flex-wrap:wrap;gap:.125rem .375rem;padding:.375rem 0;max-width:min(32rem,80vw)}
.query-shortcuts button {border-radius:.25rem;color:hsl(var(--primary));padding:.125rem .4rem;line-height:1.65}
.query-shortcuts button:is(:hover,:focus-visible) {background:hsl(var(--primary)/.1)}
</style>
