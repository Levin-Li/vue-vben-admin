<script lang="ts" setup>
import type { ClientCredentials, Site } from './access-params';

import { ref, shallowRef } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';
import { useUserStore } from '@vben/runtime/stores';

import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';
import { createPageDocumentDownloader } from '@levin/admin-framework/framework-commons/shared/page-document';
import { Button, message, Modal, Select } from 'ant-design-vue';

import { tenantSiteService } from '../../api/tenant-site-service';
import CrudPage from '../crud-page.vue';
import PatternListFormField from '../pattern-list-form-field.vue';
import { canCopy, siteOrigin } from './access-params';
import { clientAppPageCrudConfig } from './config';

const downloadPageDocument = createPageDocumentDownloader(
  import.meta.glob<string>(
    '../../../../../docs/pages/com_levin_oak_base/client-app/*.md',
    {
      eager: true,
      import: 'default',
      query: '?url&no-inline',
    },
  ),
);

const userStore = useUserStore();
const loadingId = ref<string>();
const pending = shallowRef<ClientCredentials>();
const domains = ref<string[]>([]);
const selected = ref<string>();

async function writeParams(record: ClientCredentials, domain: string) {
  if (!canCopy(userStore.userInfo, record) || !domain) {
    message.warning('对接参数不可用，请刷新后重试');
    return;
  }
  try {
    await navigator.clipboard.writeText(
      `appId: ${record.id}\nappSecure: ${record.appSignSecret}\ndomain: ${domain}`,
    );
    pending.value = undefined;
    message.success('对接参数已复制');
  } catch {
    message.error('复制失败，请检查 HTTPS 和剪贴板权限');
  }
}

async function copyParams(record: ClientCredentials) {
  if (loadingId.value || !canCopy(userStore.userInfo, record)) return;
  loadingId.value = record.id;
  try {
    const { tenantId } = record;
    const current = await rbacService.getTenantSiteInfo().catch(() => null);
    const origin = siteOrigin(current, tenantId);
    if (origin) return await writeParams(record, origin);

    if (!tenantId) {
      message.warning('未找到应用对应的站点域名');
      return;
    }
    const options = new Set<string>();
    // 站点可能分页，不能仅因第一页只有一个可用域名就自动复制。
    let loaded = 0;
    for (let pageIndex = 1; ; pageIndex++) {
      const result = (await tenantSiteService.list({
        tenantId,
        enable: true,
        pageIndex,
        pageSize: 100,
        requireTotals: true,
      })) as { items?: Site[]; totals?: number };
      const sites = result?.items ?? [];
      for (const site of sites) {
        const domain = siteOrigin(site, tenantId);
        if (domain) options.add(domain);
      }
      loaded += sites.length;
      if (loaded >= (result?.totals ?? 0)) break;
      if (!sites.length || loaded >= 10000) {
        message.warning('站点列表不完整，请从目标租户站点访问');
        return;
      }
    }
    domains.value = [...options];
    const [first] = domains.value;
    if (!first) {
      message.warning('未找到该租户的可用站点域名');
    } else if (options.size === 1) {
      await writeParams(record, first);
    } else {
      selected.value = undefined;
      pending.value = record;
    }
  } catch {
    message.error('无法读取租户站点，请检查站点查询权限');
  } finally {
    loadingId.value = undefined;
  }
}
</script>

<template>
  <CrudPage :config="clientAppPageCrudConfig">
    <template #toolbar-extra="{ isListOperationVisible }">
      <Button
        v-if="isListOperationVisible('ClientApp:downloadGuide', true)"
        @click="downloadPageDocument('第三方应用API接入指南.md')"
      >
        <IconifyIcon icon="lucide:file-down" />
        下载对接文档
      </Button>
    </template>
    <template #row-actions="{ record }">
      <Button
        v-if="canCopy(userStore.userInfo, record)"
        type="link"
        :loading="loadingId === record.id"
        @click="copyParams(record)"
      >
        复制对接参数
      </Button>
    </template>
    <template #form-field-allowedPathPatterns="{ field, formState }">
      <PatternListFormField v-model="formState[field.key]" :field="field" />
    </template>
    <template #form-field-allowedIpList="{ field, formState }">
      <PatternListFormField v-model="formState[field.key]" :field="field" />
    </template>
  </CrudPage>
  <Modal
    :open="!!pending"
    title="选择对接域名"
    ok-text="复制对接参数"
    :ok-button-props="{ disabled: !selected }"
    @cancel="pending = undefined"
    @ok="pending && selected && writeParams(pending, selected)"
  >
    <Select
      v-model:value="selected"
      class="w-full"
      placeholder="请选择第三方访问的站点"
      :options="domains.map((value) => ({ label: value, value }))"
    />
  </Modal>
</template>
