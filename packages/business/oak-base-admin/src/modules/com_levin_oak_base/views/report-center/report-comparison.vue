<script setup lang="ts">
// 三段文字独立渲染，比较值含操作符文字时也不会被错误拆分。
defineProps<{left:string;operator:string;right?:string}>();
</script>
<template>
  <span>{{left}} <span class="report-operator">{{operator}}</span> {{right}}</span>
</template>
<style scoped>
.report-operator{display:inline-block;padding:.05rem .4rem;margin-inline:.15rem;border-radius:.3rem;background:hsl(var(--primary)/.12);color:hsl(var(--primary));font-size:.85em;font-weight:600;white-space:nowrap}
</style>
