<script lang="ts" setup>
import type { UploadFile } from 'ant-design-vue';

import { computed, onMounted, reactive, ref } from 'vue';

import { Plus } from '@vben/runtime/icons';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { uploadFileByFileStorageController } from '@levin/admin-framework/framework-commons/app/api/file-storage-service';
import { filterCrudLocalSelectOption } from '@levin/admin-framework/framework-commons/shared/crud-local-search';
import {
  Button,
  Form,
  Image,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
  Upload,
} from 'ant-design-vue';

import {
  buildDictOptionsLoader,
  buildEnumOptionsLoader,
  FILE_STORAGE_SINGLE_UPLOAD_PATH,
  OAK_BASE_API_MODULE,
} from '../api-module';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

export interface PayWayItemValue {
  currencyCode?: string;
  desc?: string;
  disabled?: boolean;
  logo?: string;
  payAppName: string;
  payWay: string;
  rate?: number;
  title?: string;
}

const props = defineProps<{
  items?: PayWayItemValue[];
}>();

const emit = defineEmits<{
  'update:items': [PayWayItemValue[]];
}>();

const payWayOptions = ref<Array<{ label: string; value: string }>>([]);
const currencyCodeOptions = ref<Array<{ label: string; value: string }>>([]);
const editorOpen = ref(false);
const editingIndex = ref(-1);
const logoPreviewOpen = ref(false);
const logoPreviewUrl = ref('');
const draft = reactive<PayWayItemValue>({
  currencyCode: '',
  desc: '',
  disabled: false,
  logo: '',
  payAppName: '',
  payWay: '',
  rate: undefined,
  title: '',
});
const editorModalStyle = { maxWidth: 'min(80vw, 45rem)' };

const logoFileList = computed<UploadFile[]>(() => {
  const logo = draft.logo?.trim();

  return logo
    ? [
        {
          name: resolveUrlFileName(logo, 'logo'),
          status: 'done',
          uid: 'pay-way-logo',
          url: logo,
        },
      ]
    : [];
});

const normalizedItems = computed<PayWayItemValue[]>(() =>
  Array.isArray(props.items)
    ? props.items
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          currencyCode: String(item.currencyCode || ''),
          desc: String(item.desc || ''),
          disabled: !!item.disabled,
          logo: String(item.logo || ''),
          payAppName: String(item.payAppName || ''),
          payWay: String(item.payWay || ''),
          rate:
            item.rate === null || item.rate === undefined
              ? undefined
              : Number(item.rate),
          title: String(item.title || ''),
        }))
    : [],
);

function resetDraft() {
  draft.currencyCode = '';
  draft.desc = '';
  draft.disabled = false;
  draft.logo = '';
  draft.payAppName = '';
  draft.payWay = '';
  draft.rate = undefined;
  draft.title = '';
}

function updateItems(items: PayWayItemValue[]) {
  emit('update:items', items);
}

function resolveUrlFileName(url: string, fallback: string) {
  const normalizedUrl = url.trim();

  if (!normalizedUrl) {
    return fallback;
  }

  try {
    const parsedUrl = new URL(normalizedUrl, window.location.origin);
    const name = decodeURIComponent(
      parsedUrl.pathname.split('/').filter(Boolean).pop() || '',
    );

    return name || fallback;
  } catch {
    const name = decodeURIComponent(
      normalizedUrl.split('?')[0]?.split('/').filter(Boolean).pop() || '',
    );

    return name || fallback;
  }
}

function handleCreate() {
  editingIndex.value = -1;
  resetDraft();
  editorOpen.value = true;
}

function handleEdit(index: number) {
  const item = normalizedItems.value[index];
  editingIndex.value = index;
  draft.currencyCode = item?.currencyCode || '';
  draft.desc = item?.desc || '';
  draft.disabled = !!item?.disabled;
  draft.logo = item?.logo || '';
  draft.payAppName = item?.payAppName || '';
  draft.payWay = item?.payWay || '';
  draft.rate = item?.rate;
  draft.title = item?.title || '';
  editorOpen.value = true;
}

function handleDelete(index: number) {
  updateItems(
    normalizedItems.value.filter((_, itemIndex) => itemIndex !== index),
  );
}

async function uploadLogo(options: any) {
  try {
    const file = options.file as File;
    const url = await uploadFileByFileStorageController(
      file,
      OAK_BASE_API_MODULE,
      FILE_STORAGE_SINGLE_UPLOAD_PATH,
    );
    const normalizedUrl = url.trim();

    draft.logo = normalizedUrl;
    options.onSuccess?.(normalizedUrl);
    message.success('logo已上传');
  } catch (error) {
    console.error(error);
    options.onError?.(error);
    notifyApiErrorOnce(error);
  }
}

function removeLogo() {
  draft.logo = '';
  return true;
}

function previewLogo(file: UploadFile) {
  const url = file.url || draft.logo?.trim();

  if (!url) {
    return;
  }

  logoPreviewUrl.value = url;
  logoPreviewOpen.value = true;
}

function getPayWayLabel(value: string) {
  return (
    payWayOptions.value.find((item) => item.value === value)?.label || value
  );
}

function handleSave() {
  const payAppName = draft.payAppName.trim();
  const payWay = draft.payWay.trim();
  const currencyCode = draft.currencyCode?.trim() || '';

  if (!payAppName || !payWay) {
    message.warning('请填写支付应用名称和支付唤起方式');
    return;
  }

  const duplicateIndex = normalizedItems.value.findIndex(
    (item, index) =>
      item.payAppName === payAppName &&
      item.payWay === payWay &&
      (item.currencyCode || '') === currencyCode &&
      index !== editingIndex.value,
  );

  if (duplicateIndex !== -1) {
    message.warning('支付应用、支付唤起方式和货币编码组合重复');
    return;
  }

  const nextItem: PayWayItemValue = {
    currencyCode: currencyCode || undefined,
    desc: draft.desc?.trim() || undefined,
    disabled: !!draft.disabled,
    logo: draft.logo?.trim() || undefined,
    payAppName,
    payWay,
    rate: draft.rate,
    title: draft.title?.trim() || undefined,
  };

  const items = [...normalizedItems.value];

  if (editingIndex.value === -1) {
    items.push(nextItem);
  } else {
    items[editingIndex.value] = nextItem;
  }

  updateItems(items);
  editorOpen.value = false;
}

onMounted(async () => {
  const [nextPayWayOptions, nextCurrencyCodeOptions] = await Promise.all([
    buildEnumOptionsLoader('com.levin.oak.base.entities.enums.PayWay')(),
    buildDictOptionsLoader('CurrencyCode')(),
  ]);
  // Ant Select 的值域是字符串；字典候选在页面边界归一化为同一值域。
  payWayOptions.value = nextPayWayOptions.map((option) => ({
    label: String(option.label),
    value: String(option.value),
  }));
  currencyCodeOptions.value = nextCurrencyCodeOptions.map((option) => ({
    label: String(option.label),
    value: String(option.value),
  }));
});
</script>

<template>
  <div class="space-y-3">
    <div class="flex justify-end">
      <Button type="primary" @click="handleCreate">
        <Plus class="size-4" />
        新增支付方式
      </Button>
    </div>

    <div
      v-if="normalizedItems.length === 0"
      class="border-border text-muted-foreground rounded border border-dashed px-4 py-6 text-center text-sm"
    >
      暂无支付方式，请点击“新增支付方式”添加。
    </div>

    <div v-else class="border-border overflow-hidden rounded border">
      <table class="w-full table-fixed text-sm">
        <thead class="bg-muted text-left">
          <tr>
            <th class="px-3 py-2">标题</th>
            <th class="px-3 py-2">支付应用</th>
            <th class="px-3 py-2">支付唤起方式</th>
            <th class="w-28 px-3 py-2">货币编码</th>
            <th class="w-24 px-3 py-2">费率</th>
            <th class="w-24 px-3 py-2">状态</th>
            <th class="px-3 py-2">描述</th>
            <th class="w-36 px-3 py-2">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(item, index) in normalizedItems"
            :key="`${item.payAppName}-${item.payWay}-${item.currencyCode}-${index}`"
            class="border-border border-t"
          >
            <td class="px-3 py-2">{{ item.title || '-' }}</td>
            <td class="px-3 py-2">{{ item.payAppName || '-' }}</td>
            <td class="px-3 py-2">{{ getPayWayLabel(item.payWay) || '-' }}</td>
            <td class="px-3 py-2">{{ item.currencyCode || '-' }}</td>
            <td class="px-3 py-2">
              {{ item.rate === undefined ? '-' : item.rate }}
            </td>
            <td class="px-3 py-2">
              <Tag :color="item.disabled ? 'green' : 'default'">
                {{ item.disabled ? '是' : '否' }}
              </Tag>
            </td>
            <td class="px-3 py-2">{{ item.desc || '-' }}</td>
            <td class="px-3 py-2">
              <Space style="gap: 0.25rem">
                <Button size="small" type="link" @click="handleEdit(index)">
                  编辑
                </Button>
                <Popconfirm
                  title="确认删除当前支付方式吗？"
                  @confirm="handleDelete(index)"
                >
                  <Button danger size="small" type="link">删除</Button>
                </Popconfirm>
              </Space>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <Modal
    v-model:open="editorOpen"
    :mask-closable="false"
    :style="editorModalStyle"
    :title="editingIndex >= 0 ? '编辑支付方式' : '新增支付方式'"
    width="fit-content"
    @ok="handleSave"
  >
    <Form
      id="pay-channel-pay-way-item-edit"
      name="payChannelPayWayItemEdit"
      data-form-id="pay-channel-pay-way-item-edit"
      data-form-name="新增或编辑支付方式"
      class="w-[35rem] max-w-full"
      layout="vertical"
    >
      <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        <Form.Item label="标题">
          <Input v-model:value="draft.title" placeholder="请输入标题" />
        </Form.Item>
        <Form.Item label="支付应用名称" required>
          <Input
            v-model:value="draft.payAppName"
            placeholder="请输入支付应用名称"
          />
        </Form.Item>
        <Form.Item label="支付唤起方式" required>
          <Select
            v-bind="selectViewport.select"
            v-model:value="draft.payWay"
            :options="payWayOptions"
            placeholder="请选择支付唤起方式"
            :filter-option="filterCrudLocalSelectOption"
            show-search
          />
        </Form.Item>
        <Form.Item label="货币编码">
          <Select
            v-bind="selectViewport.select"
            v-model:value="draft.currencyCode"
            allow-clear
            :options="currencyCodeOptions"
            placeholder="请选择货币编码"
            :filter-option="filterCrudLocalSelectOption"
            show-search
          />
        </Form.Item>
        <Form.Item label="通道费率">
          <InputNumber
            v-model:value="draft.rate"
            class="w-full"
            placeholder="请输入通道费率"
          />
        </Form.Item>
        <Form.Item label="是否禁用">
          <Switch v-model:checked="draft.disabled" />
        </Form.Item>
        <Form.Item class="col-span-full" label="logo">
          <Upload
            accept="image/*"
            :custom-request="uploadLogo"
            :file-list="logoFileList"
            list-type="picture-card"
            :max-count="1"
            @preview="previewLogo"
            @remove="removeLogo"
          >
            <div
              v-if="!draft.logo"
              class="flex h-full w-full flex-col items-center justify-center gap-1"
            >
              <Plus class="size-5" />
              <span class="text-xs">上传logo</span>
            </div>
          </Upload>
        </Form.Item>
        <Form.Item class="col-span-full" label="描述">
          <Input.TextArea
            v-model:value="draft.desc"
            :auto-size="{ minRows: 3, maxRows: 6 }"
            placeholder="请输入描述"
          />
        </Form.Item>
      </div>
    </Form>
  </Modal>

  <Image
    :preview="{
      visible: logoPreviewOpen,
      onVisibleChange: (visible: boolean) => {
        logoPreviewOpen = visible;
      },
    }"
    :src="logoPreviewUrl"
    class="hidden"
  />
</template>
