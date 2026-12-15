<script lang="ts" setup>
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { computed } from 'vue';

import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { Button } from 'ant-design-vue';

import { moduleExportTemplateService, OAK_BASE_API_MODULE } from './api-module';
import { isDeclaredTenantObject } from './tenant-object-catalog';
import WorkflowCrudEntry from './workflow-crud-entry.vue';

const props = defineProps<{
  config: CrudPageConfig;
  embedded?: boolean;
}>();

defineSlots<Record<string, (slotProps: Record<string, any>) => any>>();

const mergedConfig = computed<CrudPageConfig>(() => ({
  ...props.config,
  tenantObject:
    props.config.tenantObject ??
    isDeclaredTenantObject(
      props.config.apiBase,
      props.config.apiModuleBase || OAK_BASE_API_MODULE,
      OAK_BASE_API_MODULE,
    ),
  apiModuleBase: props.config.apiModuleBase || OAK_BASE_API_MODULE,
  exportTemplateService:
    props.config.exportTemplateService || moduleExportTemplateService,
}));
</script>

<template>
  <WorkflowCrudEntry :config="mergedConfig" v-slot="workflow">
    <DynamicCrudPage :config="mergedConfig" :embedded="props.embedded">
      <template
        v-for="slotName in Object.keys($slots).filter(
          (name) => name !== 'row-actions',
        )"
        :key="slotName"
        #[slotName]="slotProps"
      >
        <slot :name="slotName" v-bind="slotProps || {}"></slot>
      </template>
      <template
        v-if="workflow.supported || $slots['row-actions']"
        #row-actions="row"
      >
        <slot name="row-actions" v-bind="row"></slot>
        <Button
          v-if="workflow.canOpen(row.record)"
          type="link"
          size="small"
          @click="workflow.open(row.record, row.reload)"
        >
          业务流程
        </Button>
      </template>
    </DynamicCrudPage>
  </WorkflowCrudEntry>
</template>
