<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AgentQuestion } from './chat';
const props = defineProps<{ questions: AgentQuestion[]; disabled: boolean }>();
const emit = defineEmits<{ answer: [text: string]; dismiss: [] }>();
const index = ref(0);
const current = computed(() => props.questions[index.value]!);
const answers = ref(props.questions.map((q) => q.options[0] ?? ''));
const other = ref(props.questions.map(() => false));
function next() {
  if (!answers.value[index.value]?.trim() || props.disabled) return;
  if (index.value + 1 < props.questions.length) index.value++;
  else
    emit(
      'answer',
      answers.value
        .map((s, i) =>
          props.questions.length === 1 ? s.trim() : i + 1 + '. ' + s.trim(),
        )
        .join('\n'),
    );
}
</script>
<template>
  <section class="question" aria-label="需要你选择">
    <header>
      <strong>{{ current.title }}</strong
      ><small v-if="questions.length > 1"
        >{{ index + 1 }} / {{ questions.length }}</small
      >
    </header>
    <div :key="index" role="radiogroup" :aria-label="current.title">
      <label
        v-for="(option, n) in current.options"
        :key="n"
        :class="{ selected: !other[index] && answers[index] === option }"
      >
        <input
          type="radio"
          :disabled="disabled"
          :checked="!other[index] && answers[index] === option"
          @change="
            other[index] = false;
            answers[index] = option;
          "
        />
        {{ option }}<small v-if="n === 0">推荐</small></label
      >
      <input
        class="custom"
        type="text"
        :disabled="disabled"
        :value="other[index] ? answers[index] : ''"
        maxlength="500"
        placeholder="也可以直接输入你的想法"
        @input="
          other[index] = true;
          answers[index] = ($event.target as HTMLInputElement).value;
        "
      />
    </div>
    <footer>
      <button :disabled="disabled" @click="emit('dismiss')">跳过</button
      ><button v-if="index" :disabled="disabled" @click="index--">上一题</button
      ><button
        class="primary"
        :disabled="disabled || !answers[index]?.trim()"
        @click="next"
      >
        {{ index + 1 === questions.length ? '提交' : '下一题' }}
      </button>
    </footer>
  </section>
</template>
<style scoped>
.question {
  padding: 0.75rem;
  border: thin solid hsl(var(--border));
  border-radius: 1rem;
  background: hsl(var(--background));
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
header,
footer,
label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
header {
  justify-content: space-between;
  margin-bottom: 0.625rem;
}
small {
  white-space: nowrap;
  color: hsl(var(--muted-foreground));
}
label,
.custom {
  padding: 0.5rem;
  border-radius: 0.5rem;
  width: 100%;
  cursor: pointer;
}
.selected,
label:hover {
  background: hsl(var(--muted));
}
.custom {
  cursor: text;
  background: transparent;
  border: thin solid hsl(var(--border));
  margin-top: 0.375rem;
}
footer {
  justify-content: flex-end;
  margin-top: 0.75rem;
}
footer button:first-child {
  margin-right: auto;
}
button {
  padding: 0.25rem 0.65rem;
  border-radius: 2rem;
}
.primary {
  background: hsl(var(--foreground));
  color: hsl(var(--background));
}
button:disabled {
  opacity: 0.5;
}
</style>
