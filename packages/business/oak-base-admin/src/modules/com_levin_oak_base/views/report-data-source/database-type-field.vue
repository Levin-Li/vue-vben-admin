<script setup lang="ts">
import {Select} from 'ant-design-vue';
import ReportDatabaseIcon from '../report-center/report-database-icon.vue';
import type {CrudFieldConfig} from '@levin/admin-framework/framework-commons/shared/types';
// 使用原字段选项和禁用状态，图标不能扩大可创建的数据库类型。
defineProps<{field:CrudFieldConfig;formState:Record<string,any>;disabled?:boolean}>();
</script>
<template>
  <div class="flex w-full items-center gap-2">
    <ReportDatabaseIcon :type="formState.databaseType"/>
    <Select v-model:value="formState.databaseType" aria-label="数据库类型" class="min-w-0 flex-1" :disabled="disabled" :options="field.options?.map(o=>({...o,value:String(o.value)}))">
      <template #option="{value,label}"><span class="inline-flex items-center gap-2"><ReportDatabaseIcon :type="value"/>{{label}}</span></template>
    </Select>
  </div>
</template>
