<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { Button, Modal, message } from 'ant-design-vue';
import type { ReportReader, ReportRuntimePage } from '../report-runtime';
import {
  defaults,
  optionsFor,
  printableGraph,
  pageNumbers,
  personal,
  validate,
  validColumns,
  type Job,
  type PrintTemplate,
  type PrintSource,
  type Sheet,
  type SourceData,
} from './print-types';
import { paperColor } from './print-color';
import { resolveChartTheme } from '../visuals/theme';
import { printRead } from './print-read';
import { browserPrint, renderPage } from './print-svg';
import { fonts } from './print-fonts';
import fontLicense from '@yudaocode/univer-pdf-fonts/OFL.txt?raw';
import PrintColumns from './print-columns.vue';
import PrintOptions from './print-options.vue';

const props = defineProps<{
  sources: PrintSource[];
  reader: ReportReader;
  page: ReportRuntimePage;
  target?: string;
  pdf?: boolean;
  user: string;
  org: string;
  orgId?: string;
  code?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const base = { ...defaults(), ...props.page.printTemplate };
let organization = props.org;
async function resolveOrg() {
  if (organization || !props.orgId) return;
  try {
    const { rbacService } =
      await import('@levin/admin-framework/framework-commons/app/api/rbac-service');
    const tree = await rbacService.fetchAuthorizedOrgTree({
      assembleTree: true,
    });
    const nodes: Record<string, unknown>[] = [...tree];
    const seen = new Set();
    while (nodes.length) {
      const n = nodes.pop()!;
      if (!n || seen.has(n)) continue;
      seen.add(n);
      if (n.id === props.orgId && typeof n.name === 'string') {
        organization = n.name;
        break;
      }
      if (Array.isArray(n.children)) nodes.push(...n.children);
    }
  } catch {
    /* 只使用经授权的组织名称。 */
  }
}
const template = ref({ ...base });
const entries = ref(
  props.sources.map((source) => {
    const c = source.component;
    return {
      id: c.id,
      title: c.title,
      selected: (!props.target || props.target === c.id) && !!source.result,
      available: !!source.result,
      options: optionsFor(c),
      labels: Object.fromEntries(
        (c.outputFieldIds ?? []).map((id, i) => [id, c.columns[i]!]),
      ),
      sheet: !!c.sheet,
      graph: printableGraph(c),
      decoration: c.type === 'DECORATION',
    };
  }),
);
const retain = ref(false);
const current = ref(false),
  range = ref(''),
  pageIndex = ref(0),
  preview = ref<HTMLDivElement>();
const pages = shallowRef<Sheet[]>([]);
const progress = ref(''),
  failure = ref(''),
  saving = ref(false),
  generating = ref(false);
const selected = computed(() =>
  entries.value.filter((item) => item.selected && item.available),
);
let epoch = 0,
  disposed = false,
  controller: AbortController | undefined,
  worker: Worker | undefined,
  timer: ReturnType<typeof setTimeout> | undefined;
let verify: (() => Promise<void>) | undefined;
let record: { id: string; optimisticLock: number } | undefined;
const ready = ref(false);
const categoryName = '报表打印偏好';
const service = async () =>
  (await import('../../../api/user-personal-setting-service'))
    .userPersonalSettingService;
const preferenceReady = ref(false);
async function preferences() {
  if (!props.code) return;
  const api = await service();
  const result = (await api.list(
    { personalOnly: true, code: props.code, categoryName, pageIndex: 1, pageSize: 2 },
    { __silentError: true },
  )) as {
    items: {
      id: string;
      code: string;
      valueContent: string;
      optimisticLock: number;
    }[];
  };
  if (disposed) return;
  if (!Array.isArray(result.items) || result.items.length > 1) throw Error();
  const row = result.items[0];
  if (row) {
    if (row.code !== props.code || !Number.isInteger(row.optimisticLock))
      throw Error();
    record = { id: row.id, optimisticLock: row.optimisticLock };
    const data = JSON.parse(row.valueContent);
    const next = { ...base, ...personal(data.template) };
    validate(next);
    for (const k of [
      'gray',
      'background',
      'metadata',
      'filters',
      'showTitle',
      'pageNumbers',
    ] as const)
      if (typeof next[k] !== 'boolean') throw Error();
    template.value = next;
    current.value = data.current === true;
    retain.value = data.retain === true;
    if (
      !props.target &&
      data.version === props.page.snapshotId &&
      Array.isArray(data.ids) &&
      data.ids.length &&
      data.ids.every((id: string) =>
        entries.value.some((e) => e.id === id && e.available),
      )
    ) {
      for (const entry of entries.value)
        entry.selected = data.ids.includes(entry.id);
    }
  }
  preferenceReady.value = true;
}
async function persist(reset = false) {
  if (!props.code || saving.value) return;
  saving.value = true;
  try {
    const api = await service();
    if (disposed) return;
    if (reset) {
      if (record) await api.delete({ id: record.id });
      record = undefined;
      template.value = { ...base };
      current.value = false;
      retain.value = false;
      for (const entry of entries.value)
        entry.selected =
          entry.available && (!props.target || entry.id === props.target);
    } else {
      validate(template.value);
      if (!selected.value.length) throw Error();
      const valueContent = JSON.stringify({
        version: props.page.snapshotId,
        template: personal(template.value),
        current: current.value,
        retain: retain.value,
        ids: selected.value.map((e) => e.id),
      });
      if (record) await api.update({ ...record, valueContent });
      else
        await api.create({
          categoryName,
          code: props.code,
          valueType: 'Text',
          valueContent,
          enable: true,
          editable: true,
        });
      await preferences();
    }
    message.success(reset ? '已恢复打印模板' : '已保存个人打印偏好');
  } catch {
    message.warning('打印偏好未确认，请重新打开后核对');
  } finally {
    saving.value = false;
  }
}
function cancel() {
  epoch++;
  clearTimeout(timer);
  controller?.abort();
  worker?.terminate();
  progress.value = '';
  generating.value = false;
  verify = undefined;
  pages.value = [];
  preview.value?.replaceChildren();
}
function close() {
  cancel();
  disposed = true;
  emit('close');
}
function fail(e: unknown) {
  cancel();
  failure.value =
    e instanceof Error ? e.message : '打印数据已变化或当前无权访问';
}
function draw() {
  const s = pages.value[pageIndex.value];
  if (!preview.value || !s) return;
  try {
    preview.value.replaceChildren(renderPage(s, template.value));
  } catch (e) {
    fail(e);
  }
}
watch(pageIndex, draw);
function summary(parts: SourceData[]) {
  const values = new Set<string>();
  for (const { component: c, params } of parts) {
    for (const param of [
      ...props.page.parameters,
      ...(c.localParameters ?? []),
    ]) {
      const raw = params[param.key];
      if (!raw) continue;
      const value = param.choices?.find((x) => x.value === raw)?.label ?? raw;
      values.add(
        (c.localParameters?.includes(param) ? c.title + ' · ' : '') +
          (param.title || param.key) +
          ' = ' +
          value,
      );
    }
  }
  return [...values].join('    ');
}
const cached = new Map<string, SourceData>();
async function generate() {
  cancel();
  failure.value = '';
  const serial = epoch;
  const signal = (controller = new AbortController()).signal;
  const valid = () => serial === epoch && !disposed;
  try {
    validate(template.value);
    if (!selected.value.length) throw Error('请选择需要打印的组件');
    if (selected.value.some((e) => !validColumns(e.options)))
      throw Error('请检查分组列是否可打印，列宽应在 36 至 480 像素之间');
    const parts: SourceData[] = [];

    let count = 0,
      chars = 0,
      rows = 0;
    const live = new Set(selected.value.map((i) => i.id + ':' + current.value));
    for (const key of cached.keys()) if (!live.has(key)) cached.delete(key);
    for (const entry of selected.value) {
      const key = entry.id + ':' + current.value;
      let result = cached.get(key);
      if (!result) {
        const reader = printRead(
          props.reader,
          props.page.snapshotId!,
          signal,
          (s) => {
            if (valid()) progress.value = s;
          },
        );
        const source = props.sources.find((s) => s.component.id === entry.id)!;
        const data = await reader.collect(
          source,
          copy(entry.options),
          current.value,
        );
        if (!valid()) return;
        result = data;
        cached.set(key, result);
      }
      const data = { ...result, options: copy(entry.options) };
      count += data.file.rows.length * data.file.columns.length;
      rows += data.file.rows.length;
      chars += JSON.stringify(data.file).length;
      if (count > 600000 || rows > 100000 || chars > 12000000)
        throw Error('整份报表超过打印容量，请缩小范围');
      parts.push(data);
    }
    const recheck = async () => {
      if (!valid()) throw Error('已取消');
      progress.value = '正在复核打印权限';
      try {
        await props.reader.verify?.();
      } catch {
        throw Error('报表状态或权限已变化，请重新打开报表');
      }
      for (const part of parts) {
        if (part.component.type === 'DECORATION') continue;
        const read = printRead(
          props.reader,
          props.page.snapshotId!,
          signal,
          () => {},
        );
        await read.confirm(part);
      }
      if (!valid()) throw Error('已取消');
    };
    verify = recheck;
    progress.value = '正在排版';
    const t = copy(template.value);
    if (base.forced)
      Object.assign(t, {
        forced: true,
        watermark: base.watermark,
        angle: base.angle,
        opacity: base.opacity,
      });
    const systemColor = resolveChartTheme();
    const job: Job = {
      // Worker 无法读取页面主题。排版前固定颜色，让预览和 PDF 共用同一份结果。
      systemColor,
      chartTheme: props.page.styleDefaults?.chartTheme ?? (props.page.styleDefaults?.chartColor ? undefined : {preset:'default'}),
      chartBackground: props.page.styleDefaults?.chartBackground,
      themeColor: resolveChartTheme(props.page.styleDefaults?.chartColor),
      template: t,
      parts,
      color:
        retain.value && t.background
          ? paperColor(props.page.background, systemColor)
          : undefined,
      layout: props.page.layoutRows,
      values: {
        title: props.page.title,
        user: props.user,
        org: organization,
        time: new Date().toLocaleString('zh-CN', { hour12: false }),
        filters: summary(parts),
      },
    };
    worker = new Worker(new URL('./print-layout.worker', import.meta.url), {
      type: 'module',
    });
    worker.onerror = () => {
      if (valid()) fail(Error('排版失败，请减少数据量或刷新页面'));
    };
    worker.onmessage = async ({ data }) => {
      if (!valid()) return;
      if (data.progress) {
        progress.value = data.progress;
        return;
      }
      worker?.terminate();
      if (data.error) {
        fail(Error(data.error));
        return;
      }
      pages.value = data.sheets;
      pageIndex.value = 0;
      progress.value = '';
      await nextTick();
      if (valid()) draw();
    };
    worker.postMessage(copy(job));
  } catch (e) {
    if (valid()) fail(e);
  }
}
function refresh() {
  cached.clear();
  void generate();
}
watch(
  [template, entries, current, retain],
  () => {
    if (!ready.value || disposed) return;
    cancel();
    timer = setTimeout(generate, 350);
  },
  { deep: true, flush: 'sync' },
);
onMounted(async () => {
  progress.value = '正在读取个人偏好';
  try {
    await Promise.all([resolveOrg(), preferences()]);
  } catch {
    message.warning('偏好不可用，使用报表打印模板');
  }
  if (!disposed) {
    ready.value = true;
    void generate();
  }
});
onBeforeUnmount(() => {
  disposed = true;
  cancel();
  cached.clear();
});
async function buildFile(
  sheets: Sheet[],
  t: PrintTemplate,
  valid: () => boolean,
) {
  // ECharts 矢量和图片需要浏览器 DOM，纯表格文档直接在 Worker 内完成字体子集与 PDF 编码。
  if (sheets.some((page) => page.draw.some((d) => d.image || d.chart))) {
    const { createPdf } = await import('./print-pdf');
    if (!valid()) throw Error('已取消');
    return createPdf(
      sheets,
      t,
      (s) => {
        if (valid()) progress.value = s;
      },
      valid,
    );
  }
  return new Promise<Blob>((resolve, reject) => {
    const fileWorker = new Worker(
      new URL('./print-file.worker', import.meta.url),
      { type: 'module' },
    );
    worker = fileWorker;
    const abort = () => {
      fileWorker.terminate();
      reject(Error('已取消'));
    };
    const signal = controller!.signal;
    signal.addEventListener('abort', abort, { once: true });
    const done = () => {
      signal.removeEventListener('abort', abort);
      fileWorker.terminate();
    };
    fileWorker.onerror = () => {
      done();
      reject(Error('PDF 生成失败，请重试'));
    };
    fileWorker.onmessage = ({ data }) => {
      if (data.progress) {
        if (valid()) progress.value = data.progress;
        return;
      }
      done();
      if (data.error) reject(Error(data.error));
      else resolve(data.file);
    };
    fileWorker.postMessage({ sheets, template: t, fonts:fonts() });
  });
}
async function output(pdf: boolean) {
  if (!verify || generating.value || !pages.value.length) return;
  const serial = epoch,
    valid = () => !disposed && serial === epoch,
    check = verify;
  let picked: Sheet[];
  try {
    picked = pageNumbers(range.value, pages.value.length).map(
      (i) => pages.value[i]!,
    );
  } catch (e) {
    message.warning((e as Error).message);
    return;
  }
  generating.value = true;
  try {
    await check();
    if (!valid()) return;
    const t = { ...template.value };
    if (base.forced)
      Object.assign(t, {
        forced: true,
        watermark: base.watermark,
        angle: base.angle,
        opacity: base.opacity,
      });
    if (pdf) {
      progress.value = '加载 PDF 引擎';
      const file = await buildFile(picked, t, valid);
      if (!valid()) return;
      await check();
      if (!valid()) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download =
        (t.title || props.page.title || '报表').replace(/[\\/:*?"<>|]/g, '_') +
        '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } else {
      progress.value = '准备系统打印';
      await browserPrint(picked, t, check, valid);
    }
  } catch (e) {
    if (valid()) {
      cached.clear();
      fail(e);
    }
  } finally {
    if (valid()) {
      progress.value = '';
      generating.value = false;
    }
  }
}
</script>
<template>
  <Modal
    :open="true"
    :title="pdf ? '导出 PDF · 打印预览' : '打印预览'"
    width="95vw"
    :footer="null"
    :style="{ top: '3vh' }"
    :z-index="2500"
    @cancel="close"
  >
    <div class="tools">
      <input
        v-model="range"
        aria-label="打印页码"
        placeholder="全部页，或 1,3-5"
      />
      <Button :disabled="!pages.length || !!progress" @click="output(false)"
        >系统打印</Button
      >
      <Button
        type="primary"
        :disabled="!pages.length || !!progress"
        @click="output(true)"
        >下载 PDF</Button
      >
      <Button v-if="progress" @click="cancel">取消任务</Button
      ><span role="status">{{ progress }}</span>
      <Button v-if="!progress" @click="refresh">刷新预览</Button>
    </div>
    <div class="workspace">
      <aside>
        <fieldset :disabled="generating || !ready">
          <strong>打印范围</strong>
          <div class="tools">
            <button
              type="button"
              @click="entries.forEach((e) => (e.selected = e.available))"
            >
              全选</button
            ><button
              type="button"
              @click="entries.forEach((e) => (e.selected = false))"
            >
              清空
            </button>
            <label
              ><input
                type="radio"
                v-model="current"
                :value="false"
              />全部数据</label
            ><label
              ><input
                type="radio"
                v-model="current"
                :value="true"
              />当前页</label
            >
          </div>
          <div v-for="e in entries" :key="e.id" class="entry">
            <label
              ><input
                type="checkbox"
                v-model="e.selected"
                :disabled="!e.available"
              />
              {{ e.title }} {{ e.available ? '' : '（未加载或无权限）' }}</label
            >
            <details v-if="e.selected && !e.decoration">
              <summary>列与分页</summary>
              <PrintColumns
                :labels="e.labels"
                :options="e.options"
                :graph="e.graph"
                :sheet="e.sheet"
              />
            </details>
          </div>
          <label
            ><input type="checkbox" v-model="retain" />保留报表背景配色</label
          >
          <PrintOptions :value="template" :locked="base.forced" />
          <div v-if="code && preferenceReady" class="tools">
            <Button size="small" :loading="saving" @click="persist()"
              >保存个人偏好</Button
            ><Button size="small" :disabled="saving" @click="persist(true)"
              >恢复模板</Button
            >
          </div>
          <details class="license">
            <summary>中文字体许可</summary>
            <pre>{{ fontLicense }}</pre>
          </details>
        </fieldset>
      </aside>
      <main>
        <div v-if="failure" role="alert" class="text-destructive p-4">
          {{ failure }}
        </div>
        <div ref="preview" class="sheet"></div>
        <div v-if="pages.length" class="pager">
          <Button :disabled="pageIndex === 0" @click="pageIndex--"
            >上一页</Button
          >
          第 {{ pageIndex + 1 }} 页 / 共 {{ pages.length }} 页
          <Button
            :disabled="pageIndex + 1 === pages.length"
            @click="pageIndex++"
            >下一页</Button
          >
        </div>
      </main>
    </div>
  </Modal>
</template>
<style scoped>
.workspace {
  display: grid;
  grid-template-columns: minmax(20.3125rem, 29%) minmax(0, 1fr);
  height: 75vh;
  gap: 0.875rem;
}
.tools,
.pager {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5625rem;
  padding: 0.5rem 0;
}
.tools button {
  cursor: pointer;
}
.tools input:not([type]) {
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.3125rem;
  padding: 0.3125rem;
}
aside,
main {
  overflow: auto;
  padding-right: 0.5rem;
}
.license pre {
  white-space: pre-wrap;
  font-size: 0.6875rem;
}
.entry {
  border-bottom: 1px solid hsl(var(--border));
  padding: 0.375rem 0;
}
summary {
  cursor: pointer;
  color: hsl(var(--primary));
}
main {
  background: #e5e9ef;
  padding: 1rem;
  border-radius: 0.375rem;
}
.sheet :deep(> svg) {
  width: 100%;
  height: auto;
  background: white;
  box-shadow: 0 0.1875rem 0.75rem #0002;
  display: block;
}
.pager {
  position: sticky;
  bottom: 0;
  justify-content: center;
  color: #334155;
  background: #e5e9efef;
}
@media (max-width: 760px) {
  .workspace {
    display: block;
    overflow: auto;
  }
  aside {
    max-height: 38vh;
  }
  main {
    max-height: 55vh;
  }
}
</style>
