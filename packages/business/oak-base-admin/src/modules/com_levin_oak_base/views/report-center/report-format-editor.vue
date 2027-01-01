<script setup lang="ts">
import { ColorPicker } from '@vben/common-ui/color-picker';
import { useChartTheme } from '../report-view/visuals/theme';
import type {
  ReportPageDesign,
  ReportComponent,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { Kind, Test, FormatRule } from './report-formats';
import { computed, ref } from 'vue';
import { Button } from 'ant-design-vue';
import { newRule, operators, options, ruleError } from './report-formats';
import { ensureFieldIds, projectionOptions } from './report-projection';
// 系统主色仅用于取色器预览，确认后保留动态标识。
const systemColor = useChartTheme(() => undefined);
const props = defineProps<{
  design: ReportPageDesign;
  component: ReportComponent;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
}>();
const dataset = computed(() =>
  props.design.datasets.find((d) => d.id === props.component.dataset),
);
const fields = computed(() => {
  const ds = dataset.value;
  if (!ds) return [];
  return projectionOptions(ds, props.catalog).flatMap((item) => {
    const f = ds.fields.find((x) => x.fieldId === item.id)!;
    if (
      props.component.selectedFields &&
      !props.component.selectedFields.includes(item.id)
    )
      return [];
    const meta = props.catalog.sources
      .find((s) => s.id === f.source)
      ?.fields.find((x) => x.id === f.name);
    const kind: Kind =
      f.grain || f.grainParameter
        ? 'TEXT'
        : item.numeric || f.analysis
          ? 'NUMBER'
          : ['BOOLEAN', 'ENUM', 'DATE', 'DATETIME'].includes(meta?.type ?? '')
            ? (meta!.type as Kind)
            : 'TEXT';
    return [{ ...item, kind, choices: meta?.choices }];
  });
});
const source = (r: FormatRule) => fields.value.find((x) => x.id === r.fieldId);
const drag = ref(-1);
function add() {
  if (!dataset.value || props.disabled) return;
  ensureFieldIds(props.design, dataset.value);
  const f = fields.value[0];
  if (f) (props.component.formatRules ??= []).push(newRule(f.id, f.kind));
}
function move(i: number, j: number) {
  const list = props.component.formatRules;
  if (props.disabled || !list || i < 0 || j < 0 || j >= list.length) return;
  list.splice(j, 0, ...list.splice(i, 1));
}
const nullary = (op: string) => ['NULL', 'NOT_NULL', 'EXPIRED'].includes(op);
function reset(t: Test) {
  delete t.other;
  t.values = nullary(t.op) ? [] : t.op === 'BETWEEN' ? ['', ''] : [''];
}
function compareField(event: Event, t: Test) {
  const id = (event.target as HTMLSelectElement).value;
  if (id) {
    t.other = id;
    t.values = [];
  } else reset(t);
}
const names = { DETAIL: '明细', SUBTOTAL: '小计', TOTAL: '总计' };
const colors = { color: '文字', background: '背景' };
</script>
<template>
  <details class="format-editor">
    <summary>
      条件高亮（{{ component.formatRules?.length ?? 0 }}）
      <span class="text-muted-foreground text-xs font-normal">
        突出显示符合条件的数据，例如利润为负时标红。
      </span>
    </summary>
    <p>按原值比较，每格采用最先命中的样式。拖动规则调整顺序。</p>
    <fieldset
      v-for="(r, i) in component.formatRules"
      :key="i"
      :disabled="disabled"
      @dragover.prevent
      @drop.prevent="move(drag, i)"
    >
      <div>
        <strong
          :draggable="!disabled"
          @dragstart="drag = i"
          @dragend="drag = -1"
          >⠿ 规则 {{ i + 1 }}</strong
        >
        <select
          v-model="r.fieldId"
          aria-label="格式字段"
          @change="
            r.type = source(r)!.kind;
            r.tests = [{ op: 'NOT_NULL', values: [] }];
            r.effect = 'NONE';
          "
        >
          <option v-for="f in fields" :key="f.id" :value="f.id">
            {{ f.label }}
          </option>
        </select>
        <select v-model="r.match" aria-label="条件组合">
          <option value="ALL">全部满足</option>
          <option value="ANY">任一满足</option>
        </select>
        <button type="button" :disabled="!i" @click="move(i, i - 1)">
          上移
        </button>
        <button type="button" @click="component.formatRules!.splice(i, 1)">
          删除规则
        </button>
      </div>
      <div v-for="(t, k) in r.tests" :key="k">
        <select v-model="t.op" aria-label="格式操作符" @change="reset(t)">
          <option v-for="op in options(r.type)" :key="op" :value="op">
            {{ operators[op] }}
          </option>
        </select>
        <select
          v-if="['EQ', 'NE', 'GT', 'LT', 'GE', 'LE'].includes(t.op)"
          :value="t.other ?? ''"
          aria-label="比较对象"
          @change="compareField($event, t)"
        >
          <option value="">固定值</option>
          <option
            v-for="f in fields.filter(
              (f) => f.kind === r.type && f.id !== r.fieldId,
            )"
            :key="f.id"
            :value="f.id"
          >
            {{ f.label }}
          </option>
        </select>
        <template v-if="!nullary(t.op) && !t.other">
          <select
            v-if="
              r.type === 'BOOLEAN' ||
              (r.type === 'ENUM' && source(r)?.choices?.length)
            "
            :multiple="['IN', 'NOT_IN'].includes(t.op)"
            :value="['IN', 'NOT_IN'].includes(t.op) ? t.values : t.values[0]"
            aria-label="比较选项"
            @change="
              t.values = Array.from(
                ($event.target as HTMLSelectElement).selectedOptions,
                (o) => o.value,
              )
            "
          >
            <option disabled value="">请选择</option>
            <option
              v-for="v in r.type === 'BOOLEAN'
                ? ['true', 'false']
                : source(r)?.choices?.map((x) => x.label)"
              :key="v"
              :value="v"
            >
              {{ v }}
            </option>
          </select>
          <textarea
            v-else-if="['IN', 'NOT_IN'].includes(t.op)"
            placeholder="每行一个值"
            :value="t.values.join('\n')"
            @input="
              t.values = ($event.target as HTMLTextAreaElement).value.split(
                '\n',
              )
            "
          />
          <template v-else
            ><input
              v-for="(_, n) in t.values"
              :key="n"
              v-model="t.values[n]"
              aria-label="格式比较值"
              :type="
                ['NEXT', 'PAST'].includes(t.op)
                  ? 'text'
                  : r.type === 'DATE'
                    ? 'date'
                    : r.type === 'DATETIME'
                      ? 'datetime-local'
                      : 'text'
              "
              :placeholder="n ? '上限' : '比较值'"
          /></template>
        </template>
        <button
          v-if="r.tests.length > 1"
          type="button"
          @click="r.tests.splice(k, 1)"
        >
          移除条件
        </button>
      </div>
      <div>
        <button
          type="button"
          :disabled="r.tests.length >= 12"
          @click="r.tests.push({ op: 'NOT_NULL', values: [] })"
        >
          ＋ 条件
        </button>
        <!-- 文字、底色开关独立于取色按钮，关闭后清除当前项。 -->
        <template v-for="(name, key) in colors" :key="key">
          <label
            ><input
              type="checkbox"
              :checked="!!r[key]"
              @change="
                r[key] = r[key] ? '' : key === 'color' ? '#b42318' : '#fee4e2'
              "
            />{{ name }}</label
          >
          <ColorPicker
            v-if="r[key]"
            :label="name + '颜色'"
            :model-value="r[key]"
            :system-color="systemColor"
            hide-transparency
            :z-index="12000"
            :disabled="disabled"
            @confirm="
              (value) => {
                if (!disabled) r[key] = value;
              }
            "
            >颜色</ColorPicker
          >
        </template>
        <label><input type="checkbox" v-model="r.bold" />加粗</label
        ><label><input type="checkbox" v-model="r.row" />整行</label>
        <select v-model="r.icon" aria-label="图标">
          <option value="">无图标</option>
          <option v-for="v in ['▲', '▼', '●', '✓', '⚠', '★']" :key="v">
            {{ v }}
          </option>
        </select>
        <select
          v-if="r.type === 'NUMBER'"
          v-model="r.effect"
          aria-label="数值效果"
        >
          <option value="NONE">纯色</option>
          <option value="BAR">数据条</option>
          <option value="GRADIENT">渐变</option>
        </select>
      </div>
      <div v-if="r.effect !== 'NONE'">
        <label>下界<input v-model="r.min" /></label>
        <ColorPicker
          label="下界颜色"
          :model-value="r.from"
          :system-color="systemColor"
          hide-transparency
          :z-index="12000"
          :disabled="disabled"
          @confirm="
            (value) => {
              if (!disabled) r.from = value;
            }
          "
          >颜色</ColorPicker
        >
        <label>上界<input v-model="r.max" /></label>
        <ColorPicker
          label="上界颜色"
          :model-value="r.to"
          :system-color="systemColor"
          hide-transparency
          :z-index="12000"
          :disabled="disabled"
          @confirm="
            (value) => {
              if (!disabled) r.to = value;
            }
          "
          >颜色</ColorPicker
        >
      </div>
      <div v-if="component.pivot">
        <label v-for="(name, key) in names" :key="key"
          ><input type="checkbox" v-model="r.scopes" :value="key" />{{
            name
          }}</label
        >
      </div>
      <p class="text-destructive">
        {{ !source(r) ? '字段已变化，请重新选择' : ruleError(r) }}
      </p>
    </fieldset>
    <p v-if="dataset && component.selectedFields?.length === 0">
      请先选择展示字段
    </p>
    <Button
      size="small"
      :disabled="
        disabled ||
        !dataset ||
        component.selectedFields?.length === 0 ||
        (component.formatRules?.length ?? 0) >= 32
      "
      @click="add"
      >添加高亮规则</Button
    >
  </details>
</template>
<style scoped>
summary,
strong {
  cursor: pointer;
  font-weight: 600;
}
fieldset {
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  padding: 0.5rem;
  margin: 0.5rem 0;
}
fieldset div,
label {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0.25rem 0;
}
button {
  color: hsl(var(--primary));
}
select,
textarea,
input:not([type='checkbox']) {
  max-width: 10.3125rem;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
  padding: 0.25rem;
}
</style>
