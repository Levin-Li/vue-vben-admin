<script setup lang="ts">
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Button, Input, Modal, Popover, message } from 'ant-design-vue';
import type { ReportRuntimePage, createReportRuntime } from './report-runtime';
import {
  capturePreset,
  parameters,
  periods,
  resolvePeriod,
  type Snapshot,
  type Collection,
  type Preset,
  type Dynamic,
  type Period,
} from './report-presets';
const service = async () =>
  (await import('../../api/user-personal-setting-service'))
    .userPersonalSettingService;

const props = defineProps<{
  code: string;
  pending?:boolean;
  page: ReportRuntimePage;
  state: ReturnType<typeof createReportRuntime>['state'];
  apply: (s?: Snapshot) => void;
}>();
const emit=defineEmits<{mode:[value:'AUTO'|'MANUAL'|undefined]}>();
const category = '报表筛选方案';
const collection = ref<Collection>({ items: [] });
const current = ref('');
const selected = computed(() =>
  collection.value.items.find((p) => p.id === current.value),
);
const busy = ref(true),
  loaded = ref(false),
  error = ref(''),
  name = ref(''),
  layout = ref(false);
const editing = ref<'new' | 'rename' | 'update' | ''>('');
const dynamic = ref<Dynamic>({});
const dates = computed(() =>
  parameters(props.page).filter((p) => p.type.startsWith('DATE')),
);
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const manage = ref(false);
let active = true;
let record: { id: string; optimisticLock: number } | undefined;
onBeforeUnmount(() => {
  active = false;
});

async function read() {
  const settings = await service();
  if (!active) return;
  const result = (await settings.list(
    { personalOnly: true, code: props.code, categoryName: category, pageIndex: 1, pageSize: 2 },
    { __silentError: true },
  )) as {
    items?: {
      code: string;
  pending?:boolean;
      id: string;
      optimisticLock: number;
      valueContent: string;
    }[];
  };
  if (!active) return;
  if (!Array.isArray(result?.items) || result.items.length > 1) throw Error();
  const item = result.items[0];
  if (
    item &&
    (item.code !== props.code ||
      !item.id ||
      !Number.isInteger(item.optimisticLock))
  )
    throw Error();
  const stored: Collection = item
    ? JSON.parse(item.valueContent)
    : { items: [] };
  if (
    !Array.isArray(stored.items) ||
    stored.items.some(
      (p) => !p?.id || typeof p.name !== 'string' || !p.snapshot,
    ) ||
    new Set(stored.items.map((p) => p.id)).size !== stored.items.length
  )
    throw Error();
  if (stored.defaultId && !stored.items.some((p) => p.id === stored.defaultId))
    throw Error();
  if(stored.queryMode!==undefined&&!['AUTO','MANUAL'].includes(stored.queryMode))throw Error();
  collection.value = stored;
  emit('mode',stored.queryMode);
  record = item && { id: item.id, optimisticLock: item.optimisticLock };
  loaded.value = true;
}
function choose(id: string) {
  if (!active) return;
  const preset = collection.value.items.find((item) => item.id === id);
  try {
    if (id && !preset) throw Error();
    props.apply(preset?.snapshot);
    current.value = id;
    error.value = '';
  } catch {
    error.value =
      '方案已失效，请检查报表版本、权限、字段及必填条件。已停止应用，原条件保持不变。';
  }
}
async function load() {
  busy.value = true;
  try {
    await read();
    if (active) choose(collection.value.defaultId ?? '');
  } catch {
    error.value = '个人方案读取失败，请重试或手动恢复设计默认值。';
  } finally {
    busy.value = false;
  }
}
onMounted(load);
async function save(next: Collection) {
  if (busy.value || !active || !loaded.value) return false;
  busy.value = true;
  try {
    next.items.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const settings = await service();
    if (!active) return false;
    const valueContent = JSON.stringify(next);
    if (!next.items.length && !next.queryMode && record) await settings.delete({ id: record.id });
    else if (record) await settings.update({ ...record, valueContent });
    else
      await settings.create({
        categoryName: category,
        code: props.code,
        valueType: 'Text',
        valueContent,
        enable: true,
        editable: true,
      });
    if (!active) return false;
    await read();
    if (!active) return false;
    if (JSON.stringify(collection.value) !== valueContent) throw Error();
    error.value = '';
    return true;
  } catch {
    loaded.value = false;
    error.value = '方案保存未确认，可能已在其他页面修改。请重新读取后核对。';
    return false;
  } finally {
    busy.value = false;
  }
}
async function setMode(e:Event) {
  const value=(e.target as HTMLSelectElement).value;
  const next=copy(collection.value);
  if(value==='AUTO'||value==='MANUAL')next.queryMode=value;else delete next.queryMode;
  if(!await save(next))(e.target as HTMLSelectElement).value=collection.value.queryMode??'';
}
function open(mode: 'new' | 'rename' | 'update', item?: Preset) {
  if(props.pending&&mode!=='rename')return void message.warning('请先应用筛选条件');
  if (mode === 'rename') manage.value = false;
  editing.value = mode;
  editId.value = item?.id ?? '';
  name.value = mode === 'new' ? '' : (item?.name ?? '');
  const base = mode === 'new' ? selected.value : item;
  dynamic.value = copy(base?.snapshot.dynamic ?? {});
  layout.value = !!base?.snapshot.selections;
}
const editId = ref('');
function setPeriod(key: string, event: Event) {
  const kind = (event.target as HTMLSelectElement).value as Period['kind'];
  if (kind) dynamic.value[key] = { kind, n: kind === 'MONTHS' ? 3 : 7 };
  else delete dynamic.value[key];
}
async function confirm() {
  const title = name.value.trim(),
    mode = editing.value;
  const next = copy(collection.value);
  const previous = next.items.find((p) => p.id === editId.value);
  if (
    !title ||
    next.items.some((p) => p.name === title && p.id !== editId.value)
  )
    return message.warning('请填写不重复的方案名称');
  if (!mode || (!previous && mode !== 'new')) return;
  let id = previous?.id;
  if (mode === 'rename' && previous) previous.name = title;
  else {
    try {
      const snapshot = capturePreset(
        props.page,
        props.state,
        dynamic.value,
        layout.value,
      );
      if (previous) {
        previous.name = title;
        previous.snapshot = snapshot;
      } else {
        id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
          v.toString(16).padStart(2, '0'),
        ).join('');
        next.items.push({ id, name: title, pinned: false, snapshot });
      }
    } catch {
      return message.warning('请检查筛选值、日期范围和必填条件后再收藏');
    }
  }
  if (await save(next)) {
    editing.value = '';
    if (mode !== 'rename') choose(id!);
    else manage.value = true;
    message.success('筛选方案已保存');
  }
}
async function modify(
  item: Preset,
  action: 'pin' | 'default' | 'remove' | 'up' | 'down',
) {
  const next = copy(collection.value);
  const i = next.items.findIndex((p) => p.id === item.id);
  if (i < 0) return;
  if (action === 'remove') {
    next.items.splice(i, 1);
    if (next.defaultId === item.id) delete next.defaultId;
  } else if (action === 'default') {
    if (next.defaultId === item.id) delete next.defaultId;
    else next.defaultId = item.id;
  } else if (action === 'pin') next.items[i]!.pinned = !item.pinned;
  else {
    const j = i + (action === 'up' ? -1 : 1);
    if (next.items[j]?.pinned !== item.pinned) return;
    next.items.splice(j, 0, ...next.items.splice(i, 1));
  }
  if ((await save(next)) && action === 'remove' && current.value === item.id)
    current.value = '';
}
function preview(period: Period, type: string) {
  try {
    return resolvePeriod(period, type).replace('/', ' 至 ');
  } catch {
    return '请输入有效周期';
  }
}
const menuOpen = ref(false);
const hasParameters = computed(() => props.page.parameters.length > 0 || props.page.components.some(c => c.localParameters?.length));
const hasOptions = computed(() => hasParameters.value || props.page.components.some(c => c.chartSelection || props.state.components[c.id]?.result?.pivot)
  || collection.value.items.length > 0 || !!error.value);
</script>
<template>
  <Popover v-if="hasOptions" v-model:open="menuOpen" trigger="click" placement="bottomRight">
    <template #content>
    <div class="presets" @keydown.esc="menuOpen=false">

    <label v-if="hasParameters">查询方式
      <select aria-label="个人查询方式" :value="collection.queryMode??''" :disabled="busy||!loaded" @change="setMode">
        <option value="">跟随报表（{{page.filterLayout?.queryMode==='MANUAL'?'手动':'自动'}}）</option>
        <option value="AUTO">自动查询</option><option value="MANUAL">手动查询</option>
      </select>
    </label>
    <strong>我的筛选方案</strong>
    <select
      aria-label="我的筛选方案"
      :disabled="busy || !loaded"
      :value="current"
      @change="
        choose(($event.target as HTMLSelectElement).value);
        ($event.target as HTMLSelectElement).value = current;
      "
    >
      <option value="">设计默认值</option>
      <option v-for="p in collection.items" :value="p.id" :key="p.id">
        {{ p.pinned ? '★ ' : '' }}{{ p.name
        }}{{ p.id === collection.defaultId ? '（默认）' : '' }}
      </option>
    </select>
    <Button
      size="small"
      :disabled="busy || !loaded || !Object.keys(state.components).length"
      @click="open('new')"
      >{{ selected ? '另存为' : '☆ 收藏当前条件' }}</Button
    >
    <Button
      size="small"
      v-if="selected"
      :disabled="busy || !loaded"
      @click="open('update', selected)"
      >更新方案</Button
    >
    <Button
      size="small"
      :disabled="busy || !collection.items.length"
      @click="manage = true"
      >管理方案</Button
    >
    <Button
      v-if="selected"
      size="small"
      :disabled="busy || !loaded"
      @click="choose(current)"
      >重新应用</Button
    >
    <Button size="small" :disabled="busy" @click="choose('')"
      >恢复设计默认值</Button
    >
    <Button v-if="!loaded && !busy" size="small" @click="load">重新读取</Button>
    <span v-if="busy">正在同步…</span>
    </div>
    </template>
    <button type="button" class="report-tool" title="更多设置" aria-label="更多设置" :aria-expanded="menuOpen" @keydown.esc="menuOpen=false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle v-for="x in [5,12,19]" :key="x" :cx="x" cy="12" r="1.25" fill="currentColor"/></svg>
    </button>
  </Popover>
  <span v-if="error" class="text-destructive text-sm" role="alert">{{ error }}</span>
  <Modal
    width="32.5rem"
    :open="!!editing"
    :title="
      editing === 'rename'
        ? '重命名'
        : editing === 'update'
          ? '更新方案'
          : '收藏当前条件'
    "
    ok-text="保存"
    :confirm-loading="busy"
    @cancel="
      manage = editing === 'rename';
      editing = '';
    "
    @ok="confirm"
  >
    <label
      >方案名称<Input
        v-model:value="name"
        aria-label="方案名称"
        :maxlength="64"
    /></label>
    <template v-if="editing !== 'rename'">
      <p class="my-3">
        保存页面和图表筛选，排除临时钻取与联动值。动态周期按使用当天重新计算，单个日期取周期起点。
      </p>
      <label v-for="d in dates" :key="d.key" class="period">
        {{
          d.owner
            ? page.components.find((c) => c.id === d.owner)?.title + ' · '
            : ''
        }}{{ d.title || d.key }}
        <select
          :value="dynamic[d.key]?.kind ?? ''"
          :aria-label="'日期方案 ' + (d.title || d.key)"
          @change="setPeriod(d.key, $event)"
        >
          <option value="">固定日期</option>
          <option v-for="(text, key) in periods" :key="key" :value="key">
            {{ text }}
          </option>
        </select>
        <input
          v-if="['MONTHS', 'DAYS'].includes(dynamic[d.key]?.kind ?? '')"
          type="number"
          min="1"
          max="1200"
          aria-label="周期数量"
          v-model.number="dynamic[d.key]!.n"
        />
        <small v-if="dynamic[d.key]">{{
          preview(dynamic[d.key]!, d.type)
        }}</small>
      </label>
      <label
        ><input type="checkbox" v-model="layout" />
        同时保存维度、指标和交叉表布局</label
      >
    </template>
  </Modal>
  <Modal
    :open="manage"
    title="管理我的筛选方案"
    :footer="null"
    :width="designModalWidth('45rem')"
    @cancel="manage = false"
  >
    <div class="entry" v-for="(p, i) in collection.items" :key="p.id">
      <strong>{{ p.pinned ? '★ ' : '' }}{{ p.name }}</strong>
      <Button size="small" :disabled="busy" @click="modify(p, 'default')">{{
        collection.defaultId === p.id ? '取消默认' : '设为默认'
      }}</Button>
      <Button size="small" :disabled="busy" @click="modify(p, 'pin')">{{
        p.pinned ? '取消置顶' : '置顶'
      }}</Button>
      <Button
        size="small"
        :disabled="busy || collection.items[i - 1]?.pinned !== p.pinned"
        @click="modify(p, 'up')"
        >上移</Button
      >
      <Button
        size="small"
        :disabled="busy || collection.items[i + 1]?.pinned !== p.pinned"
        @click="modify(p, 'down')"
        >下移</Button
      >
      <Button size="small" :disabled="busy" @click="open('rename', p)"
        >重命名</Button
      >
      <Button
        size="small"
        danger
        :disabled="busy"
        @click="
          Modal.confirm({
            title: '删除方案“' + p.name + '”？',
            onOk: () => modify(p, 'remove'),
          })
        "
        >删除</Button
      >
    </div>
    <p v-if="!collection.items.length">暂无收藏</p>
  </Modal>
</template>
<style scoped>
.presets {
  display: flex; flex-wrap: wrap; align-items: center; gap: .625rem;
  width: min(20rem, calc(100vw - 4rem));
}
.presets label, .presets strong { font-weight: 500; }
.presets label { display: flex; align-items: center; justify-content: space-between; width: 100%; }
.presets select { width: 12rem; max-width: 60%; margin-left: auto; }

.period,
.entry {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.625rem 0;
}
.entry {
  border-bottom: 1px solid hsl(var(--border));
}
.entry strong {
  margin-right: auto;
  max-width: 14.375rem;
  overflow-wrap: anywhere;
}
select,
input[type='number'] {
  padding: 0.25rem 0.5rem;
  border-radius: 0.3125rem;
  border: 1px solid hsl(var(--border));
  background: hsl(var(--background));
  max-width: 15rem;
}
</style>
