<script lang="ts" setup>
import type { CrudExportTemplateRecord, CrudFieldConfig } from './types';
import type { CrudExportConverter } from './crud-value-converter';

import { ArrowDown, ArrowUp, IconifyIcon } from '@vben/runtime/icons';

import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
} from 'ant-design-vue';

import { CRUD_EXPORT_CONVERTER_OPTIONS } from './crud-value-converter';
import { useSelectViewport } from './select-viewport';

const selectViewport = useSelectViewport();

defineProps<{
  allFieldsSelected: boolean;
  confirmLoading: boolean;
  canListTemplates: boolean;
  canSaveTemplates: boolean;
  fieldAliases: Record<string, string>;
  fieldConverters: Record<string, CrudExportConverter>;
  fieldWidths: Record<string, number>;
  fieldsIndeterminate: boolean;
  open: boolean;
  orderedFields: CrudFieldConfig[];
  selectedFieldKeys: string[];
  selectedTemplate?: CrudExportTemplateRecord;
  selectedTemplateCanDelete: boolean;
  selectedTemplateId?: string;
  templateLoading: boolean;
  templateOptions: Array<{ label: string; value?: string }>;
  templateSaving: boolean;
}>();

const emit = defineEmits<{
  confirm: [];
  deleteTemplate: [];
  moveField: [field: CrudFieldConfig, offset: -1 | 1];
  saveTemplate: [];
  setAllFieldsSelected: [selected: boolean];
  setFieldSelected: [key: string, selected: boolean];
  templateChange: [value?: number | string];
  'update:open': [value: boolean];
  updateFieldAlias: [key: string, value: string];
  updateFieldConverter: [key: string, value: CrudExportConverter];
  updateFieldWidth: [key: string, value?: number | string];
}>();
</script>

<template>
  <Modal
    :confirm-loading="confirmLoading"
    :mask-closable="false"
    :open="open"
    title="导出 Excel"
    width="56.25rem"
    destroy-on-close
    @cancel="emit('update:open', false)"
    @ok="emit('confirm')"
  >
    <div class="vben-crud-export-modal">
      <div v-if="canListTemplates || canSaveTemplates" class="vben-crud-export-template-bar">
        <Select
          v-if="canListTemplates"
          v-bind="selectViewport.select"
          :value="selectedTemplateId"
          allow-clear
          class="vben-crud-export-template-select"
          :disabled="templateSaving"
          :loading="templateLoading"
          :options="templateOptions"
          placeholder="选择导出模板"
          size="small"
          @change="(value) => emit('templateChange', value)"
        />
        <Button
          v-if="canSaveTemplates"
          size="small"
          :disabled="templateLoading"
          :loading="templateSaving"
          @click="emit('saveTemplate')"
        >
          <template #icon>
            <IconifyIcon class="size-3.5" icon="lucide:save" />
          </template>
          另存为模板
        </Button>
        <Popconfirm
          v-if="selectedTemplate && selectedTemplateCanDelete"
          title="确认删除当前导出模板？"
          @confirm="emit('deleteTemplate')"
        >
          <Button size="small" danger :disabled="templateLoading">
            <template #icon>
              <IconifyIcon class="size-3.5" icon="lucide:trash-2" />
            </template>
            删除模板
          </Button>
        </Popconfirm>
      </div>
      <div class="border-border mb-2 border-b pb-2">
        <Checkbox
          :checked="allFieldsSelected"
          :indeterminate="fieldsIndeterminate"
          @change="
            (event) => emit('setAllFieldsSelected', event.target.checked)
          "
        >
          全部字段
        </Checkbox>
        <div class="text-muted-foreground mt-2 flex items-center gap-1 text-xs">
          <IconifyIcon class="size-3.5" icon="lucide:arrow-up-down" />
          默认按当前表格列顺序导出，可调整列映射、转换、顺序和导出表头
        </div>
      </div>
      <div class="flex max-h-[26.25rem] flex-col overflow-auto">
        <div class="vben-crud-export-field-header">
          <span>导出字段</span>
          <span>导出列别名</span>
          <span>导出列宽</span>
          <span>转换</span>
          <span>排序</span>
        </div>
        <div
          v-for="(field, index) in orderedFields"
          :key="field.key"
          class="vben-crud-export-field-row"
        >
          <Checkbox
            :checked="selectedFieldKeys.includes(String(field.key))"
            @change="
              (event) =>
                emit(
                  'setFieldSelected',
                  String(field.key),
                  event.target.checked,
                )
            "
          >
            {{ field.label }}
          </Checkbox>
          <Input
            :value="fieldAliases[String(field.key)]"
            allow-clear
            class="vben-crud-export-alias-input"
            :placeholder="field.label"
            size="small"
            @update:value="
              (value) => emit('updateFieldAlias', String(field.key), value)
            "
          />
          <InputNumber
            :max="255"
            :min="1"
            :precision="0"
            :value="fieldWidths[String(field.key)]"
            class="vben-crud-export-width-input"
            placeholder="自动"
            size="small"
            @update:value="
              (value) =>
                emit(
                  'updateFieldWidth',
                  String(field.key),
                  value === null ? undefined : value,
                )
            "
          />
          <Select
            v-bind="selectViewport.select"
            :options="CRUD_EXPORT_CONVERTER_OPTIONS"
            :value="fieldConverters[String(field.key)] || 'display'"
            size="small"
            @change="
              (value) =>
                emit(
                  'updateFieldConverter',
                  String(field.key),
                  value as CrudExportConverter,
                )
            "
          />
          <Space style="gap: 0.125rem">
            <button
              type="button"
              class="vben-crud-column-pin"
              :disabled="index <= 0"
              title="上移"
              @click="emit('moveField', field, -1)"
            >
              <ArrowUp class="size-4" />
            </button>
            <button
              type="button"
              class="vben-crud-column-pin"
              :disabled="index >= orderedFields.length - 1"
              title="下移"
              @click="emit('moveField', field, 1)"
            >
              <ArrowDown class="size-4" />
            </button>
          </Space>
        </div>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.vben-crud-export-template-bar {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.75rem;
}

.vben-crud-export-template-select {
  min-width: 0;
  flex: 1;
}

.vben-crud-export-field-header {
  display: grid;
  grid-template-columns:
    minmax(7.5rem, 1fr) minmax(9.375rem, 13.125rem) 5.625rem minmax(7.5rem, 9.375rem)
    3.5rem;
  gap: 0.5rem;
  align-items: center;
  padding: 0.25rem 0 0.375rem;
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}

.vben-crud-export-field-row {
  display: grid;
  grid-template-columns:
    minmax(7.5rem, 1fr) minmax(9.375rem, 13.125rem) 5.625rem minmax(7.5rem, 9.375rem)
    3.5rem;
  gap: 0.5rem;
  align-items: center;
  min-width: 0;
  padding: 0.375rem 0;
  border-radius: var(--radius);
}

.vben-crud-export-field-row:hover {
  background: hsl(var(--muted) / 60%);
}

.vben-crud-export-field-row :deep(.ant-checkbox-wrapper) {
  min-width: 0;
  flex: 1;
}

.vben-crud-export-field-row :deep(.ant-checkbox + span) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vben-crud-export-alias-input {
  min-width: 0;
}

.vben-crud-export-width-input {
  min-width: 0;
}
</style>
