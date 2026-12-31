<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import DatabaseTypeField from './database-type-field.vue';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import type { ReportDatabaseType } from '../../api/report-data-source-service';
import { dataSourceCrudConfig } from './crud-config';

const props = defineProps<{ open: boolean; allowedTypes?: ReportDatabaseType[]; contextKey?: string }>();
const emit = defineEmits<{ cancel: []; created: [string] }>();
const page = ref<{ openCreate: () => Promise<void>; isFormOpen: () => boolean }>();
const session = ref(0);
let opened = false;
const config = computed(() => {
  const serial = session.value;
  return dataSourceCrudConfig({ quick: true, allowedTypes: props.allowedTypes ? [...props.allowedTypes] : undefined,
    afterCreate: (id, form) => {
      // 与管理页使用同一表单；成功后及时移除响应式表单中的凭据。
      form.password = '';
      if (serial === session.value && props.open) emit('created', id);
    } });
});

watch([() => props.open, () => props.contextKey, () => props.allowedTypes?.join('|')], ([open]) => {
  const serial = ++session.value;
  opened = false;
  if (!open) return;
  void nextTick().then(async () => {
    if (serial !== session.value || !props.open) return;
    const current = page.value;
    if (!current) { emit('cancel'); return; }
    await current.openCreate();
    if (serial !== session.value || !props.open) return;
    if (!current.isFormOpen()) emit('cancel');
    else opened = true;
  });
}, { immediate: true, flush: 'sync' });

watch(() => page.value?.isFormOpen(), (open, previous) => {
  if (props.open && opened && previous === true && open === false) {
    opened = false;
    emit('cancel');
  }
}, { flush: 'sync' });
</script>

<template>
  <!-- 公共 CRUD 的表单通过 Teleport 显示；列表仅为宿主，不请求实际管理列表。 -->
  <div v-if="open" :key="session" style="display: none"><DynamicCrudPage ref="page" :config="config"><template #form-field-databaseType="{field,formState,disabled}">
      <DatabaseTypeField :field="field" :form-state="formState" :disabled="disabled"/>
    </template>
  </DynamicCrudPage></div>
</template>
