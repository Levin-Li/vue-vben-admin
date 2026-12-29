<script setup>
import { ref } from 'vue';
import {
  localEditorCycle,
  vLocalEditor,
} from '../../packages/business/admin-framework/src/framework-commons/shared/ui-semantics';
const value = ref({ text: '原有内容' });
const editor = localEditorCycle(() => value.value);
const open = ref(false);
function show() {
  editor.open();
  value.value.text = '本地修改';
  open.value = true;
}
function cancel() {
  value.value.text = '原有内容';
  open.value = false;
  editor.close(false);
}
</script>
<template>
  <button v-if="!open" v-local-editor="editor" type="button" @click="show()">
    编辑样本
  </button>
  <div role="dialog" class="ant-modal" v-if="open">
    <div class="ant-modal-title">样本窗口</div>
    <button type="button" @click="cancel()">还原退出</button>
  </div>
</template>
