<script setup lang="ts">
const strategy = defineModel<'auto' | 'fixed'>('strategy');
const count = defineModel<number>('count');
</script>
<template>
  <div class="flex flex-wrap items-center gap-3">
    <label
      >显示策略
      <select
        class="border-border bg-background rounded border p-1"
        :value="strategy ?? 'auto'"
        @change="
          strategy =
            ($event.target as HTMLSelectElement).value === 'fixed'
              ? 'fixed'
              : 'auto'
        "
      >
        <option value="auto">自动收起</option>
        <option value="fixed">固定显示</option>
      </select>
    </label>
    <label v-if="strategy !== 'fixed'"
      >常显数量
      <select
        class="border-border bg-background rounded border p-1"
        :value="count ?? 2"
        @change="count = Number(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="n in 10" :key="n" :value="n">{{ n }}</option>
      </select>
    </label>
  </div>
</template>
