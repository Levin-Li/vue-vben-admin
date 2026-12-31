<script setup lang="ts">
import { isReportDatabaseType } from '../report-center/report-source-kind';
import {Select} from 'ant-design-vue';
import ReportDatabaseIcon from '../report-center/report-database-icon.vue';
import type {CrudFieldConfig} from '@levin/admin-framework/framework-commons/shared/types';
// 使用原字段选项和禁用状态，图标不能扩大可创建的数据库类型。
const props = defineProps<{field:CrudFieldConfig;formState:Record<string,any>;disabled?:boolean}>();
const ports: Record<import('../../api/report-data-source-service').ReportDatabaseType,number> = {
  PostgreSQL:5432, MySQL:3306, MariaDB:3306, Oracle:1521, SQLServer:1433,
  Dameng:5236, Kingbase:54321, ClickHouse:8123, H2:9092,
};
function changeType(next: unknown) {
  const form = props.formState;
  if (props.disabled || !isReportDatabaseType(next) || next===form.databaseType) return;
  if (!form.port || Number(form.port)===ports[form.databaseType as keyof typeof ports]) form.port=ports[next];
  form.databaseType=next;
}
</script>
<template>

    <Select :value="formState.databaseType" @update:value="changeType" :virtual="false" aria-label="数据库类型" class="w-full" :disabled="disabled" :options="field.options?.map(o=>({...o,value:String(o.value)}))">
      <template #option="{value,label}"><span class="inline-flex items-center gap-2"><ReportDatabaseIcon :type="value"/>{{label}}</span></template>
    </Select>

</template>
