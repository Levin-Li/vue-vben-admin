<script setup lang="ts">
import type {
  ReportManagementInfo,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { ReportPreviewService } from '../../api/report-preview-service';
import type { PageOperation } from '@levin/admin-framework/framework-commons/shared/page-operations';
import { usePageOperations } from '@levin/admin-framework/framework-commons/shared/page-operations';
import {
  computed,
  ref,
  watch,
  onDeactivated,
  onActivated,
  onBeforeUnmount,
} from 'vue';
import { useRoute } from 'vue-router';
import {
  buildCharts,
  describeSources,
  format,
  previewSummary,
  publicField,
  timeBounds,
} from '../report-center/quick-chart';
import { newReportDesign } from '../report-center/report-design';
import { tenantReportSource } from '../../report-agent-boundary';

const props = defineProps<{
  design: ReportPageDesign;
  catalog: ReportSourceCatalog;
  draft: ReportManagementInfo;
  viewer: ReportPreviewService;
  enabled: boolean;
  canRead: boolean;
  dirty: boolean;
  context: string;
  tenant?: string;
}>();
const emit = defineEmits<{ replace: [value: ReportPageDesign] }>();
const route = useRoute(),
  active = ref(true),
  busy = ref(false);
const query = ref(''),
  json = ref(''),
  status = ref(''),
  expanded = ref(false);
const boundary = computed(() =>
  JSON.stringify([
    props.context,
    props.draft.reportId,
    props.draft.definitionVersion,
    props.tenant,
  ]),
);
const revision = computed(() =>
  JSON.stringify([boundary.value, props.design, props.enabled, props.canRead]),
);
let serial = 0;
function clear() {
  serial++;
  status.value = '';
  json.value = '';
  query.value = '';
  busy.value = false;
}
watch(boundary, clear, { flush: 'sync' });
watch(
  revision,
  () => {
    serial++;
    status.value = '';
    busy.value = false;
  },
  { flush: 'sync' },
);
onDeactivated(() => {
  active.value = false;
  clear();
});
onActivated(() => {
  active.value = true;
});
onBeforeUnmount(clear);
const available = () =>
  active.value &&
  props.enabled &&
  !busy.value &&
  !tenantReportSource(props.design);
function lookup(value: string) {
  query.value = value;
  expanded.value = true;
  const queries = value.split(/[;；]/).map(v => v.trim()).filter(Boolean);
  if (queries.length > 6) { status.value = '最多同时检索6个来源'; return false; }
  status.value = (queries.length ? queries : ['']).map(q => describeSources(props.catalog, q)).join('\n');
}
function apply() {
  if (!available()) return false;
  expanded.value = true;
  try {
    const next = buildCharts(props.design, props.catalog, json.value);
    emit('replace', next);
    json.value = '';
    status.value = '已更新本地工作副本，请核实后使用原“保存设计”。';
  } catch (e) {
    status.value = e instanceof Error ? e.message : '请检查输入格式';
    return false;
  }
}
function configuration() {
  return props.design.components
    .filter((c) => !c.queryOnly)
    .slice(0, 12)
    .map((c) => {
      const d = props.design.datasets.find((item) => item.id === c.dataset);
      if (!d || d.dataSourceId || d.sharedDatasetId) return c.title;
      return [
        c.title,
        d.root,
        d.relations,
        d.fields.map((f) => [f.source + '.' + f.name, f.aggregation]),
        d.filterMatch ?? 'ALL',
        d.filters.map((f) => [
          f.groupPath,
          f.source + '.' + f.name,
          f.operator,
          f.context ??
            f.parameter ??
            (typeof f.literal === 'string' &&
            props.catalog.sources
              .find((s) => s.id === f.source)
              ?.fields.some(
                (field) =>
                  field.id === f.name &&
                  [
                    'ENUM',
                    'BOOLEAN',
                    'INTEGER',
                    'DECIMAL',
                    'DATE',
                    'DATETIME',
                  ].includes(field.type),
              ) &&
            /^[\p{L}\d:. -]{1,40}$/u.test(f.literal) &&
            !/\d{9}|sk-/i.test(f.literal)
              ? f.literal
              : '受限或其他值'),
        ]),
        d.having?.map((h) => [h.fieldId, h.operator, h.literal]),
      ];
    });
}
async function preview(checkOnly: boolean, guard?: () => void) {
  if (!available() || !props.canRead || (!checkOnly && props.dirty))
    return false;
  const token = ++serial,
    current = revision.value;
  expanded.value = true;
  busy.value = true;
  const check = () => {
    guard?.();
    if (
      !active.value ||
      token !== serial ||
      revision.value !== current ||
      !props.canRead ||
      !props.enabled
    )
      throw Error('上下文已变化');
  };
  const draft = props.draft;
  const version = {
    reportId: draft.reportId,
    expectedDefinitionVersion: draft.definitionVersion,
    expectedLock: draft.optimisticLock,
    ...(props.tenant ? { tenantId: props.tenant } : {}),
  };
  let reason = '请核对版本、预览权限、必填参数和数据范围';
  try {
    let design = draft.draft;
    if (checkOnly) {
      try {
        design = buildCharts(
          newReportDesign(draft.name),
          props.catalog,
          json.value,
        );
      } catch (e) {
        reason = e instanceof Error ? e.message : '配置不符';
        throw e;
      }
    }
    if (!design || tenantReportSource(design)) throw Error('不可用');
    const request = { ...version, design };
    const page = checkOnly
      ? await props.viewer.workingPage(request)
      : await props.viewer.page(version);
    check();
    if (page.agentRestricted !== false) throw Error('来源受限');
    if (
      page.snapshotId &&
      page.snapshotId !== String(version.expectedDefinitionVersion)
    )
      throw Error('版本已变化');
    if (page.parameters.some((p) => p.required || p.requiredForAll)) {
      reason = '存在必填条件，请在预览中填写';
      throw Error('缺少参数');
    }
    const out: string[] = [];
    for (const c of page.components
      .filter((c) => !c.queryOnly && c.type !== 'DECORATION')
      .slice(0, 12)) {
      const chart = design.components.find(
        (x) => x.id === c.id && !x.queryOnly,
      );
      const dataset = design.datasets.find((d) => d.id === chart?.dataset);
      if (
        !chart ||
        chart.combine ||
        !dataset ||
        dataset.sharedDatasetId ||
        dataset.dataSourceId ||
        c.outputRestricted ||
        c.localParameters?.some((p) => p.required) ||
        !dataset.fields.some((f) => f.aggregation !== 'NONE') ||
        dataset.fields.some(
          (f) =>
            !props.catalog.sources
              .find((s) => s.id === f.source)
              ?.fields.some((col) => col.id === f.name && publicField(col)),
        ) ||
        dataset.fields.some((f) => f.formula || f.branches || f.analysis) ||
        !c.outputFieldIds?.length ||
        !['BAR', 'LINE', 'PIE', 'TABLE'].includes(c.type)
      ) {
        out.push(c.title + '：不支持快捷核对，未验证');
        continue;
      }
      try {
        check();
        const {
          result: r,
          file,
          ...stats
        } = await props.viewer.previewSlice(
          version,
          checkOnly ? design : undefined,
          {
            componentId: c.id,
            parameters: {},
            pageIndex: 1,
            pageSize: 100,
            requestId: crypto.randomUUID(),
          },
          new AbortController().signal,
        );
        check();
        if (
          !r ||
          file ||
          stats.pageIndex !== 1 ||
          stats.pageSize !== 100 ||
          !Number.isSafeInteger(stats.total) ||
          stats.total < 0 ||
          r.snapshotId !== String(version.expectedDefinitionVersion) ||
          JSON.stringify(c.outputFieldIds) !==
            JSON.stringify(r.outputFieldIds) ||
          r.pivot
        )
          throw Error('输出版本或列变化');
        out.push(c.title + ' ' + previewSummary({ ...r, stats }, c.columns));
      } catch {
        check();
        out.push(c.title + '：结果受限、查询失败或版本不符，未验证');
      }
    }
    check();
    status.value =
      (checkOnly
        ? '独立试算（不保存）'
        : '已保存版本 ' + draft.definitionVersion) +
      ' ' +
      timeBounds(design) +
      '\n' +
      (out.join('\n') || '无可核对组件') +
      (page.components.length > 12 ? '\n仅前12张，其他未验证' : '');
  } catch {
    if (token === serial) status.value = '未核实。' + reason;
    return false;
  } finally {
    if (token === serial) busy.value = false;
  }
}
const hint =
  '快捷制图支持多图、嵌套条件、关联和汇总后筛选。检索来源和字段输入业务词或来源标识即可得到字段、枚举和可用关联，同一来源无需逐列查询。填写图表配置 JSON 后，追加图表到工作副本才改变设计。独立试算只读，可用不同口径交叉核验。保存设计后可读取已保存图表实际汇总。';
usePageOperations(() => {
  if (
    [
      ...document.querySelectorAll(
        '[role=dialog],.ant-modal,.ant-drawer-content,.ant-popconfirm',
      ),
    ].some(
      (el) =>
        el.getClientRects().length &&
        !el.closest('.agent-panel,.agent-floating-window'),
    )
  )
    return;
  if (
    !available() ||
    !route.path ||
    String(route.query.reportId) !== props.draft.reportId
  )
    return;
  const actions: PageOperation[] = [
    {
      key: 'catalog',
      label: '检索来源和字段',
      kind: '输入',
      format:
        '填业务名称或来源标识，关联字段可另查目标来源；来源标识 空格 字段词可缩小范围；分号分隔可同时检索多个来源',
      readOnly: true,
      run: (v) => lookup(v ?? ''),
    },
    {
      key: 'spec',
      label: '图表配置 JSON',
      kind: '输入',
      format,
      maxLength: 12000,
      structured: true,
      structuredScope: revision.value,
      readOnly: true,
      run: (v) => {
        json.value = v ?? '';
        expanded.value = true;
        try {
          const trial = buildCharts(
            newReportDesign(props.draft.name),
            props.catalog,
            json.value,
          );
          status.value =
            '已校验 ' +
            trial.components.length +
            ' 张图的输入格式。还未改变设计。可追加图表或独立试算。生效时间条件：' +
            (timeBounds(trial) || '无固定日期');
        } catch (e) {
          status.value =
            '配置未通过：' + (e instanceof Error ? e.message : '请重填');
          return false;
        }
      },
    },
    {
      key: 'inspect',
      composable: true,
      label: '检查工作副本',
      readOnly: true,
      run: () => {
        expanded.value = true;
        status.value = JSON.stringify(configuration());
      },
    },
  ];
  if (json.value) {
    actions.push({
      key: 'append',
      composable: true,
      label: '追加图表到工作副本',
      readOnly: true,
      run: apply,
    });
    if (props.canRead)
      actions.push({
        key: 'trial',
      composable: true,
        label: '独立试算配置（不保存）',
        readOnly: true,
        run: (_, guard) => preview(true, guard),
      });
  }
  if (props.canRead && !props.dirty)
    actions.push({
      key: 'results',
      composable: true,
      label: '读取已保存图表实际汇总',
      readOnly: true,
      run: (_, guard) => preview(false, guard),
    });
  return {
    path: route.path,
    title: props.draft.name,
    revision: JSON.stringify([revision.value, json.value]),
    actions: actions.map(action=>({...action,referenceScope:revision.value})),
    feedback: status.value,
    summary: [
      '版本 ' +
        props.draft.definitionVersion +
        (props.dirty ? ' 有未保存修改' : ' 已保存'),
      hint,
      JSON.stringify(configuration()),
    ].join('\n'),
  };
});
</script>
<template>
  <div
    v-if="!tenantReportSource(design)"
    data-agent-exclude="shared-query-controls"
    class="quick-charts"
  >
    <button
      type="button"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? '收起' : '展开' }}快捷制图与数据核对
    </button>
    <div v-if="expanded">
      <p>{{ hint }}</p>
      <input
        v-model="query"
        placeholder="业务名称或来源标识"
        aria-label="检索来源和字段"
      />
      <button type="button" :disabled="!available()" @click="lookup(query)">
        检索来源和字段
      </button>
      <details>
        <summary>配置格式</summary>
        {{ format }}
      </details>
      <textarea
        v-model="json"
        aria-label="图表配置 JSON"
        rows="4"
        maxlength="12000"
        placeholder="填写一张图或多张图的 JSON 数组"
      />
      <button type="button" :disabled="!available() || !json" @click="apply">
        追加图表到工作副本
      </button>
      <button
        type="button"
        :disabled="!available()"
        @click="status = JSON.stringify(configuration())"
      >
        检查工作副本
      </button>
      <button
        type="button"
        :disabled="!available() || !json || !canRead"
        @click="preview(true)"
      >
        独立试算配置（不保存）
      </button>
      <button
        type="button"
        :disabled="!available() || dirty || !canRead"
        @click="preview(false)"
      >
        读取已保存图表实际汇总
      </button>
      <pre aria-live="polite">{{ busy ? '正在查询…' : status }}</pre>
    </div>
  </div>
</template>
<style scoped>
.quick-charts {
  padding: 0.5rem 1rem;
  background: var(--background);
  border-bottom: 1px solid var(--border);
}
.quick-charts button {
  color: var(--primary);
  margin-right: 1rem;
  padding: 0.25rem 0;
}
.quick-charts button:disabled {
  opacity: 0.55;
}
.quick-charts input,
.quick-charts textarea {
  border: 1px solid var(--border);
  padding: 0.4rem;
  background: transparent;
}
.quick-charts textarea,
.quick-charts pre {
  display: block;
  width: 100%;
  max-height: 10rem;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
