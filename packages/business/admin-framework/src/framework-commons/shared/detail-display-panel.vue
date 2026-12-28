<script setup lang="ts">
import {vUiLocal} from './ui-semantics';
import type { ListBeautifyCellConfig } from './list-beautify';
import type { DetailDisplayEntry } from './detail-display';
import type { CrudFieldConfig, CrudPageDisplayGroupConfig } from './types';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { JsonViewer } from '@vben/common-ui';
import { ChevronDown } from '@vben/runtime/icons';

import {
  Button,
  Checkbox,
  Modal,
  QRCode,
  Space,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import { DEFAULT_CONTENT_MODAL_BODY_STYLE } from './config-helpers';
import { getFormFieldColumnSpan } from './crud-form-layout';
import { getCrudGroupTitleClass } from './crud-group-display';
import { getCrudMoneyUnitHint } from './crud-money-display';
import { CRUD_TOOLTIP_MOUSE_ENTER_DELAY } from './crud-tooltip-preview';
import {
  formatDetailDisplayValue,
  isLargeDetailDisplayField as isLargeDisplayField,
  formatDetailJsonText,
  isDetailJsonValue,
  isEmptyDetailValue,
} from './detail-display';
import DetailMediaField from './detail-media-field.vue';
import ListBeautifyCell from './list-beautify-cell.vue';
import { getEnumValueDescription } from './enum-option-presentation';
import { isListBeautifyEmptyValue } from './list-beautify';

import './crud-group-display.css';
import { useTableDesignPixels } from './design-scale';

const qrPixels = useTableDesignPixels();

const props = defineProps<{
  entries: DetailDisplayEntry[];
  beautify?: (entry: DetailDisplayEntry) => ListBeautifyCellConfig | undefined;
  drawerColumns?: number;
  hideEmptyValues?: boolean;
}>();
const emit = defineEmits<{ 'update:hideEmptyValues': [value: boolean] }>();

const panel = ref<HTMLElement>();
const hideEmptyValues = computed({
  get: () => props.hideEmptyValues === true,
  set: (value) => emit('update:hideEmptyValues', value),
});
const jsonViewerOpen = ref(false);
const jsonViewerTitle = ref('');
const jsonViewerValue = ref<any>(null);
const collapsedGroups = reactive<Record<string, boolean>>({});
const expandedEntries = reactive<Record<string, boolean>>({});
const overflowingEntries = reactive<Record<string, boolean>>({});
let resizeObserver: ResizeObserver | undefined;

const sections = computed(() => {
  const values: Array<{
    displayStyle?: CrudPageDisplayGroupConfig['displayStyle'];
    entries: DetailDisplayEntry[];
  beautify?: (entry: DetailDisplayEntry) => ListBeautifyCellConfig | undefined;
    key: string;
    title?: string;
  }> = [];
  const byKey = new Map<string, (typeof values)[number]>();
  for (const entry of props.entries) {
    if (hideEmptyValues.value && isEmptyDetailValue(entry.value, entry.field))
      continue;
    const group = entry.field?.displayGroup;
    const key = group?.key || '__ungrouped';
    let section = byKey.get(key);
    if (!section) {
      section = {
        entries: [],
        key,
        title: group?.title,
        displayStyle: group?.displayStyle,
      };
      byKey.set(key, section);
      values.push(section);
    }
    section.entries.push(entry);
  }
  return values;
});

// 和实际渲染共用分组及空值过滤，收起分组的内容不参与抽屉定宽。
const layoutFields = computed<CrudFieldConfig[]>(() =>
  sections.value.flatMap((section) => collapsedGroups[section.key] ? [] :
    section.entries.map((entry, index) => ({
      ...entry.field,
      key: entry.key,
      label: entry.label,
      fullRow: Boolean(isLargeDisplayField(entry.field, entry.value)),
      layoutNewRow: index === 0 || entry.field?.layoutNewRow,
    })),
  ),
);
defineExpose({ element:panel, layoutFields, sourceEntries:computed(()=>props.entries), collapsedGroups, expandedEntries });

function drawerItemStyle(entry: DetailDisplayEntry) {
  const field = entry.field;
  if (!props.drawerColumns || !field || isLargeDisplayField(field, entry.value)) return;
  const span = getFormFieldColumnSpan(field, props.drawerColumns);
  return {
    gridColumnStart: field.layoutNewRow ? '1' : undefined,
    gridColumnEnd: span > 1 ? `span ${span}` : undefined,
  };
}

function measureOverflow() {
  panel.value
    ?.querySelectorAll<HTMLElement>('[data-detail-key]')
    .forEach((element) => {
      const key = element.dataset.detailKey!;
      if (!element.clientHeight) return;

      // 两行摘要加按钮已占三行，只有全文更高时折叠才节省空间。
      const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
      const needsToggle = lineHeight > 0 && element.scrollHeight > 3 * lineHeight + 1;
      overflowingEntries[key] = needsToggle;
      if (!needsToggle) delete expandedEntries[key];
    });
}

watch(
  () => props.entries,
  async () => {
    for (const state of [
      collapsedGroups,
      expandedEntries,
      overflowingEntries,
    ]) {
      for (const key of Object.keys(state)) delete state[key];
    }
    for (const section of sections.value) {
      collapsedGroups[section.key] =
        section.entries[0]?.field?.displayGroup?.defaultExpanded === false;
    }
    jsonViewerOpen.value = false;
    await nextTick();
    measureOverflow();
  },
  { immediate: true },
);

onMounted(() => {
  resizeObserver = new ResizeObserver(measureOverflow);
  if (panel.value) resizeObserver.observe(panel.value);
  measureOverflow();
});
onBeforeUnmount(() => resizeObserver?.disconnect());

async function toggleGroup(key: string) {
  collapsedGroups[key] = !collapsedGroups[key];
  await nextTick();
  measureOverflow();
}

async function toggleEntry(key: string) {
  expandedEntries[key] = !expandedEntries[key];
  await nextTick();
  measureOverflow();
}


function openJsonViewer(entry: DetailDisplayEntry) {
  jsonViewerTitle.value = entry.label;
  jsonViewerValue.value = entry.value;
  jsonViewerOpen.value = true;
}

function formatArrayItem(entry: DetailDisplayEntry, value: unknown) {
  return formatDetailDisplayValue({ ...entry, kind: 'scalar', value });
}
</script>

<template>
  <div ref="panel" class="detail-display-panel" :class="{ 'detail-drawer-panel': drawerColumns }">
    <div
      v-if="sections.length === 0"
      class="text-muted-foreground py-8 text-center"
      role="status"
    >
      暂无可展示内容
    </div>
    <section
      v-for="section in sections"
      :key="section.key"
      class="detail-section"
    >
      <div
        v-if="section.title"
        class="detail-section-heading"
        :class="getCrudGroupTitleClass(section.displayStyle)"
      >
        <h3 class="vben-crud-group-title">{{ section.title }}</h3>
        <Button
          type="text"
          size="small"
          :aria-label="`${collapsedGroups[section.key] ? '展开' : '收起'}${section.title}`"
          :aria-expanded="!collapsedGroups[section.key]"
          v-ui-local
          data-test="detail-group-toggle"
          @click="toggleGroup(section.key)"
        >
          <template #icon>
            <ChevronDown
              class="detail-toggle-icon"
              :class="{ 'is-expanded': !collapsedGroups[section.key] }"
              aria-hidden="true"
            />
          </template>
          {{ collapsedGroups[section.key] ? '展开' : '收起' }}
        </Button>
      </div>
      <dl
        v-show="!collapsedGroups[section.key]"
        class="detail-grid"
        :style="drawerColumns ? { gridTemplateColumns: `repeat(${drawerColumns}, minmax(0, 1fr))` } : undefined"
      >
        <div
          v-for="entry in section.entries"
          :key="entry.key"
          class="detail-entry"
          :style="drawerItemStyle(entry)"
          :class="{
            'detail-entry-full': isLargeDisplayField(entry.field, entry.value),
          }"
          data-test="detail-display-entry"
        >
          <dt class="detail-label">{{ entry.label }}</dt>
          <dd class="detail-value"
            :data-enum-description="getEnumValueDescription(entry.field?.options, entry.value)"
            :tabindex="getEnumValueDescription(entry.field?.options, entry.value) ? 0 : undefined"
          >
            <div
              v-if="isEmptyDetailValue(entry.value, entry.field)"
              class="text-muted-foreground"
              data-test="detail-display-value"
            >
              {{
                entry.kind === 'json'
                  ? formatDetailJsonText(entry.value).trim() || '—'
                  : '-'
              }}
            </div>
            <DetailMediaField
              v-else-if="
                entry.field?.type === 'image' || entry.field?.type === 'file'
              "
              :label="entry.label"
              :type="entry.field.type"
              :value="entry.value"
            />
            <div v-else-if="isDetailJsonValue(entry)" class="detail-json">
              <div
                class="detail-json-preview line-clamp-2"
                data-test="detail-display-value"
              >
                {{ formatDetailJsonText(entry.value) }}
              </div>
              <Button size="small" @click="openJsonViewer(entry)">
                查看 JSON
              </Button>
            </div>
            <div v-else-if="entry.kind === 'qrcode'" class="detail-qrcode">
              <QRCode
                :size="qrPixels(168)"
                :value="String(entry.value)"
                data-test="detail-display-qrcode"
              />
            </div>
            <span v-else-if="isListBeautifyEmptyValue(entry.value)" data-test="detail-display-value">-</span>
            <ListBeautifyCell
              v-else-if="beautify?.(entry)"
              v-bind="beautify(entry)!"
              data-test="detail-display-value"
            />
            <Space
              v-else-if="
                entry.kind === 'array' &&
                (entry.field?.type === 'tags' || entry.field?.multiple)
              "
              class="detail-array-tags"
              data-test="detail-display-array"
              :size="[4, 4]"
              wrap
            >
              <Tag v-for="item in entry.value" :key="String(item)">
                {{ formatArrayItem(entry, item) }}
              </Tag>
            </Space>
            <template v-else>
              <Tooltip
                :mouse-enter-delay="CRUD_TOOLTIP_MOUSE_ENTER_DELAY"
                overlay-class-name="crud-detail-display-tooltip"
                :trigger="entry.summaryId ? ['hover', 'focus'] : ['hover']"
                :title="
                  entry.summaryId || getCrudMoneyUnitHint(entry.field, entry.value) ||
                  (overflowingEntries[entry.key]
                    ? '点击展开全文查看完整内容'
                    : undefined)
                "
              >
                <div
                  class="detail-text"
                  :class="{
                    'line-clamp-2': overflowingEntries[entry.key] && !expandedEntries[entry.key],
                    'detail-text--summary': entry.summaryId,
                  }"
                  :data-detail-key="entry.key"
                  :tabindex="entry.summaryId ? 0 : undefined"
                  data-test="detail-display-value"
                >
                  <template v-if="entry.summaryParts">
                    <template v-for="(part, index) in entry.summaryParts" :key="part.id">
                      <span v-if="index > 0">, </span><span :class="{ 'line-through': part.disabled }">{{ part.label }}</span>
                    </template>
                  </template>
                  <template v-else>{{ formatDetailDisplayValue(entry) }}</template>
                </div>
              </Tooltip>
              <Button
                v-if="overflowingEntries[entry.key]"
                class="detail-expand"
                type="link"
                size="small"
                :aria-label="`${expandedEntries[entry.key] ? '收起' : '展开全文'}：${entry.label}`"
                :aria-expanded="!!expandedEntries[entry.key]"
                v-ui-local
                data-test="detail-display-toggle"
                @click="toggleEntry(entry.key)"
              >
                <template #icon>
                  <ChevronDown
                    class="detail-toggle-icon"
                    :class="{ 'is-expanded': expandedEntries[entry.key] }"
                    aria-hidden="true"
                  />
                </template>
                {{ expandedEntries[entry.key] ? '收起' : '展开全文' }}
              </Button>
            </template>
          </dd>
        </div>
      </dl>
    </section>
  </div>

  <Modal
    v-model:open="jsonViewerOpen"
    :body-style="DEFAULT_CONTENT_MODAL_BODY_STYLE"
    :footer="null"
    :title="jsonViewerTitle"
    width="min(82vw, 80rem)"
  >
    <div class="max-h-[70vh] overflow-auto">
      <JsonViewer
        boxed
        copyable
        expanded
        :expand-depth="3"
        :value="jsonViewerValue"
      />
    </div>
  </Modal>
</template>

<style scoped>
.detail-display-panel {
  width: 100%;
  max-width: 63rem;
  margin-inline: auto;
  container-type: inline-size;
  color: hsl(var(--foreground));
}

.detail-drawer-panel {
  max-width: none;
}

.detail-drawer-panel .detail-grid {
  column-gap: 1rem;
}

.detail-section + .detail-section {
  margin-top: 1.5rem;
}

.detail-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.detail-section-heading h3 {
  display: flex;
  gap: 0.625rem;
  align-items: center;
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 3rem;
  margin: 0;
}

.detail-entry {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr);
  gap: 1rem;
  align-content: start;
  padding-block: 1rem;
  border-bottom: 1px solid hsl(var(--border) / 70%);
}

.detail-entry-full {
  grid-column: 1 / -1;
}

.detail-label,
.detail-value {
  min-width: 0;
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.5rem;
  overflow-wrap: anywhere;
}

.detail-label {
  font-weight: 400;
  color: hsl(var(--muted-foreground));
}

.detail-text,
.detail-json-preview {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.detail-text--summary {
  width: fit-content;
  max-width: 100%;
}

.detail-json {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
}

.detail-json-preview {
  flex: 1;
  min-width: 0;
  font-family: inherit;
  font-size: inherit;
  color: hsl(var(--muted-foreground));
}

.detail-json :deep(.ant-btn) {
  flex-shrink: 0;
}

.detail-toggle-icon {
  display: inline-block;
  width: 1rem;
  height: 1rem;
  margin-inline-end: 0.25rem;
  vertical-align: -0.1875rem;
  transition: transform 150ms ease;
}

.detail-toggle-icon.is-expanded {
  transform: rotate(180deg);
}

.detail-expand {
  height: auto;
  padding: 0;
  line-height: 1.5rem;
}

.detail-qrcode {
  padding-block: 0.25rem;
}

@container (width < 45rem) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@container (width < 25rem) {
  .detail-entry {
    grid-template-columns: 5rem minmax(0, 1fr);
    gap: 0.75rem;
    padding-block: 0.75rem;
  }

  .detail-json {
    flex-wrap: wrap;
  }

  .detail-json-preview {
    flex-basis: 100%;
  }
}

:global(.crud-detail-display-tooltip) {
  max-width: min(80vw, 20rem);
}
</style>
