<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { nameIdValues } from './crud-name-id';

const props = defineProps<{
  disabled?: boolean;
  placeholder?: string;
  value?: unknown;
}>();
const emit = defineEmits<{ 'update:value': [string[]] }>();
const draft = ref('');
const input = ref<HTMLInputElement>();
const values = computed(() => nameIdValues(props.value));
watch(
  () => props.value,
  () => {
    draft.value = '';
  },
);

function commit(text = draft.value) {
  if (props.disabled) return;
  draft.value = '';
  const next = nameIdValues([...values.value, text]);
  if (next.length !== values.value.length) emit('update:value', next);
}
function keydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Tab') commit();
  else if ([' ', ',', '，', 'Enter'].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    commit();
  }
}
function paste(event: ClipboardEvent) {
  const value = event.clipboardData?.getData('text/plain');
  if (!value || !input.value) return;
  event.preventDefault();
  const el = input.value;
  commit(
    el.value.slice(0, el.selectionStart ?? 0) +
      value +
      el.value.slice(el.selectionEnd ?? el.value.length),
  );
}
function clear() {
  draft.value = '';
  emit('update:value', []);
  input.value?.focus();
}
</script>
<template>
  <div class="name-id-input" :aria-disabled="disabled">
    <span v-for="tag in values" :key="tag" class="name-id-tag">
      {{ tag }}
      <button
        type="button"
        :disabled="disabled"
        :aria-label="`移除 ${tag}`"
        @click="
          emit(
            'update:value',
            values.filter((item) => item !== tag),
          )
        "
      >
        ×
      </button>
    </span>
    <input
      ref="input"
      v-model="draft"
      :disabled="disabled"
      aria-label="名称或 ID"
      autocomplete="off"
      :placeholder="values.length > 0 ? '' : placeholder"
      @keydown="keydown"
      @blur="commit()"
      @paste="paste"
    />
    <button
      v-if="values.length > 0 || draft"
      type="button"
      :disabled="disabled"
      aria-label="清空名称或 ID"
      @mousedown.prevent
      @click="clear"
    >
      ×
    </button>
  </div>
</template>
<style scoped>
.name-id-input {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  min-height: 2.25rem;
  box-sizing: border-box;
  max-height: 7rem;
  overflow: auto;
  width: 100%;
  padding: 0.125rem 0.5rem;
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
  background: hsl(var(--background));
}
.name-id-input:focus-within {
  border-color: hsl(var(--primary));
}
.name-id-input input {
  flex: 1 1 3rem;
  min-width: 0;
  background: transparent;
  outline: none;
}
.name-id-input button {
  padding: 0 0.2rem;
  color: hsl(var(--muted-foreground));
}
.name-id-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  overflow-wrap: anywhere;
  padding-inline-start: 0.3rem;
  border-radius: var(--radius);
  background: hsl(var(--muted));
}
</style>
