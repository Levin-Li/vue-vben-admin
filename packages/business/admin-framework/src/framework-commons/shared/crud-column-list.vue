<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import { Button, Checkbox, Tooltip } from 'ant-design-vue';
import { IconifyIcon } from '@vben/runtime/icons';
import { interfaceZoom } from './design-scale';
import { vUiLocal } from './ui-semantics';

const props = defineProps<{
  items: Array<{key: string; label: string; checked: boolean}>;
  active?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  toggle: [key: string, checked: boolean];
  move: [key: string, target: string];
  shift: [index: number, offset: -1 | 1];
}>();
const dragColumn=ref('');
const overColumn=ref('');
const dropAbove = ref(false);
function stopColumnDrag(){dragColumn.value='';overColumn.value='';dropAbove.value=false}
// 区分轻点和整行拖动；移动达到阈值才捕获指针，保留复选框和箭头的原生点击。
let cancelColumnPointer: (()=>void) | undefined;
function startColumnDrag(key:string,event:PointerEvent) {
  if (props.disabled || event.button!==0 || event.isPrimary===false) return;
  cancelColumnPointer?.();
  const row=event.currentTarget as HTMLElement;
  const list=row.parentElement!;
  const pointer=event.pointerId;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let ghost: HTMLElement | undefined;
  let scrollFrame = 0;
  let clientY = event.clientY;
  let clientX = event.clientX;
  const origin = row.getBoundingClientRect();
  const grabY = event.clientY - origin.top;
  const cancel = () => {
    controller.abort();
    cancelAnimationFrame(scrollFrame);
    ghost?.remove();
    if (row.hasPointerCapture(pointer)) row.releasePointerCapture(pointer);
    stopColumnDrag();
    cancelColumnPointer = undefined;
  };
  cancelColumnPointer = cancel;

  function position() {
    if (!ghost) return;
    const rect = list.getBoundingClientRect();
    const host = list.parentElement!.getBoundingClientRect();
    const zoom = interfaceZoom();
    const top = Math.max(rect.top, Math.min(clientY - grabY, rect.bottom - origin.height));
    ghost.style.transform = 'translateY(' + (top - host.top) / zoom + 'px)';
    const inside = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    const hit = inside ? document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-column-key]') : null;
    overColumn.value = hit?.parentElement === list && hit !== row ? hit.dataset.columnKey ?? '' : '';
    dropAbove.value = !!hit && !!(row.compareDocumentPosition(hit) & Node.DOCUMENT_POSITION_PRECEDING);
    // 靠近边缘后即使指针不再移动，也持续滚动并更新目标。
    const delta = !inside ? 0 : clientY < rect.top + 20 ? -6 : clientY > rect.bottom - 20 ? 6 : 0;
    if (delta && !scrollFrame) {
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        const before = list.scrollTop;
        list.scrollTop += delta;
        if (list.scrollTop !== before) position();
      });
    }
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    if (!ghost) {
      if (Math.abs(e.clientY - event.clientY) < 4) return;
      // 预览置于滚动列表外，不影响命中测试和列顺序。
      ghost = row.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('data-column-key');
      ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('column-drag-preview');
      ghost.style.width = row.offsetWidth + 'px';
      list.parentElement!.append(ghost);
      dragColumn.value = key;
      row.setPointerCapture(pointer);
    }
    clientY = e.clientY;
    clientX = e.clientX;
    position();
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') cancel();
  }, options);
  window.addEventListener('pointermove',move,options);
  window.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer)return;
    if(dragColumn.value){
      // 拖动结束时浏览器还会合成一次 click，不能把这一列意外勾掉。
      const block=(ev:MouseEvent)=>{ev.preventDefault();ev.stopPropagation()};
      list.addEventListener('click',block,{capture:true,once:true});
      setTimeout(()=>list.removeEventListener('click',block,true),0);
      if (overColumn.value) emit('move',dragColumn.value, overColumn.value);
    }
    cancel();
  },options);
  window.addEventListener('pointercancel',cancel,options);
  window.addEventListener('blur',cancel,options);
}
onUnmounted(()=>cancelColumnPointer?.());

watch(() => [props.active, props.disabled], () => cancelColumnPointer?.());
</script>
<template>
  <div class="relative">
    <div class="flex max-h-96 flex-col overflow-auto">
      <div v-for="(field,index) in items" :key="field.key" class="vben-crud-column-setting-row"
        :data-column-key="field.key"
        :class="{'column-drop-target':overColumn===field.key,'column-drop-above':dropAbove && overColumn===field.key,'column-dragging':dragColumn===field.key}"
        @pointerdown="startColumnDrag(field.key,$event)" @dragstart.prevent>
        <span class="column-grip" aria-hidden="true"><IconifyIcon icon="lucide:grip-vertical" class="size-4"/></span>
        <Checkbox v-ui-local :checked="field.checked" :disabled="disabled" @change="e=>emit('toggle',field.key,e.target.checked===true)">
          {{field.label}}
        </Checkbox>
        <span class="ml-auto flex shrink-0 gap-1">
          <Tooltip v-for="step in ([-1,1] as const)" :key="step" :title="step<0?'上移':'下移'" :trigger="['hover','focus']">
            <Button v-ui-local size="small" :aria-label="(step<0?'上移':'下移')+field.label"
              :disabled="disabled || index+step<0 || index+step>=items.length" @click="emit('shift',index,step)">
              {{step<0?'↑':'↓'}}
            </Button>
          </Tooltip>
        </span>
      </div>
    </div>
  </div>
</template>
<style scoped>
.column-grip {cursor:grab;touch-action:none;color:hsl(var(--muted-foreground));padding:.2rem}
.vben-crud-column-setting-row.column-dragging {
  opacity: 0.25;
  cursor: grabbing;
}
.vben-crud-column-setting-row.column-drag-preview {
  position: absolute;
  inset: 0 auto auto 0;
  z-index: 2;
  pointer-events: none;
  background: hsl(var(--card));
  box-shadow: 0 0.25rem 0.75rem hsl(var(--foreground) / 18%);
  outline: 1px solid hsl(var(--primary) / 60%);
  opacity: 0.9;
}
.vben-crud-column-setting-row.column-drop-target {
  position: relative;
  background: hsl(var(--primary) / 10%);
}
.column-drop-target::after {
  position: absolute;
  z-index: 3;
  inset: auto 0 0;
  height: 0.1875rem;
  background: hsl(var(--primary));
  content: '';
  pointer-events: none;
}
.column-drop-above::after { top: 0; bottom: auto; }
.vben-crud-column-setting-row {
  touch-action:none;
  user-select:none;
  cursor:grab;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  padding: 0.25rem 0;
  border-radius: var(--radius);
  transition: background-color 0.15s ease;
}

.vben-crud-column-setting-row:hover {
  background: hsl(var(--muted) / 60%);
}

.vben-crud-column-setting-row :deep(.ant-checkbox-wrapper) {
  min-width: 0;
  flex: 1;
}

.vben-crud-column-setting-row :deep(.ant-checkbox + span) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
