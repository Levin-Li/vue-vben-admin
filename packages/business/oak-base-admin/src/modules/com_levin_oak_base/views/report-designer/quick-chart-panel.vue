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
  describeSources,
  format,
  previewSummary,
  publicField,
  timeBounds,
} from '../report-center/quick-chart';
import { destructive, editCharts, entries } from '../report-center/quick-edit';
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
const selected = ref(''),
  cached = ref('');
const query = ref(''),
  json = ref(''),
  status = ref(''),
  expanded = ref(false);
// 目录和设计都留在组件内。引用只携带当前实例和修订号，避免把整份目录串入每个控件。
const instance = crypto.randomUUID();
const generation = ref(0);
const revision = computed(() => instance + '-' + generation.value);
// 切换核对对象或修改待应用输入后，旧的操作编号不可再操作新的内容。
const operationEpoch = ref(0);
watch(
  [json, selected],
  () => {
    operationEpoch.value++;
  },
  { flush: 'sync' },
);
const operationScope = computed(
  () => revision.value + '-' + operationEpoch.value,
);
const boundary = () => [
  props.context,
  props.draft.reportId,
  props.draft.definitionVersion,
  props.draft.optimisticLock,
  props.tenant,
  props.catalog,
];
let serial = 0;
function clear() {
  serial++;
  status.value = '';
  json.value = '';
  query.value = '';
  selected.value = cached.value = '';
  busy.value = false;
}
watch(
  boundary,
  () => {
    generation.value++;
    clear();
  },
  { deep: true, flush: 'sync' },
);
watch(
  () => [props.design, props.enabled, props.canRead, props.dirty],
  () => {
    generation.value++;
    clear();
  },
  { deep: true, flush: 'sync' },
);
onDeactivated(() => {
  generation.value++;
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
  const queries = value
    .split(/[;；]/)
    .map((v) => v.trim())
    .filter(Boolean);
  if (queries.length > 6) {
    status.value = '最多同时检索6个来源';
    return false;
  }
  status.value = (queries.length ? queries : [''])
    .map((q) => describeSources(props.catalog, q))
    .join('\n');
}
const deletes = computed(() => destructive(json.value));
const editing = computed(() => {
  try {
    return entries(json.value).some((item) => 'operation' in item);
  } catch {
    return false;
  }
});
const applyLabel = computed(() =>
  deletes.value
    ? '删除并应用工作副本修改'
    : editing.value
      ? '应用工作副本修改'
      : '追加图表到工作副本',
);
function deletionMessage() {
  return (
    '确认删除工作副本中的目标？' +
    JSON.stringify(
      entries(json.value)
        .filter(
          (x) => x.operation === 'delete' || x.operation === 'deleteDataset',
        )
        .map((x) => x.source),
    )
  );
}
function confirmDelete() {
  return window.confirm(deletionMessage());
}
function apply(confirmed = false) {
  if (!available() || (deletes.value && !confirmed)) return false;
  expanded.value = true;
  try {
    const next = editCharts(props.design, props.catalog, json.value);
    emit('replace', next);
    json.value = '';
    status.value = '已更新本地工作副本，未写入服务端。';
  } catch (e) {
    status.value = e instanceof Error ? e.message : '请检查输入格式';
    return false;
  }
}
function selectChart(value: string) {
  expanded.value = true;
  selected.value = value.trim();
  cached.value = '';
  const hits = selectedCharts();
  if (!hits.length) {
    status.value = '图表不存在或重名，请用当前工作副本中的唯一标识';
    return false;
  }
  return inspectDesign();
}
function selectedCharts(design = props.design) {
  const charts = design.components.filter(
    (c) => !c.queryOnly && c.type !== 'DECORATION',
  );
  if (!selected.value) return charts;
  const exact = charts.filter((c) => c.id === selected.value);
  const matches = exact.length
    ? exact
    : charts.filter((c) => c.title === selected.value);
  return matches.length === 1 ? matches : [];
}
function inspectDesign() {
  if (!available()) return false;
  expanded.value = true;
  const charts = selectedCharts();
  status.value =
    JSON.stringify(configuration()) +
    (charts.length > 12 ? ' 仅前12张，可指定图表查看' : '');
  if (selected.value && !charts.length) {
    status.value = '目标图表不存在或不唯一，请重新选择';
    return false;
  }
}
const summary = computed(() => {
  const charts = props.design.components.filter(
    (c) => !c.queryOnly && c.type !== 'DECORATION',
  );
  const list = charts
    .slice(0, 12)
    .map((c) => [c.id, c.title, c.type, c.dataset]);
  const other = props.design.datasets
    .filter((d) => !charts.some((c) => c.dataset === d.id))
    .map((d) => d.id);
  return (
    '版本 ' +
    props.draft.definitionVersion +
    (props.dirty ? ' 有未保存修改' : ' 已保存') +
    (props.draft.draft ? '，已存图表 ' + props.draft.draft.components.filter(c=>!c.queryOnly&&c.type!=='DECORATION').length : '') +
    '，图表 ' +
    charts.length +
    '，数据集 ' +
    props.design.datasets.length +
    (list.length ? '，图表标识/标题/类型/数据集 ' + JSON.stringify(list) : '') +
    (charts.length > 12 ? '，其余按名称查看' : '') +
    (other.length ? '，其他数据集 ' + other.join('、') : '') +
    (selected.value ? '，当前选择 ' + selected.value : '')
  );
});
function configuration() {
  return selectedCharts()
    .slice(0, 12)
    .map((c) => {
      const d = props.design.datasets.find((item) => item.id === c.dataset);
      if (!d || d.dataSourceId || d.sharedDatasetId) return c.title;
      if (
        [...d.fields, ...d.filters].some(
          (f) =>
            !props.catalog.sources
              .find((s) => s.id === f.source)
              ?.fields.some((m) => m.id === f.name && publicField(m)),
        )
      )
        return [c.id, '部分字段受限，未展开'];
      return [
        c.id,
        c.title,
        c.type,
        c.position,
        d.id,
        d.root,
        d.relations,
        d.fields.map((f) => [f.source + '.' + f.name, f.aggregation,
          f.grain, f.sort, f.sortPriority, f.nulls]),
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
        { limit:d.limit, selected:c.selectedFields, pivotRows:c.pivot?.rowIds.length, plotMode:c.plotMode },
        d.having?.map((h) => [
          h.fieldId,
          h.operator,
          h.literal && /^-?\d{1,8}(?:\.\d{1,8})?$/.test(h.literal)
            ? h.literal
            : '受限或其他值',
        ]),
      ];
    });
}
async function preview(
  checkOnly: boolean,
  guard?: () => void,
  working = false,
) {
  const chosen = selected.value;
  const originalInput = json.value;
  cached.value = '';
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
      selected.value !== chosen ||
      (checkOnly && !working && json.value !== originalInput) ||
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
        design = working
          ? props.design
          : editCharts(
              editing.value ? props.design : newReportDesign(draft.name),
              props.catalog,
              json.value,
            );
      } catch (e) {
        reason = e instanceof Error ? e.message : '配置不符';
        throw e;
      }
    }
    if (!design || tenantReportSource(design)) throw Error('不可用');
    // 未保存的工作副本只在本地检查。实际 SQL 试算从数据集编辑器打开。
    if (checkOnly) {
      const targets = working ? selectedCharts(design) : design.components;
      if (!targets.length) throw Error('无可核对图表');
      status.value = '已检查本地配置，打开数据集可模拟执行 SQL。真实数据请先保存。';
      return true;
    }
    const page = await props.viewer.page(version);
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
    let complete = true;
    const visible = page.components.filter(
      (c) => !c.queryOnly && c.type !== 'DECORATION',
    );
    const targets =
      checkOnly && !working
        ? design.components.filter(
            (c) => !c.queryOnly && c.type !== 'DECORATION',
          )
        : selectedCharts(design);
    const requested = targets.slice(0, 12);
    const selectedIds = new Set(requested.map((c) => c.id));
    const matched = visible.filter((c) => selectedIds.has(c.id));
    if (
      !requested.length ||
      matched.length !== requested.length ||
      new Set(matched.map((c) => c.id)).size !== requested.length
    ) {
      reason = '组件缺失、重复或不可见，请刷新工作副本';
      throw Error(reason);
    }
    for (const c of matched) {
      const chart = design.components.find(
        (x) => x.id === c.id && !x.queryOnly,
      );
      const dataset = design.datasets.find((d) => d.id === chart?.dataset);
      if (
        !chart ||
        chart.combine ||
        !dataset ||
        dataset.sharedDatasetId ||
        (dataset.dataSourceId && dataset.dataSourceId !== '__system__') ||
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
        complete = false;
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
          undefined,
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
        // 固定投影的服务端列键按数据集原始下标生成，必须逐列同序对应。
        const matchedColumns = c.outputFieldIds.length === r?.outputFieldIds?.length &&
          c.outputFieldIds.every((id,index) => {
            const actual = r?.outputFieldIds?.[index];
            if (actual === id) return true;
            const position = dataset.fields.findIndex(field => field.fieldId === id);
            return !chart.chartSelection && position >= 0 && actual === 'field-' + position;
          });
        if (
          !r ||
          file ||
          stats.pageIndex !== 1 ||
          stats.pageSize !== 100 ||
          !Number.isSafeInteger(stats.total) ||
          stats.total < r.rows.length ||
          r.snapshotId !== String(version.expectedDefinitionVersion) ||
          !matchedColumns ||
          !!r.pivot !== !!chart.pivot
        )
          throw Error('输出版本或列变化');
        // 交叉表只取后端已经计算的完整维度层，不在页面归并或补零。
        const levels = r.pivot?.levels.filter(level =>
          level.axes.length===r.pivot!.rowCount+r.pivot!.columnCount &&
          level.axes.every((axis,i)=>axis===i));
        if (r.pivot && (levels?.length!==1 || r.pivot.rowCount!==chart.pivot?.rowIds.length ||
            r.pivot.columnCount!==chart.pivot?.columnIds.length)) throw Error('交叉表维度不完整');
        const rows = levels?.[0]?.values ?? r.rows;
        const line = previewSummary({ ...r, rows, stats }, c.columns);
        if (!line.startsWith('完整查询结果')) complete = false;
        const ranking = dataset.fields.filter(f=>f.sort)
          .sort((a,b)=>(a.sortPriority??65)-(b.sortPriority??65))
          .map(f=>[f.fieldId,f.sort,f.nulls].filter(Boolean).join(' '));
        const order = ranking.length?' 排序 '+ranking.join('、')+(dataset.limit?' 前 '+dataset.limit+' 项':''):'';
        out.push(c.title + order + ' ' + line);
      } catch {
        check();
        complete = false;
        out.push(c.title + '：结果受限、查询失败或版本不符，未验证');
      }
    }
    check();
    status.value =
      (checkOnly
        ? working
          ? '工作副本试算（不保存）'
          : '独立试算（不保存）'
        : '已保存版本 ' + draft.definitionVersion) +
      ' ' +
      timeBounds({
        ...design,
        datasets: design.datasets.filter((d) =>
          requested.some((c) => c.dataset === d.id),
        ),
      }) +
      '\n' +
      (out.join('\n') || '无可核对组件') +
      (targets.length > 12 ? '\n仅前12张，其他未验证' : '');
    if (!checkOnly && complete && targets.length <= 12)
      cached.value = status.value;
  } catch {
    if (token === serial) status.value = '未核实。' + reason;
    return false;
  } finally {
    if (token === serial) busy.value = false;
  }
}
const hint =
  '名称或标识检索，空格加字段词、type:类型、use:SUM、relations 或 enum:字段，#2 续读。指定图表后检查和试算只看该图，留空查看全部。应用只改变工作副本，保存沿用原入口。';
const editFormat =
  '编辑项 {operation:update|duplicate|reference|delete|deleteDataset,source:图表标识或数据集标识,changes:{title,type,group,grain,metric,metrics,sort,limit,where,dateRange,having,columns,position,showTable}}。reference 引用已有数据集。where 替换开头整日范围以外的条件，dateRange 替换开头整日范围；addWhere 追加且条件，replaceFilter:{index,condition} 修改单项，removeFilter 传从零起的下标。sort、limit、having 用 null 清除。删除须确认。';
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
        '名称或标识，空格加字段词、type:类型、use:SUM、relations 或 enum:字段，#2 续读。分号可并查多个来源',
      readOnly: true,
      run: (v) => lookup(v ?? ''),
    },
    {
      key: 'spec',
      label: '图表配置 JSON',
      kind: '输入',
      format: format + editFormat,
      maxLength: 12000,
      structured: true,
      structuredScope: revision.value,
      readOnly: true,
      run: (v) => {
        json.value = v ?? '';
        expanded.value = true;
        try {
          const trial = editCharts(
            editing.value ? props.design : newReportDesign(props.draft.name),
            props.catalog,
            json.value,
          );
          status.value =
            '已校验 ' +
            entries(json.value).length +
            ' 项，尚未改变设计。可用“' +
            applyLabel.value +
            '”或独立试算。生效时间条件：' +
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
      run: inspectDesign,
    },
  ];
  if (selectedCharts(props.design).length || selected.value) {
    actions.push({
      key: 'chart',
      kind: '输入',
      label: '指定核对图表',
      format: '图表标识或唯一标题，留空重置',
      display: selected.value,
      readOnly: true,
      run: (v) => selectChart(v ?? ''),
    });
    if (props.canRead)
      actions.push({
        key: 'working',
        label: '检查当前工作副本',
        composable: true,
        readOnly: true,
        run: (_, guard) => preview(true, guard, true),
      });
    if (cached.value && props.canRead && !props.dirty)
      actions.push({
        key: 'cached',
        label: '查看上次汇总快照',
        readOnly: true,
        run: () => {
          status.value = '历史快照，实时核对请重新查询。' + cached.value;
        },
      });
  }
  if (json.value) {
    actions.push({
      key: 'append',
      composable: !deletes.value,
      label: applyLabel.value,
      confirm: deletes.value ? deletionMessage() : undefined,
      readOnly: !deletes.value,
      run: () => apply(true),
    });
    if (props.canRead)
      actions.push({
        key: 'trial',
        composable: true,
        label: '检查配置（不保存）',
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
    revision: operationScope.value,
    actions: actions.map((action) => ({
      ...action,
      referenceScope: operationScope.value,
    })),
    feedback: status.value,
    summary: summary.value,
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
        {{ format }} {{ editFormat }}
      </details>
      <textarea
        v-model="json"
        :disabled="!available()"
        aria-label="图表配置 JSON"
        rows="4"
        maxlength="12000"
        placeholder="填写一张图或多张图的 JSON 数组"
      />
      <button
        type="button"
        :disabled="!available() || !json"
        @click="apply(!deletes || confirmDelete())"
      >
        {{ applyLabel }}
      </button>
      <button type="button" :disabled="!available()" @click="inspectDesign">
        检查工作副本
      </button>
      <button
        type="button"
        :disabled="!available() || !json || !canRead"
        @click="preview(true)"
      >
        检查配置（不保存）
      </button>
      <button
        type="button"
        :disabled="!available() || dirty || !canRead"
        @click="preview(false)"
      >
        读取已保存图表实际汇总
      </button>
      <p>{{ summary }}</p>
      <input
        :value="selected"
        aria-label="指定核对图表"
        placeholder="图表标识或标题，留空全部"
        :disabled="!available()"
        @change="selectChart(($event.target as HTMLInputElement).value)"
      />
      <button
        type="button"
        :disabled="!available() || !canRead"
        @click="preview(true, undefined, true)"
      >
        检查当前工作副本
      </button>
      <button
        v-if="cached && canRead && !dirty"
        type="button"
        :disabled="!available()"
        @click="status = '历史快照，实时核对请重新查询。' + cached"
      >
        查看上次汇总快照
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
