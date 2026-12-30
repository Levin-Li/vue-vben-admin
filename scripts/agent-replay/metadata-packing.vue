<script setup>
import { ref } from 'vue';
const name = ref('远帆'),
  amount = ref('57');
</script>
<template>
  <form>
    <h2>装箱复核</h2>
    <label>批次<input v-model="name" aria-label="批次" /></label
    ><label>件数<input v-model="amount" aria-label="件数" /></label>
  </form>
</template>
