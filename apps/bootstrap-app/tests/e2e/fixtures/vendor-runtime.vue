<script setup lang="ts">
import { ref } from 'vue';
import {
  Select,
  TreeSelect,
  Table,
  Pagination,
  DatePicker,
  Modal,
  Button,
  QRCode,
  AutoComplete,
} from 'ant-design-vue';

import { useSelectViewport } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/select-viewport';
import { useTableDesignPixels } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/design-scale';
const selectViewport = useSelectViewport();
const qrPixels = useTableDesignPixels();
const options = Array.from({ length: 120 }, (_, index) => ({
  value: 'item-' + index,
  label: 'item-' + index,
  title: 'item-' + index,
  key: 'item-' + index,
}));
const width = ref(160);
const selected = ref<string>();
const open = ref(false);
</script>
<template>
  <main style="padding: 8rem 10rem; display: grid; gap: 1rem">
    <div style="display: flex; gap: 3rem; justify-content: center">
      <button
        v-for="side in ['top', 'bottom', 'left', 'right']"
        :key="side"
        :id="side"
        v-tippy="{ content: side, placement: side, delay: 0, duration: 0 }"
      >
        {{ side }}
      </button>
      <button
        id="custom"
        v-tippy="{
          content: 'custom',
          maxWidth: 190,
          offset: [0, 14],
          arrow: false,
          delay: 0,
          duration: 0,
        }"
      >
        自定义
      </button>
    </div>
    <div style="display: flex; gap: 1rem">
      <Select
        v-bind="selectViewport.select"
        id="long"
        v-model:value="selected"
        allow-clear
        style="width: 12rem"
        :options="options"
      />
      <TreeSelect
        v-bind="selectViewport.tree"
        id="tree"
        style="width: 12rem"
        :tree-data="options"
      />
      <AutoComplete
        v-bind="selectViewport.select"
        id="auto"
        style="width: 12rem"
        :options="options"
      />
      <Select
        v-bind="selectViewport.select"
        id="fixed"
        :list-height="144"
        :list-item-height="26"
        style="width: 10rem"
        :options="options"
      />
      <DatePicker />
      <Button @click="open = true">弹窗</Button>
      <Modal v-model:open="open" width="32.5rem" title="弹窗">内容</Modal>
    </div>
    <Table
      :columns="[
        { title: '名称', dataIndex: 'name', resizable: true, width },
        { title: '其他', dataIndex: 'other' },
      ]"
      :data-source="[{ key: 'one', name: '测试' }]"
      :pagination="false"
      @resize-column="(n) => (width = n)"
    />
    <output>{{ width }}</output>
    <Pagination :total="200" show-size-changer />
    <QRCode :size="qrPixels(168)" value="sample" />
  </main>
</template>
