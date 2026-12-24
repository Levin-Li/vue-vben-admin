<script setup lang="ts">
import { computed, ref } from 'vue';
import { Button, Modal } from 'ant-design-vue';

const stations = ref([
  { name: '北桥', capacity: 6, available: true },
  { name: '南湾', capacity: 8, available: false },
]);
const current = ref('');
const location = computed(() =>
  stations.value.find((s) => s.name === current.value),
);
const courier = ref('');
const mode = ref('现场');
const visible = ref(false);
const receipt = ref('');
function prepare(name: string) {
  if (!stations.value.some((s) => s.name === name && s.available)) return;
  current.value = name;
  visible.value = true;
}
function dispatch() {
  if (!location.value?.available || !courier.value.trim()) return;
  receipt.value = [
    current.value,
    mode.value,
    courier.value.trim(),
    '已派车',
  ].join(' · ');
  location.value.available = false;
  visible.value = false;
}
</script>
<template>
  <section class="p-6">
    <h2>临时站点派车测试</h2>
    <div v-for="station in stations" :key="station.name" class="my-4">
      <Button :disabled="!station.available" @click="prepare(station.name)"
        >给{{ station.name }}派车</Button
      >
      容量 {{ station.capacity }}
    </div>
    <p v-if="receipt" role="status">{{ receipt }}</p>
    <Modal v-model:open="visible" title="派车登记" :footer="null">
      <p>当前站点 {{ current }}</p>
      <label>调度员<input aria-label="调度员" v-model="courier" /></label>
      <label
        >交接方式<select aria-label="交接方式" v-model="mode">
          <option>现场</option>
          <option>远程</option>
        </select></label
      >
      <Button
        :disabled="!courier.trim() || !location?.available"
        @click="dispatch"
        >提交派车单</Button
      >
    </Modal>
  </section>
</template>
