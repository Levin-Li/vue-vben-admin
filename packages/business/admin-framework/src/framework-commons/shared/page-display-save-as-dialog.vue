<script setup lang="ts">
import type { CrudPageDisplayConfig } from './types';

import { computed, ref, watch } from 'vue';
import { Alert, Button, Form, Input, Modal } from 'ant-design-vue';

import { requestClient } from '../runtime';
import { toPathRouteName } from '../page-registry';
import { saveDisplayRem } from './page-display-rem';

const props = defineProps<{
  code: string;
  config: CrudPageDisplayConfig;
  menuId: string;
  open: boolean;
}>();
const emit = defineEmits<{ 'update:open': [value: boolean] }>();

// 表单在请求失败时保留；创建成功后只允许重试打开，避免重复创建。
const name = ref('');
const shortName = ref('');
const addressOpen = ref(false);
const parentLabel = ref('');
const source = ref<Record<string, any>>();
const busy = ref(false);
const loading = ref(false);
const error = ref('');
const createdPath = ref('');
const prefix = computed(() => props.code.replace(/\/+$/, ''));
const path = computed(() => `${prefix.value}_${shortName.value.trim()}`);
let loadVersion = 0;

watch(() => props.open, async (open) => {
  const version = ++loadVersion;
  if (!open) return;
  name.value = '';
  shortName.value = `page_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
  addressOpen.value = false;
  parentLabel.value = '';
  source.value = undefined;
  createdPath.value = '';
  error.value = '';
  loading.value = true;
  try {
    const menu: any = await requestClient.get('/Menu/retrieve', { params: { id: props.menuId } });
    const parent: any = menu.parentId
      ? await requestClient.get('/Menu/retrieve', { params: { id: menu.parentId } })
      : undefined;
    if (version !== loadVersion) return;
    if (!menu.parentId) throw new Error('当前页面没有所属业务分组，请先在菜单管理中设置上级菜单');
    if (!parent) throw new Error('无法确认所属菜单，请关闭后重试');
    source.value = menu;
    name.value = `${menu.label || menu.pageTitle || menu.name || '页面'}（副本）`;
    parentLabel.value = String(parent.label || parent.pageTitle || parent.name || parent.id);
  } catch (cause: any) {
    if (version === loadVersion) error.value = cause?.message || '无法读取当前菜单，请关闭后重试';
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}, { immediate: true });

function cancel() {
  if (!busy.value) emit('update:open', false);
}

async function saveAndOpen() {
  if (busy.value || loading.value || !source.value) return;
  error.value = '';
  if (!createdPath.value) {
    if (!name.value.trim()) {
      error.value = '请输入页面名称';
      return;
    }
    if (!/^[A-Za-z0-9_-]+$/.test(shortName.value.trim())) {
      addressOpen.value = true;
      error.value = '路径短名只能使用英文字母、数字、下划线和连字符';
      return;
    }
    if (!prefix.value.startsWith('/')) {
      error.value = '当前页面地址不可用，请关闭后重试';
      return;
    }
  }
  busy.value = true;
  try {
    if (!createdPath.value) {
      // 路径检查失败必须中止；服务端继续负责最终唯一性与创建权限校验。
      const response: any = await requestClient.get('/Menu/list', {
        params: { path: path.value, pageIndex: 1, pageSize: 100 },
      });
      const items = Array.isArray(response) ? response : response?.items;
      if (!Array.isArray(items)) throw new Error('无法检查页面地址，请稍后重试');
      if (items.some((item: any) => String(item.path) === path.value)) {
        addressOpen.value = true;
        throw new Error('页面地址已存在，请修改路径短名');
      }
      const {
        id: _id, createTime: _created, lastUpdateTime: _updated,
        optimisticLock: _lock, children: _children, parent: _parent,
        displaySettings: _settings, displayBaseSettingId: _base,
        ...menu
      } = source.value;
      const target = path.value;
      await requestClient.post('/Menu/create', {
        ...menu,
        displaySettings: saveDisplayRem(props.config),
        label: name.value.trim(),
        name: toPathRouteName(target),
        path: target,
      });
      createdPath.value = target;
    }
    // 完整导航重新读取菜单与路由，保证新页面可以立即打开。
    await requestClient.get('/Menu/clearCache');
    window.location.assign(createdPath.value);
  } catch (cause: any) {
    const detail = cause?.message || '请求失败，请稍后重试';
    error.value = createdPath.value
      ? `页面已创建（${createdPath.value}），暂时无法打开：${detail}。请重试打开，不会重复创建。`
      : detail;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Modal
    :open="open"
    title="另存为新页面"
    width="min(36rem, 95vw)"
    :mask-closable="false"
    :closable="!busy"
    :keyboard="!busy"
    @cancel="cancel"
  >
    <!-- 名称是主要填写项；所属菜单只读，地址按需展开修改。 -->
    <Form layout="vertical" class="pt-3" @submit.prevent="saveAndOpen">
      <Form.Item label="页面名称" required>
        <Input v-model:value="name" aria-label="页面名称" :disabled="loading || busy || !!createdPath" placeholder="例如：组织精简查询" @press-enter="saveAndOpen" />
      </Form.Item>
      <Form.Item label="所属菜单">
        <span>{{ loading ? '正在读取…' : parentLabel || '暂时无法读取' }}</span>
        <div class="text-xs text-muted-foreground">与当前页面同级，创建后可在菜单管理中调整。</div>
      </Form.Item>
      <Button type="link" class="!px-0" :disabled="busy || !!createdPath" :aria-expanded="addressOpen" @click="addressOpen = !addressOpen">
        {{ addressOpen ? '收起页面地址' : '修改页面地址' }}
      </Button>
      <Form.Item v-if="addressOpen" label="路径短名" required>
        <Input v-model:value="shortName" aria-label="路径短名" :disabled="busy || !!createdPath" placeholder="例如：lite" @press-enter="saveAndOpen" />
      </Form.Item>
      <div class="mb-3 break-all text-xs text-muted-foreground" data-test="save-as-path">页面地址：{{ createdPath || path }}</div>
      <p class="text-sm text-muted-foreground">将当前展示配置保存为新页面，包含尚未保存的修改，并沿用当前页面的访问和操作权限。</p>
      <Alert v-if="error" class="mt-3" type="error" :message="error" show-icon role="alert" />
    </Form>
    <template #footer>
      <Button :disabled="busy" @click="cancel">取消</Button>
      <Button type="primary" :loading="busy" :disabled="loading || !source" @click="saveAndOpen">
        {{ createdPath ? '重试打开' : '保存并打开' }}
      </Button>
    </template>
  </Modal>
</template>
