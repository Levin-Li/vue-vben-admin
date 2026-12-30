<script setup>
import { ref, watchEffect } from 'vue';
import {
  Radio,
  DatePicker,
  Pagination,
  Switch,
  Collapse,
  TreeSelect,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import PatternListEditor from '../../packages/business/admin-framework/src/framework-commons/shared/pattern-list-editor.vue';
const props = defineProps({ kind: String });
const direction = ref('去程'),
  labels = ref(['雪片']),
  attachment = ref(''),
  line = ref(''),
  dates = ref([dayjs('2025-04-06'), dayjs('2025-04-19')]),
  page = ref(1),
  audio = ref(false),
  caption = ref(true),
  selected = ref(),
  active = ref([]);
const groups = [
  {
    title: '线材',
    value: 'wire',
    children: [
      { title: '铜线', value: 'cu' },
      { title: '铝线', value: 'al' },
    ],
  },
];
watchEffect(() => {
  window.record.observation = {
    direction: direction.value,
    labels: labels.value,
    attachment: attachment.value,
    line: line.value,
    page: page.value,
    audio: audio.value,
    caption: caption.value,
    selected: selected.value,
    active: active.value,
  };
});
</script>
<template>
  <section>
    <template v-if="kind === 'direction'">
      <Radio.Group v-model:value="direction" :options="['去程', '返程']" />
      <output>运输方向 {{ direction }}</output>
    </template>
    <template v-if="kind === 'labels'"
      ><PatternListEditor v-model="labels" :testable="false"
    /></template>
    <template v-if="kind === 'files'">
      <article
        v-for="name in ['北区库房', '南区库房']"
        :key="name"
        @click="attachment = name"
      >
        <strong>{{ name }}</strong>
      </article>
      <output v-if="attachment"
        >{{ attachment }} 验收人
        {{ attachment === '北区库房' ? '青禾' : '海星' }}</output
      >
    </template>
    <template v-if="kind === 'line'">
      <svg width="460" height="170" aria-label="节点关系">
        <path
          d="M20 20 H330 V140"
          stroke="black"
          fill="none"
          stroke-width="12"
          tabindex="0"
          role="button"
          aria-label="复核路线"
          @click="line = '需复核两份原件'"
        />
        <rect
          x="45"
          y="64"
          width="85"
          height="42"
          @click.stop="line = '待入库'"
        >
          <title>验收环节</title>
        </rect>
      </svg>
      <output>{{ line }}</output>
    </template>
    <template v-if="kind === 'range'"
      ><DatePicker.RangePicker v-model:value="dates"
    /></template>
    <template v-if="kind === 'goods'">
      <output
        >第一项
        {{ page === 1 ? '套筒' : page === 2 ? '力矩扳手' : '锤子' }}</output
      >
      <Pagination v-model:current="page" :total="30" />
    </template>
    <template v-if="kind === 'switches'">
      <Switch
        aria-label="音效"
        :checked="audio"
        @click.stop
        @change="(v) => (audio = v)"
      />
      <Switch
        aria-label="字幕"
        :checked="caption"
        @click.stop
        @change="(v) => (caption = v)"
      />
      <output
        >音效{{ audio ? '开' : '关' }} 字幕{{ caption ? '开' : '关' }}</output
      >
    </template>
    <template v-if="kind === 'group'">
      <TreeSelect
        v-model:value="selected"
        :tree-data="groups"
        placeholder="选择分类"
        style="width: 18rem"
      />
      <output v-if="selected">{{
        selected === 'cu' ? '已选铜线' : '选择已生效'
      }}</output>
    </template>
    <Collapse v-if="kind === 'panel'" v-model:active-key="active"
      ><Collapse.Panel key="extra" header="补充信息"
        ><output>复检周期 19 天</output></Collapse.Panel
      ></Collapse
    >
  </section>
</template>
