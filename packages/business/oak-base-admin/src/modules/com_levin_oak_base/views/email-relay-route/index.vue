<script lang="ts" setup>
import { computed, h, ref } from 'vue';

import { Button, message, Modal } from 'ant-design-vue';

import { emailRelayRouteService } from '../../api/email-relay-route-service';
import CrudPage from '../crud-page.vue';
import { emailRelayRoutePageCrudConfig } from './config';
import RelayTargetManager from './relay-target-manager.vue';

// 邮件路由操作接口的响应字段由服务端返回；页面仅使用这些展示字段。
type RelayOperationResult = {
  errors?: string[];
  message?: string;
  ready?: boolean;
  success?: boolean;
  steps?: string[];
  stage?: string;
  warnings?: string[];
};

type RelayRouteRecord = { id?: number | string };

const advanced = ref(false);
const pageConfig = computed(() => ({
  ...emailRelayRoutePageCrudConfig,
  rowActions: [
    {
      confirmText:
        '确认在 Forward Email 添加或复用域名、补齐 MX 和验证 TXT，并在验证通过后同步别名？不会删除或覆盖已有 DNS。',
      handler: async (record: RelayRouteRecord) => {
        const result = (await emailRelayRouteService.autoConfigure({
          id: record.id,
        })) as RelayOperationResult;
        const showResult = result?.success ? Modal.success : Modal.warning;
        await showResult({
          width: '26rem',
          title: result?.success ? '自动配置完成' : '自动配置待继续',
          content: h('div', [
            ...(result?.steps ?? []).map((step, index) =>
              h('p', `${index + 1}. ${step}`),
            ),
            h('strong', result?.message || '未返回自动配置结果。'),
          ]),
        });
        return record;
      },
      label: '自动配置',
      reloadAfterAction: true as const,
      successMessage: false as const,
    },
    {
      handler: async (record: RelayRouteRecord) => {
        const result = (await emailRelayRouteService.testConfiguration({
          id: record.id,
        })) as RelayOperationResult;
        await Modal.info({
          width: '26rem',
          title: result?.ready ? '配置测试通过' : '配置测试未通过',
          content: result?.message || '未返回测试结果。',
        });
        return record;
      },
      label: '测试配置',
      reloadAfterAction: false as const,
      successMessage: false as const,
    },
    {
      handler: async (record: RelayRouteRecord) => {
        const result = (await emailRelayRouteService.preview({
          id: record.id,
        })) as RelayOperationResult;
        await Modal.info({
          width: '26rem',
          title: result?.ready ? '预检通过' : '预检未通过',
          content:
            [...(result?.errors || []), ...(result?.warnings || [])].join(
              '\n',
            ) || '提供商配置和路由目标可以同步。',
        });
        return record;
      },
      label: '预检',
      reloadAfterAction: false as const,
      successMessage: false as const,
    },
    {
      handler: async (record: RelayRouteRecord) => {
        const result = (await emailRelayRouteService.previewDns({
          id: record.id,
        })) as RelayOperationResult;
        await Modal.info({
          width: '26rem',
          title: result?.ready ? 'DNS 已就绪' : 'DNS 需要处理',
          content: result?.message || '未返回 DNS 预检信息。',
        });
        return record;
      },
      label: '预检DNS',
      reloadAfterAction: false as const,
      successMessage: false as const,
    },
    {
      confirmText: '确认将当前路由同步到邮件提供商吗？',
      handler: async (record: RelayRouteRecord) => {
        await emailRelayRouteService.sync({ id: record.id });
        message.success('邮件路由已同步');
        return record;
      },
      label: '同步',
    },
    {
      confirmText:
        '确认同步或补回 Forward Email 验证记录吗？系统只补缺，不覆盖或删除记录。',
      handler: async (record: RelayRouteRecord) => {
        const result = (await emailRelayRouteService.syncDns({
          id: record.id,
        })) as RelayOperationResult;
        await Modal.info({
          width: '26rem',
          title: result?.ready ? 'DNS 同步完成' : 'DNS 未自动同步',
          content: result?.message || '未返回 DNS 同步信息。',
        });
        return record;
      },
      label: '同步/修复DNS',
      reloadAfterAction: false as const,
      successMessage: false as const,
    },
    {
      confirmText:
        '确认删除当前路由在邮件提供商中的资源吗？本地路由记录会保留。',
      handler: async (record: RelayRouteRecord) => {
        await emailRelayRouteService.removeProviderResource({ id: record.id });
        message.success('邮件提供商资源已删除');
        return record;
      },
      label: '删除提供商资源',
    },
  ].filter(
    (action) =>
      advanced.value || ['自动配置', '测试配置'].includes(action.label),
  ),
}));
</script>

<template>
  <CrudPage :config="pageConfig">
    <template #toolbar-extra>
      <Button :aria-pressed="advanced" @click="advanced = !advanced">
        {{ advanced ? '收起高级操作' : '高级操作' }}
      </Button>
    </template>
    <template #form-field-targetList="{ disabled, formState }">
      <RelayTargetManager
        :disabled="disabled"
        :items="formState.targetList"
        @update:items="formState.targetList = $event"
      />
    </template>
  </CrudPage>
</template>
