<script setup lang="ts">
import { computed, ref } from 'vue';
import { operations, stepError, type BusinessStep } from './report-business';
import type { ReportComponent } from '../../api/report-definition-management-service';
const props = defineProps<{
  component: ReportComponent;
  columns: string[];
  disabled?: boolean;
  canPreview?: boolean;
}>();
const emit = defineEmits<{ preview: [number] }>();
const steps = computed(() => props.component.combine?.steps ?? []);
const op = ref<BusinessStep['op']>(
  props.columns.length < 2 ? 'TOTAL' : 'FIRST',
);
function add(copy?: BusinessStep) {
  if (props.disabled || steps.value.length >= 16) return;
  const c = props.component;
  const spec = (c.combine ??= {
    source: c.id,
    mode: 'LOCAL',
    keys: [],
    columns: [],
  });
  const name = operations[op.value][0];
  (spec.steps ??= []).push(
    copy
      ? { ...copy }
      : {
          name,
          op: op.value,
          a: 0,
          b: props.columns.length > 1 ? 1 : 0,
          n: ['REPEAT', 'REPURCHASE', 'AVERAGE'].includes(op.value)
            ? 30
            : op.value === 'MULTIPLE'
              ? 3
              : 7,
        },
  );
}
function remove(i: number) {
  const c = props.component;
  steps.value.splice(i, 1);
  if (!steps.value.length && c.combine) {
    if (c.combine.mode === 'LOCAL') delete c.combine;
    else delete c.combine.steps;
  }
}
function move(i: number, j: number) {
  const list = steps.value;
  list.splice(j, 0, ...list.splice(i, 1));
}
</script>
<template>
  <fieldset :disabled="disabled" class="my-3 grid gap-2 rounded border p-3">
    <legend class="px-1 font-semibold">对查询结果继续分析</legend>
    <p class="text-muted-foreground text-sm">
      仅处理完整的一页结果，分页查询最多 100
      行。先按需要筛选、分组，再选择下面的业务操作。计算会替换所选列，分组后其他列留空，请为结果列设置对应标题。
    </p>
    <div class="flex flex-wrap gap-2">
      <select v-model="op" aria-label="分析方式">
        <option
          v-for="(info, key) in operations"
          :disabled="!!info[2] && columns.length < 2"
          :key="key"
          :value="key"
        >
          {{ info[0] }}
        </option>
      </select>
      <button
        type="button"
        class="text-primary"
        :disabled="steps.length >= 16 || !columns.length"
        @click="add()"
      >
        ＋ 添加步骤
      </button>
    </div>
    <p v-if="steps.length" class="text-sm" aria-label="分析步骤说明">
      {{
        steps
          .filter((s) => !s.disabled)
          .map(
            (s) =>
              operations[s.op][0] +
              '（' +
              [
                columns[s.a],
                operations[s.op][2] ? columns[s.b] : null,
                operations[s.op][3] ? operations[s.op][3] + ' ' + s.n : null,
              ]
                .filter(Boolean)
                .join('、') +
              '）',
          )
          .join(' → ') || '所有步骤已暂停'
      }}
    </p>
    <section
      v-for="(s, i) in steps"
      :key="i"
      class="bg-muted grid gap-2 rounded p-3"
    >
      <div class="flex flex-wrap items-center gap-3">
        <strong>第 {{ i + 1 }} 步</strong
        ><input v-model="s.name" aria-label="步骤名称" maxlength="64" />
        <label><input type="checkbox" v-model="s.disabled" /> 暂停</label>
        <button
          type="button"
          class="text-primary"
          v-if="canPreview"
          @click="emit('preview', i + 1)"
        >
          预览到这一步
        </button>
        <button type="button" :disabled="!i" @click="move(i, i - 1)">
          上移
        </button>
        <button
          type="button"
          :disabled="i === steps.length - 1"
          @click="move(i, i + 1)"
        >
          下移
        </button>
        <button type="button" :disabled="steps.length >= 16" @click="add(s)">
          复制
        </button>
        <button type="button" @click="remove(i)">删除</button>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <span>{{ operations[s.op][0] }}</span>
        <label
          >{{ operations[s.op][1] }}
          <select v-model="s.a">
            <option v-for="(label, k) in columns" :key="k" :value="k">
              {{ label }}
            </option>
          </select></label
        >
        <label v-if="operations[s.op][2]"
          >{{ operations[s.op][2] }}
          <select v-model="s.b">
            <option v-for="(label, k) in columns" :key="k" :value="k">
              {{ label }}
            </option>
          </select></label
        >
        <label v-if="operations[s.op][3]"
          >{{ operations[s.op][3] }}
          <input
            type="number"
            class="w-24"
            min="1"
            max="1000000000"
            v-model.number="s.n"
        /></label>
      </div>
      <p v-if="s.op === 'REPEAT' || s.op === 'REPURCHASE'">
        以输入范围内每人的首次记录为准，只计算期限内再次发生的人，同一时刻不算再次发生。
      </p>
      <p v-if="s.op === 'CONVERSION'">
        全部行作为分母，结束日期为空视为未完成。请先确保每人一行。
      </p>
      <p v-if="s.op === 'AVERAGE'">
        例如过去 30 个完整自然日的总额除以 30，保留两位小数。
      </p>
    </section>
    <p v-if="steps.length && stepError(steps, columns.length)" role="alert">
      {{ stepError(steps, columns.length) }}
    </p>
  </fieldset>
</template>
<style scoped>
select,
input:not([type='checkbox']) {
  max-width: 100%;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  padding: 0.3rem 0.5rem;
}
button:disabled {
  opacity: 0.5;
}
</style>
