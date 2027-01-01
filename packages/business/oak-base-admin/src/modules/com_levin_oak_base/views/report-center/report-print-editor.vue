<script setup lang="ts">
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type {
  ReportPageDesign,
  ReportSourceCatalog,
  ReportDataset,
} from '../../api/report-definition-management-service';
import { Button, Modal, message } from 'ant-design-vue';
import { ref } from 'vue';
import { ensureFieldIds, projectionOptions } from './report-projection';
import {
  column,
  defaults,
  validate,
  validColumns,
  type PrintOptions,
} from '../report-view/printing/print-types';
import PrintControls from '../report-view/printing/print-options.vue';
import PrintColumns from '../report-view/printing/print-columns.vue';
const props = defineProps<{
  design: ReportPageDesign;
  disabled?: boolean;
  catalogFor: (dataset: ReportDataset) => ReportSourceCatalog;
}>();
const visible = ref(false),
  template = ref(defaults());
const items = ref<
  {
    title: string;
    id: string;
    labels: Record<string, string>;
    options: PrintOptions;
    sheet: boolean;
    graph: boolean;
  }[]
>([]);
let copy: ReportPageDesign;
function open() {
  copy = JSON.parse(JSON.stringify(props.design));
  template.value = { ...defaults(), ...copy.printTemplate };
  items.value = copy.components.flatMap((c) => {
    const ds = copy.datasets.find((d) => d.id === c.dataset);
    if (!ds || c.queryOnly || c.type === 'DECORATION') return [];
    ensureFieldIds(copy, ds);
    const candidates = c.chartSelection
      ? [
          ...c.chartSelection.dimensionCandidates,
          ...c.chartSelection.metricCandidates,
        ]
      : c.selectedFields;
    const fields = projectionOptions(ds, props.catalogFor(ds)).filter(
      (f) => !candidates || candidates.includes(f.id),
    );
    const cols =
      c.printOptions?.columns.filter((x) =>
        fields.some((f) => f.id === x.id),
      ) ?? [];
    const list = (candidates ?? fields.map((f) => f.id)).filter(
      (id, i, a) => a.indexOf(id) === i && fields.some((f) => f.id === id),
    );
    const options: PrintOptions = {
      mode: c.printOptions?.mode ?? (c.showTable ? 'BOTH' : 'CHART'),
      breakBefore: !!c.printOptions?.breakBefore,
      ...(c.sheet
        ? {
            groupBy: c.printOptions?.groupBy,
            splitSheets: c.printOptions?.splitSheets,
            overlay: c.printOptions?.overlay,
          }
        : {}),
      columns: [
        ...cols,
        ...list.filter((id) => !cols.some((col) => col.id === id)).map(column),
      ],
    };
    return [
      {
        id: c.id,
        title: c.title,
        sheet: !!c.sheet,
        graph: !!c.visual?.kind || ['BAR', 'LINE', 'PIE'].includes(c.type),
        labels: Object.fromEntries(fields.map((f) => [f.id, f.label])),
        options,
      },
    ];
  });
  visible.value = true;
}
function apply() {
  if (props.disabled) return;
  try {
    validate(template.value);
  } catch (e) {
    return message.warning((e as Error).message);
  }
  if (items.value.some((x) => !validColumns(x.options)))
    return message.warning(
      '请检查分组列是否可打印，列宽必须为 36 到 480 的整数',
    );
  for (const ds of copy.datasets) {
    const original = props.design.datasets.find((d) => d.id === ds.id);
    ds.fields.forEach((field, i) => {
      const current = original?.fields[i];
      if (current && !current.fieldId && field.fieldId)
        current.fieldId = field.fieldId;
    });
  }
  props.design.printTemplate = JSON.parse(JSON.stringify(template.value));
  for (const item of items.value) {
    const c = props.design.components.find((x) => x.id === item.id);
    if (c) c.printOptions = JSON.parse(JSON.stringify(item.options));
  }
  visible.value = false;
}
</script>
<template>
  <Button size="small" :disabled="disabled" @click="open">打印模板</Button>
  <Modal
    v-if="visible"
    :open="visible"
    title="报表打印模板"
    :width="designModalWidth('52.5rem')"
    ok-text="完成"
    cancel-text="取消"
    @ok="apply"
    @cancel="visible = false"
  >
    <div class="grid gap-5 md:grid-cols-2">
      <PrintControls :value="template" designer />
      <div>
        <strong>组件与打印列</strong>
        <p>禁印列不会出现在打印和 PDF 中。请避免禁印交叉表分组或绘图必需列。</p>
        <details v-for="item in items" :key="item.id" class="py-2">
          <summary class="cursor-pointer">{{ item.title }}</summary>
          <PrintColumns
            :options="item.options"
            :labels="item.labels"
            :graph="item.graph"
            :sheet="item.sheet"
            designer
          />
        </details>
      </div>
    </div>
  </Modal>
</template>
