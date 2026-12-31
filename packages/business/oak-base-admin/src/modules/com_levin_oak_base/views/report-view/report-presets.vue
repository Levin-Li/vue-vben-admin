<script setup lang="ts">
import type { ReportRuntimePage, createReportRuntime } from './report-runtime';
import type { Dynamic, Period, Snapshot } from './report-presets';
import { computed, onMounted, ref } from 'vue';
import { Button, Input, Modal, Popover, message } from 'ant-design-vue';
import { capturePreset, parameters, resolvePeriod, withDateDefaults } from './report-presets';

const props = defineProps<{
  code: string;
  pending?: boolean;
  page: ReportRuntimePage;
  state: ReturnType<typeof createReportRuntime>['state'];
  apply: (snapshot?: Snapshot) => void;
}>();
type Favorite = {name:string; snapshot: Snapshot};
type Saved = {items: Favorite[]; selected?:string};
const limit = 5;
const records = ref<Saved>({items:[]});
const menu = ref(false);
const editing = ref(false);
const name = ref('');
const dynamic = ref<Dynamic>({});
const fields = computed(() => parameters(props.page));
const dates = computed(() => fields.value.filter(p => p.type.startsWith('DATE')));
const days = [7, 15, 30];

function read(): Saved {
  const raw = localStorage.getItem(props.code);
  if (!raw) return {items:[]};
  const value: Saved = JSON.parse(raw);
  if (!Array.isArray(value?.items) || value.items.length>limit ||
      value.items.some(item=>typeof item?.name!=='string' || !item.name.trim() || !item.snapshot))
    throw new Error('收藏格式无效');
  return value;
}
function write(next: Saved) {
  localStorage.setItem(props.code, JSON.stringify(next));
  records.value = next;
}
function storageError() {
  message.warning('无法访问此浏览器的收藏，请检查浏览器存储设置');
}
onMounted(() => {
  try {
    records.value = read();
    const last = records.value.items.find(item=>item.name===records.value.selected);
    if (last) {
      props.apply(withDateDefaults(props.page,last.snapshot));
      return;
    }
  } catch {
    delete records.value.selected;
    message.warning('本地收藏不可用，已使用报表初始条件');
  }
  props.apply();
});
function openMenu(open:boolean) {
  menu.value=open;
  if(open) try { records.value=read(); } catch { storageError(); }
}
function useDefault() {
  props.apply();
  menu.value=false;
  try { write({items:read().items}); } catch { storageError(); }
}
function apply(item: Favorite) {
  try { props.apply(withDateDefaults(props.page,item.snapshot)); }
  catch { message.warning('收藏与当前报表不匹配，请重新保存'); return; }
  menu.value=false;
  try {
    const saved=read();
    if (saved.items.some(row=>row.name===item.name)) write({...saved,selected:item.name});
  } catch { storageError(); }
}
function remove(item: Favorite) {
  try {
    const saved=read();
    saved.items=saved.items.filter(row=>row.name!==item.name);
    if(saved.selected===item.name) delete saved.selected;
    write(saved);
  } catch { storageError(); }
}
function start() {
  name.value='';
  dynamic.value={};
  editing.value=true;
  menu.value=false;
}
function period(key:string, value?:Period) {
  if (value) dynamic.value[key]=value;
  else delete dynamic.value[key];
}
function preview(key:string,type:string) {
  try { return resolvePeriod(dynamic.value[key]!,type).replace('/',' 至 '); }
  catch { return '请输入有效天数'; }
}
function save() {
  const title=name.value.trim();
  if(title==='开发默认') return message.warning('请使用其他名称');
  if(!title || title.length>64) return message.warning('请输入收藏名称');
  let snapshot:Snapshot;
  try {
    snapshot=capturePreset(props.page,props.state,dynamic.value,false,true);
  } catch { return message.warning('请检查必填条件和日期范围'); }
  if (!Object.keys(snapshot.values).length && !Object.keys(snapshot.dynamic).length)
    return message.warning('请填写查询条件或选择相对日期');
  try {
    const saved=read();
    if(saved.items.length>=limit)return message.warning('最多收藏 5 份，请先删除一份');
    if(saved.items.some(item=>item.name===title))return message.warning('收藏名称已存在');
    saved.items.push({name:title,snapshot});
    write(saved);
    editing.value=false;
    message.success('已收藏到当前浏览器');
  } catch { storageError(); }
}
</script>

<template>
  <Popover v-if="fields.length" :open="menu" :trigger="['hover','click']" :mouse-leave-delay="0.3" placement="bottomRight" @update:open="openMenu">
    <template #content>
      <div class="favorites">
        <div class="entry">
          <button type="button" :aria-pressed="!records.selected" @click="useDefault">开发默认</button>
        </div>
        <div v-for="item in records.items" :key="item.name" class="entry">
          <button type="button" :disabled="pending" :aria-pressed="records.selected===item.name" @click="apply(item)">{{item.name}}</button>
          <Button type="text" size="small" danger :aria-label="'删除收藏 '+item.name" @click="remove(item)">删除</Button>
        </div>
        <Button block :disabled="pending || records.items.length>=limit" @click="start">
          {{records.items.length>=limit ? '已收藏 5 份，请先删除一份' : '另存当前查询条件'}}
        </Button>
      </div>
    </template>
    <button type="button" class="report-tool" aria-label="收藏查询条件" :aria-expanded="menu" @keydown.esc="menu=false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path :fill="records.selected?'currentColor':'none'" d="m12 2 3 6.3 7 1-5 4.9 1.2 7L12 18l-6.2 3.2 1.2-7-5-4.9 7-1z"/></svg>
    </button>
  </Popover>
  <Modal :open="editing" title="另存当前查询条件" ok-text="保存" cancel-text="取消" @ok="save" @cancel="editing=false">
    <Input v-model:value="name" placeholder="收藏名称" aria-label="收藏名称" :maxlength="64" />
    <section v-for="d in dates" :key="d.key" class="period">
      <strong>{{ d.owner ? page.components.find(c=>c.id===d.owner)?.title + ' · ' : '' }}{{d.title||d.key}}</strong>
      <div class="flex flex-wrap gap-2">
        <button type="button" :aria-pressed="!dynamic[d.key]" @click="period(d.key)">不收藏日期</button>
        <button type="button" :aria-pressed="dynamic[d.key]?.kind==='TODAY'" @click="period(d.key,{kind:'TODAY'})">今天</button>
        <template v-if="d.type.endsWith('_RANGE')">
          <button v-for="n in days" :key="n" type="button" :aria-pressed="dynamic[d.key]?.kind==='DAYS' && dynamic[d.key]?.n===n" @click="period(d.key,{kind:'DAYS',n})">最近 {{n}} 天</button>
          <button type="button" :aria-pressed="dynamic[d.key]?.kind==='MONTH'" @click="period(d.key,{kind:'MONTH'})">本月</button>
          <button type="button" @click="period(d.key,{kind:'DAYS',n:14})">自定义天数</button>
          <label v-if="dynamic[d.key]?.kind==='DAYS'">最近 <input v-model.number="dynamic[d.key]!.n" type="number" aria-label="最近天数" min="1" max="1200" /> 天</label>
        </template>
        <button v-else type="button" :aria-pressed="dynamic[d.key]?.kind==='YESTERDAY'" @click="period(d.key,{kind:'YESTERDAY'})">昨天</button>
      </div>
      <small v-if="dynamic[d.key]">{{preview(d.key,d.type)}}</small>
    </section>
  </Modal>
</template>
<style scoped>
.favorites { display:grid; gap:.5rem; width:min(17rem,75vw); }
.entry { display:flex; align-items:center; gap:.5rem; }
.entry > button:first-child { flex:1; text-align:left; overflow-wrap:anywhere; padding:.25rem; }
.entry button:first-child::before { content:''; display:inline-block; width:1.25rem; }
.entry button[aria-pressed=true]::before { content:'✓'; }
.entry button:first-child:hover { background:hsl(var(--primary)/.08); }
.period { display:grid; gap:.5rem; margin-top:1rem; }
.period button,.period input { border:1px solid hsl(var(--border)); border-radius:.375rem; padding:.25rem .5rem; }
.period input { width:5rem; }
.period button[aria-pressed=true],.entry button[aria-pressed=true] { color:hsl(var(--primary)); background:hsl(var(--primary)/.1); }
</style>
