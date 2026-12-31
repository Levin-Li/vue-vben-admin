<script setup lang="ts">
import { DatePicker } from 'ant-design-vue';
import { ref } from 'vue';
import { rangeShortcuts, resolvePeriod, type Period } from './report-presets';

const props=defineProps<{showTime:boolean;value?:[string,string]}>();
const emit=defineEmits<{change:[value:unknown,period?:Period]}>();
const open=ref(false);
function select(period:Period){
  const range=resolvePeriod(period, props.showTime?'DATETIME_RANGE':'DATE_RANGE');
  open.value=false;
  emit('change',range.split('/'),period);
}
</script>

<template>
  <DatePicker.RangePicker v-model:open="open" :value="value" :show-time="showTime" @change="value=>emit('change',value)">
    <template #renderExtraFooter>
      <div class="flex flex-wrap gap-1 py-1">
        <button v-for="choice in rangeShortcuts" :key="choice.label" type="button"
          class="rounded px-2 text-primary hover:bg-accent" @mousedown.prevent @click.stop="select(choice.period)">{{choice.label}}</button>
      </div>
    </template>
  </DatePicker.RangePicker>
</template>
