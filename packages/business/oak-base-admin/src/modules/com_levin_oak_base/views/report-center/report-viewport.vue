<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';
import {
  mountReportViewport,
  presets,
  screenSettings,
} from './report-viewport';

const props = defineProps<{ owner?: string; source?: string }>();
const emit = defineEmits<{ close: []; ready: [HTMLElement]; fit: [boolean] }>();
const shell = ref<HTMLElement>(),
  stage = ref<HTMLElement>(),
  frame = ref<HTMLIFrameElement>();
const settings = reactive(screenSettings());
const area = reactive({ width: 0, height: 0 });
const metrics = reactive({ root: 16, zoom: 1 });
const immersive = ref(false);
const fitPage = ref(false);
const fullscreen = ref(false),
  warning = ref('');
const storageKey = props.owner
  ? `report-viewport:v1:${props.owner}`
  : undefined;
const host = reactive({ width: window.innerWidth, height: window.innerHeight });
function follow() {
  host.width = window.innerWidth;
  host.height = window.innerHeight;
}
const viewport = computed(() => {
  const match = presets.find(([w, h]) => settings.preset === `${w}x${h}`);
  const [w, h] =
    settings.preset === 'follow'
      ? [host.width, host.height]
      : (match ?? [settings.width, settings.height]);
  return settings.turn ? { width: h, height: w } : { width: w, height: h };
});
const ratio = computed(() =>
  settings.fit
    ? Math.min(
        1,
        area.width / viewport.value.width,
        area.height / viewport.value.height,
      )
    : settings.percent / 100,
);
const observer = new ResizeObserver(() => {
  if (!stage.value) return;
  const padding = parseFloat(getComputedStyle(stage.value).paddingLeft) * 2;
  area.width = Math.max(1, stage.value.clientWidth - padding);
  area.height = Math.max(1, stage.value.clientHeight - padding);
});
let mounted: ReturnType<typeof mountReportViewport> | undefined;
const issues = ref<string[]>([]);
let targets: HTMLElement[] = [];
let marked: HTMLElement | undefined;
function clearMark() {
  if (marked) marked.removeAttribute('data-layout-warning');
  marked = undefined;
}
function locate(index: number) {
  clearMark();
  marked = targets[index];
  marked?.setAttribute('data-layout-warning', '');
  marked?.scrollIntoView({ block: 'center', inline: 'nearest' });
}
function inspect() {
  clearMark();
  const doc = frame.value?.contentDocument;
  if (!doc) return;
  const labels: string[] = [];
  targets = [];
  const cards = doc.querySelectorAll<HTMLElement>(
    '.report-card,.design-preview-card,.report-layout-group,.report-parameters',
  );
  for (const el of cards) {
    const rect = el.getBoundingClientRect();
    if (!rect.width) continue;
    const plot = el.querySelector<HTMLElement>('.report-plot');
    const root = parseFloat(
      doc.defaultView!.getComputedStyle(doc.documentElement).fontSize,
    );
    const reason =
      rect.left < -1 ||
      rect.right > viewport.value.width + 1 ||
      el.scrollWidth > el.clientWidth + 1
        ? '横向溢出'
        : el.scrollHeight > el.clientHeight + 1
          ? '高度不足'
          : !el.matches('.report-layout-group') &&
              plot &&
              plot.clientWidth < root * 10
            ? '图表过窄'
            : [
                  ...el.querySelectorAll<HTMLElement>(
                    'button,.report-card-title,.design-preview-title',
                  ),
                ].some(
                  (item) =>
                    item.clientWidth && item.scrollWidth > item.clientWidth + 1,
                )
              ? '文字或按钮截断'
              : '';
    if (reason) {
      targets.push(el);
      labels.push(
        (el
          .querySelector('.report-card-title,.design-preview-title')
          ?.textContent?.trim()
          .slice(0, 28) || '容器') +
          ' · ' +
          reason,
      );
    }
  }
  issues.value = labels.length ? labels : ['未发现可测量的溢出'];
}
watch(viewport, () => {
  clearMark();
  issues.value = [];
  targets = [];
});
function ready() {
  const view = frame.value?.contentWindow;
  if (!view || mounted) return;
  const warningStyle = view.document.createElement('style');
  warningStyle.textContent =
    '[data-layout-warning]{outline:.2rem solid #e45d27!important;outline-offset:-.2rem}';
  view.document.head.appendChild(warningStyle);
  mounted = mountReportViewport(view, (root, zoom) =>
    Object.assign(metrics, { root, zoom }),
  );
  view.addEventListener('keydown', escape);
  emit('ready', mounted.target);
}
function changeNumber(event: Event, key: 'width' | 'height' | 'percent') {
  const input = event.target as HTMLInputElement;
  const n = input.valueAsNumber;
  if (Number.isFinite(n))
    settings[key] = Math.min(
      Number(input.max),
      Math.max(Number(input.min), Math.round(n)),
    );
  input.value = String(settings[key]);
  if (key === 'percent') settings.fit = false;
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape' && !document.fullscreenElement) {
    if (immersive.value) immersive.value = false;
    else emit('close');
  }
}
function onFull() {
  fullscreen.value = document.fullscreenElement === shell.value;
}
async function toggleFull() {
  if (immersive.value) {
    immersive.value = false;
    return;
  }
  try {
    if (fullscreen.value) await document.exitFullscreen();
    else await shell.value?.requestFullscreen();
  } catch {
    immersive.value = true;
  }
}
onMounted(() => {
  try {
    if (storageKey)
      Object.assign(
        settings,
        screenSettings(JSON.parse(localStorage.getItem(storageKey) ?? 'null')),
      );
  } catch {
    warning.value = '无法读取本机偏好，使用默认视口。';
  }
  if (stage.value) observer.observe(stage.value);
  window.addEventListener('resize', follow);
  document.addEventListener('fullscreenchange', onFull);
  document.addEventListener('keydown', escape);
  shell.value?.focus();
});
watch(settings, () => {
  try {
    if (storageKey) localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    warning.value = '本次设置仅在当前窗口生效。';
  }
});
onBeforeUnmount(() => {
  mounted?.dispose();
  frame.value?.contentWindow?.removeEventListener('keydown', escape);
  observer.disconnect();
  window.removeEventListener('resize', follow);
  document.removeEventListener('fullscreenchange', onFull);
  document.removeEventListener('keydown', escape);
});
</script>
<template>
  <Teleport to="body">
    <div
      ref="shell"
      role="dialog"
      aria-label="分辨率模拟预览"
      aria-modal="true"
      tabindex="-1"
      class="viewport-shell"
    >
      <button v-if="immersive || fullscreen" class="leave" @click="toggleFull">
        {{ immersive ? '退出页内全屏' : '退出全屏' }}
      </button>
      <header v-show="!immersive && !fullscreen">
        <strong>模拟预览</strong>
        <button
          v-if="!source"
          :aria-pressed="fitPage"
          @click="
            fitPage = !fitPage;
            emit('fit', fitPage);
          "
        >
          {{ fitPage ? '退出一屏' : '一屏展示' }}
        </button>
        <button @click="inspect">检查溢出</button>
        <select
          v-model="settings.preset"
          aria-label="模拟分辨率"
          @change="settings.turn = false"
        >
          <option value="follow">跟随窗口</option>
          <option v-for="[w, h] in presets" :key="w" :value="`${w}x${h}`">
            {{ w === 390 ? '手机 ' : w === 768 ? '平板 ' : '' }}{{ w }} ×
            {{ h }}
          </option>
          <option value="custom">自定义</option>
        </select>
        <template v-if="settings.preset === 'custom'">
          <input
            type="number"
            min="240"
            max="8192"
            aria-label="模拟宽度"
            :value="settings.width"
            @change="changeNumber($event, 'width')"
          />
          ×
          <input
            type="number"
            min="240"
            max="8192"
            aria-label="模拟高度"
            :value="settings.height"
            @change="changeNumber($event, 'height')"
          />
        </template>
        <button @click="settings.turn = !settings.turn">切换横竖屏</button>
        <button :aria-pressed="settings.fit" @click="settings.fit = true">
          适应画布
        </button>
        <button
          @click="
            settings.fit = false;
            settings.percent = 100;
          "
        >
          原始比例
        </button>
        <label
          >显示
          <input
            type="number"
            min="5"
            max="200"
            aria-label="手动预览比例"
            :value="
              settings.fit ? Number((ratio * 100).toFixed(1)) : settings.percent
            "
            @change="changeNumber($event, 'percent')"
          />%</label
        >
        <button @click="toggleFull">
          {{ fullscreen ? '退出全屏' : '全屏' }}
        </button>
        <button class="exit" @click="emit('close')">关闭预览</button>
      </header>
      <div class="metrics" v-if="area.width && !immersive && !fullscreen">
        {{ viewport.width }} × {{ viewport.height }} · 根字号
        {{ Number(metrics.root.toFixed(2)) }}px · 界面缩放
        {{ Math.round(metrics.zoom * 100) }}% · 预览比例
        {{ Number((ratio * 100).toFixed(1)) }}% · {{ source || '示例数据' }}
        {{ warning }}
      </div>
      <div
        v-if="issues.length && !fullscreen && !immersive"
        class="issues"
        aria-live="polite"
      >
        <button v-for="(issue, i) in issues" :key="i" @click="locate(i)">
          {{ issue }}
        </button>
        <button
          @click="
            clearMark();
            issues = [];
          "
        >
          收起结果
        </button>
      </div>
      <div ref="stage" class="stage">
        <div
          v-if="area.width"
          class="sheet"
          :style="{
            width: viewport.width * ratio + 'px',
            height: viewport.height * ratio + 'px',
          }"
        >
          <iframe
            ref="frame"
            title="报表模拟视口"
            srcdoc="<!doctype html><html><head></head><body></body></html>"
            :width="viewport.width"
            :height="viewport.height"
            :style="{ transform: `scale(${ratio})` }"
            @load="ready"
          ></iframe>
        </div>
      </div>
    </div>
  </Teleport>
</template>
<style scoped>
.viewport-shell {
  position: fixed;
  inset: 0;
  z-index: 10050;
  display: flex;
  flex-direction: column;
  color: hsl(var(--foreground));
  background: hsl(var(--background));
  outline: none;
}
header,
.metrics {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.625rem 1rem;
}
header {
  max-height: 35%;
  overflow: auto;
}
button,
input,
select {
  background: hsl(var(--background));
  color: inherit;
  padding: 0.32rem 0.6rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.35rem;
  max-width: 100%;
}
input {
  width: 5.25rem;
}
button[aria-pressed='true'],
.exit {
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
}
.exit {
  margin-inline-start: auto;
}
.metrics {
  padding-block: 0.24rem;
  font-size: 0.8rem;
  background: hsl(var(--muted));
  font-variant-numeric: tabular-nums;
}
.leave {
  position: absolute;
  right: 0.75rem;
  top: 0.75rem;
  z-index: 1;
}
.stage {
  zoom: calc(1 / var(--admin-interface-scale, 1));
  min-height: 0;
  flex: 1;
  overflow: auto;
  background: #64748b33;
  padding: 0.75rem;
}
.sheet {
  position: relative;
  overflow: hidden;
  margin: auto;
  box-shadow: 0 0 0 1px #64748b55;
}
iframe {
  position: absolute;
  inset: 0;
  transform-origin: top left;
  border: 0;
  max-width: none;
  background: white;
}
.issues {
  display: flex;
  gap: 0.5rem;
  padding: 0.5rem;
  overflow: auto;
  flex-shrink: 0;
  white-space: nowrap;
  max-height: 20%;
}
</style>
