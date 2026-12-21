<script lang="ts" setup>
import type { TenantSettingItem } from './setting-for-tenant';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import { modalLength } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { Page } from '@vben/common-ui';
import { IconifyIcon } from '@vben/runtime/icons';

import {
  getApiErrorMessage,
  notifyApiErrorOnce,
} from '@levin/admin-framework/framework-commons/app/api';
import {
  Button,
  Empty,
  message,
  Modal,
  Spin,
  Tabs,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import { scopeFor, scopeNames } from '../../api/setting-scope';
import { settingService } from '../../api/setting-service';
import SettingValueContentField from '../setting-value-content-field.vue';
import { loadSettingListWithRetry } from './load-setting-list';
import {
  buildTenantSettingCategories,
  buildTenantSettingUpdatePayload,
  formatSettingValueInlinePreview,
  formatSettingValuePreview,
  getSettingDisplayName,
  getSettingKey,
  isSettingEditable,
  isSettingValueChanged,
  parseSettingValueForEditor,
  resolveSettingEditorKind,
  serializeSettingValueFromEditor,
} from './setting-for-tenant';

interface SettingPageService {
  list(params?: any, options?: any): Promise<any>;
  update(data?: any, options?: any): Promise<any>;
}

const props = withDefaults(
  defineProps<{
    emptyDescription?: string;
    loadErrorMessage?: string;
    service?: SettingPageService;
    title?: string;
  }>(),
  {
    emptyDescription: '暂无系统配置',
    loadErrorMessage: '系统配置加载失败',
    service: undefined,
    title: '系统配置',
  },
);

const loading = ref(false);
const errorMessage = ref('');
const settings = ref<TenantSettingItem[]>([]);
const activeCategoryKey = ref('');
const activeGroupKeys = reactive<Record<string, string>>({});
const draftValues = reactive<Record<string, any>>({});
const originalValues = reactive<Record<string, string>>({});
const savingKeys = reactive<Record<string, boolean>>({});
const editValueModalOpen = ref(false);
const editValueItem = ref<TenantSettingItem>();
const editValueFormState = ref<Record<string, any>>({});
const editValueMode = ref<'edit' | 'view'>('edit');
const editValueSubmitting = ref(false);

const categories = computed(() => buildTenantSettingCategories(settings.value));
const editValueReadonly = computed(() => editValueMode.value === 'view');
const canSaveEditValue = computed(() => editValueMode.value === 'edit');

const changedSettings = computed(() =>
  settings.value.filter((item) => {
    const key = getSettingKey(item);
    if (!key || !item.id || !isSettingEditable(item)) {
      return false;
    }

    return isSettingValueChanged(
      item,
      draftValues[key],
      originalValues[key] ?? '',
    );
  }),
);

const hasSettings = computed(() => settings.value.length > 0);

const editValueTitle = computed(() => {
  const item = editValueItem.value;
  const actionName = editValueReadonly.value ? '查看值' : '编辑值';

  return item ? `${actionName} - ${getSettingDisplayName(item)}` : actionName;
});

const editValueModalBodyStyle = {
  maxHeight: 'calc(var(--admin-interface-viewport-height, 100vh) - 15rem)',
  overflowY: 'auto' as const,
};
const editValueModalWidth = computed(() => {
  const item = editValueItem.value;
  const editorKind = item ? resolveSettingEditorKind(item) : 'text';

  if (editorKind === 'json' || editorKind === 'code') {
    return 'min(82vw, 92.5rem)';
  }

  if (editorKind === 'json-schema') {
    return 'min(80vw, 60rem)';
  }

  return 'min(64vw, 55rem)';
});

function normalizeSettingList(data: any): TenantSettingItem[] {
  const list: TenantSettingItem[] = Array.isArray(data)
    ? data
    : data?.items || data?.records || data?.list || [];

  return list.filter((item) => item?.enable !== false);
}

function resetDraftState(nextSettings: TenantSettingItem[]) {
  Object.keys(draftValues).forEach((key) => delete draftValues[key]);
  Object.keys(originalValues).forEach((key) => delete originalValues[key]);

  nextSettings.forEach((item) => {
    const key = getSettingKey(item);
    if (!key) {
      return;
    }

    const editorValue = parseSettingValueForEditor(item);
    draftValues[key] = editorValue;
    originalValues[key] = serializeSettingValueFromEditor(item, editorValue);
  });
}

function ensureActiveTabs() {
  const firstCategory = categories.value[0];
  if (
    firstCategory &&
    !categories.value.some((item) => item.key === activeCategoryKey.value)
  ) {
    activeCategoryKey.value = firstCategory.key;
  }

  categories.value.forEach((category) => {
    const activeGroupKey = activeGroupKeys[category.key];
    if (!category.groups.some((item) => item.key === activeGroupKey)) {
      activeGroupKeys[category.key] = category.groups[0]?.key || '';
    }
  });
}

async function loadSettings() {
  loading.value = true;
  errorMessage.value = '';

  try {
    // 列表读取无写入副作用，暂时性网络或服务错误只补发一次；中间失败保持静默。
    const result = await loadSettingListWithRetry(() =>
      (props.service || settingService).list(
        {
          enable: true,
          isContainsPublicData: true,
          orderBy: 'orderCode',
          orderDir: 'Asc',
          pageIndex: 1,
          pageSize: 2000,
        },
        { __silentError: true },
      ),
    );

    settings.value = normalizeSettingList(result);
    resetDraftState(settings.value);
    ensureActiveTabs();
  } catch (error) {
    console.error(error);
    // 只展示服务端面向用户的提示，不把异常详情或堆栈写入页面。
    const publicMessage = getApiErrorMessage(error);
    errorMessage.value =
      publicMessage === '发生服务器异常'
        ? props.loadErrorMessage
        : `${props.loadErrorMessage}：${publicMessage}`;
    notifyApiErrorOnce(error);
  } finally {
    loading.value = false;
  }
}

function getItemKey(item: TenantSettingItem) {
  return getSettingKey(item);
}

function getValue(item: TenantSettingItem) {
  return draftValues[getItemKey(item)];
}

function getValuePreview(item: TenantSettingItem) {
  return formatSettingValuePreview(getValue(item));
}

function getValueInlinePreview(item: TenantSettingItem) {
  return formatSettingValueInlinePreview(getValue(item));
}

function isItemChanged(item: TenantSettingItem) {
  const key = getItemKey(item);
  return (
    !!key &&
    !!item.id &&
    isSettingEditable(item) &&
    isSettingValueChanged(item, draftValues[key], originalValues[key] ?? '')
  );
}

function isItemSaving(item: TenantSettingItem) {
  return !!savingKeys[getItemKey(item)];
}

function openItemEditor(item: TenantSettingItem) {
  if (
    !isSettingEditable(item) ||
    isItemSaving(item) ||
    editValueSubmitting.value
  ) {
    return;
  }

  editValueMode.value = 'edit';
  editValueItem.value = item;
  editValueFormState.value = {
    ...item,
    valueContent: getValue(item),
  };
  editValueModalOpen.value = true;
}

function openItemPreview(item: TenantSettingItem) {
  editValueMode.value = 'view';
  editValueItem.value = item;
  editValueFormState.value = {
    ...item,
    valueContent: getValue(item),
  };
  editValueModalOpen.value = true;
}

async function saveEditValue() {
  const item = editValueItem.value;
  if (!item) {
    return;
  }

  if (!canSaveEditValue.value) {
    return;
  }

  const key = getItemKey(item);
  if (!key || !item.id || !isSettingEditable(item)) {
    return;
  }

  const nextValue = editValueFormState.value.valueContent;
  draftValues[key] = nextValue;

  if (!isItemChanged(item)) {
    editValueModalOpen.value = false;
    return;
  }

  editValueSubmitting.value = true;
  savingKeys[key] = true;

  try {
    await (props.service || settingService).update(
      buildTenantSettingUpdatePayload(item, nextValue),
    );
    message.success(`${getSettingDisplayName(item)}保存成功`);
    editValueModalOpen.value = false;
    await loadSettings();
  } finally {
    editValueSubmitting.value = false;
    delete savingKeys[key];
  }
}

watch(categories, ensureActiveTabs, { immediate: true });

onMounted(() => {
  loadSettings();
});
</script>

<template>
  <Page
    auto-content-height
    height-offset="2rem"
    content-class="!bg-card !m-4 !p-4 min-w-0 !overflow-hidden rounded-lg"
  >
    <div class="relative flex h-full min-h-0 flex-col gap-2">
      <div
        class="bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3"
      >
        <div class="flex items-center gap-2 text-sm">
          <span class="text-foreground font-medium">
            {{ props.title }}({{ settings.length }})
          </span>
          <Tag v-if="changedSettings.length > 0" color="warning">
            待保存 {{ changedSettings.length }}
          </Tag>
        </div>
        <Tooltip title="刷新">
          <Button
            :loading="loading"
            aria-label="刷新"
            shape="circle"
            type="text"
            @click="loadSettings"
          >
            <template #icon>
              <IconifyIcon class="size-4" icon="lucide:refresh-cw" />
            </template>
          </Button>
        </Tooltip>
      </div>

      <Spin :spinning="loading" class="min-h-0 flex-1">
        <Empty
          v-if="!loading && !hasSettings"
          :description="errorMessage || props.emptyDescription"
        >
          <Button v-if="errorMessage" size="small" @click="loadSettings">
            重试
          </Button>
        </Empty>

        <Tabs
          v-else
          v-model:active-key="activeCategoryKey"
          class="tenant-setting-category-tabs"
        >
          <Tabs.TabPane
            v-for="category in categories"
            :key="category.key"
            :tab="category.name"
          >
            <Tabs
              v-model:active-key="activeGroupKeys[category.key]"
              class="tenant-setting-group-tabs"
              tab-position="left"
            >
              <Tabs.TabPane
                v-for="group in category.groups"
                :key="group.key"
                :tab="group.name"
              >
                <div class="tenant-setting-items-grid">
                  <div
                    v-for="item in group.settings"
                    :key="getItemKey(item)"
                    class="tenant-setting-item bg-card"
                  >
                    <div class="tenant-setting-item-header">
                      <div class="min-w-0">
                        <Tooltip :title="getSettingDisplayName(item)">
                          <div class="tenant-setting-item-title">
                            {{ getSettingDisplayName(item) }}
                          </div>
                        </Tooltip>
                        <Tooltip v-if="item.code" :title="item.code">
                          <div class="tenant-setting-item-code">
                            编码：{{ item.code }}
                          </div>
                        </Tooltip>
                      </div>
                      <div class="tenant-setting-item-tags">
                        <Tag v-if="service">{{ scopeNames[scopeFor(item)] }}</Tag>
                        <Tag
                          v-if="item.valueType"
                          class="tenant-setting-type-tag"
                        >
                          {{ item.valueType }}
                        </Tag>
                        <Tag v-if="!isSettingEditable(item)" color="default">
                          只读
                        </Tag>
                        <Tag v-if="isItemSaving(item)" color="processing">
                          保存中
                        </Tag>
                      </div>
                    </div>

                    <div class="tenant-setting-item-control">
                      <Tooltip
                        :mouse-enter-delay="1.5"
                        overlay-class-name="tenant-setting-value-tooltip"
                        :title="getValuePreview(item)"
                      >
                        <div class="tenant-setting-value-preview">
                          {{ getValueInlinePreview(item) }}
                        </div>
                      </Tooltip>

                      <div class="tenant-setting-item-actions">
                        <Button block @click="openItemPreview(item)">
                          <IconifyIcon class="size-4" icon="lucide:eye" />
                          查看
                        </Button>
                        <Button
                          block
                          :disabled="
                            !isSettingEditable(item) ||
                            isItemSaving(item) ||
                            editValueSubmitting
                          "
                          @click="openItemEditor(item)"
                        >
                          <IconifyIcon class="size-4" icon="lucide:pencil" />
                          编辑
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </Tabs.TabPane>
            </Tabs>
          </Tabs.TabPane>
        </Tabs>
      </Spin>
    </div>

    <Modal
      v-model:open="editValueModalOpen"
      :body-style="editValueModalBodyStyle"
      :confirm-loading="editValueSubmitting"
      destroy-on-close
      :footer="editValueReadonly ? null : undefined"
      :mask-closable="false"
      ok-text="保存"
      :title="editValueTitle"
      :width="modalLength(editValueModalWidth)"
      @ok="saveEditValue"
    >
      <div class="tenant-setting-edit-form">
        <div class="text-foreground text-sm font-medium">值</div>
        <SettingValueContentField
          :disabled="editValueReadonly"
          :form-state="editValueFormState"
          inline
        />
      </div>
    </Modal>
  </Page>
</template>

<style scoped>
.tenant-setting-category-tabs :deep(.ant-tabs-content-holder) {
  min-height: 0;
}

.tenant-setting-category-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0.75rem;
}

.tenant-setting-group-tabs :deep(.ant-tabs-tabpane) {
  padding-left: 0.75rem;
}

.tenant-setting-group-tabs :deep(.ant-tabs-nav) {
  min-width: 7.5rem;
}

.tenant-setting-group-tabs :deep(.ant-tabs-tab) {
  margin-top: 0;
  padding: 0.5rem 0.75rem;
}

.tenant-setting-items-grid {
  display: grid;
  grid-template-columns: repeat(
    auto-fill,
    minmax(max(13.125rem, calc((100% - 4.5rem) / 7)), 1fr)
  );
  gap: 0.75rem;
  align-items: start;
}

.tenant-setting-item {
  min-width: 0;
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  padding: 0.75rem;
}

.tenant-setting-item-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: start;
  min-height: 2.875rem;
  margin-bottom: 0.5rem;
}

.tenant-setting-item-title {
  overflow: hidden;
  color: hsl(var(--foreground));
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.375rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tenant-setting-item-code {
  overflow: hidden;
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
  line-height: 1.25rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tenant-setting-item-tags {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.25rem;
}

.tenant-setting-item-tags :deep(.ant-tag) {
  margin-inline-end: 0;
}

.tenant-setting-item-tags :deep(.tenant-setting-type-tag) {
  border-color: hsl(var(--primary));
  background: hsl(var(--primary) / 10%);
  color: hsl(var(--primary));
}

.tenant-setting-item-remark {
  display: block;
  overflow: hidden;
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
  line-height: 1.25rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tenant-setting-item-control {
  display: grid;
  gap: 0.5rem;
}

.tenant-setting-item-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.tenant-setting-value-preview {
  min-width: 0;
  overflow: hidden;
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  background: hsl(var(--background));
  color: hsl(var(--foreground));
  font-size: 0.8125rem;
  line-height: 1.25rem;
  padding: 0.3125rem 0.5rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:global(.tenant-setting-value-tooltip .ant-tooltip-inner) {
  max-width: min(40rem, calc(100vw - 3rem));
}

.tenant-setting-edit-form {
  display: grid;
  gap: 0.5rem;
  width: 100%;
}

@media (max-width: 768px) {
  .tenant-setting-items-grid {
    grid-template-columns: 1fr;
  }
}
</style>
