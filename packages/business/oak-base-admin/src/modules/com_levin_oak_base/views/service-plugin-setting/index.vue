<script lang="ts" setup>
import type { ProviderOnboardingGuidance } from '../provider-onboarding-guidance';
import type { ProviderSelectionModes } from '../provider-selection-mode';

import { computed, onMounted, ref } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import { usePermission } from '@levin/admin-framework';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import {
  isPlatformUser,
  isSuperAdminUser,
} from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Input, InputNumber, Select, Switch } from 'ant-design-vue';

import { servicePluginService } from '../../api/service-plugin-service';
import { servicePluginSettingService } from '../../api/service-plugin-setting-service';
import {
  buildProviderConfigurationUpdate,
  prepareProviderSettingSubmit,
} from '../provider-configuration-update';
import ProviderGuidance from '../provider-onboarding-guidance.vue';
import {
  allowsMultipleActiveProviders,
  allowsMultipleProviderInstances,
  describeProviderConfiguration,
  getProviderSelectionMode,
  parseProviderSelectionModesResponse,
} from '../provider-selection-mode';
import {
  filterServiceProviderOption,
  resolveServiceProviderName,
} from '../service-provider-display-name';
import SettingCrudPage from '../setting-crud-page.vue';
import { servicePluginSettingPageCrudConfig } from './config';
import { filterServicePluginOption } from './plugin-option-search';

interface ServicePluginProvider {
  allowMultipleConfigurations?: boolean | null;
  code?: string;
  configEditor?: string;
  disabled?: boolean;
  name?: string;
  onboardingGuidance?: ProviderOnboardingGuidance;
}

interface ServicePluginRecord {
  allowMultipleConfigurations?: boolean | null;
  enable?: boolean;
  groupName?: string;
  id: string;
  name?: string;
  pluginTypeName?: string;
  providerList?: ServicePluginProvider[];
}

interface ServicePluginSettingRecord {
  id?: string;
  optimisticLock?: number;
  servicePlugin?: ServicePluginRecord;
  servicePluginId?: string;
  servicePluginProviderCode?: string;
  servicePluginProviderInstanceCode?: string;
  tenantId?: null | string;
  usageCount?: number;
  usageWeight?: number;
  value?: Record<string, any>;
}

const plugins = ref<ServicePluginRecord[]>([]);
const pluginsLoading = ref(false);
const providerSelectionModes = ref<ProviderSelectionModes>({});
const modesReady = ref(false);
const permission = usePermission();
const userStore = useUserStore();

function normalizeText(value: unknown) {
  return String(value ?? '').trim();
}

function getPluginOptionLabel(plugin: ServicePluginRecord) {
  const name = normalizeText(plugin.name) || plugin.id;
  const pluginTypeName = normalizeText(plugin.pluginTypeName);

  return pluginTypeName ? `${name}（${pluginTypeName}）` : name;
}

const pluginOptions = computed(() =>
  plugins.value.map((plugin) => ({
    label: getPluginOptionLabel(plugin),
    value: plugin.id,
  })),
);
function getListItems<T>(result: any): T[] {
  if (Array.isArray(result)) {
    return result;
  }

  return result?.items || result?.records || result?.list || result?.data || [];
}

function getProviders(formState: Record<string, any>) {
  return (
    plugins.value.find((plugin) => plugin.id === formState.servicePluginId)
      ?.providerList || []
  ).filter((provider) => provider.code && !provider.disabled);
}

function getProviderOptions(formState: Record<string, any>) {
  return getProviders(formState).map((provider) => ({
    label: resolveServiceProviderName(provider),
    value: provider.code!,
  }));
}

function getPlugin(record: ServicePluginSettingRecord) {
  return (
    record.servicePlugin ||
    plugins.value.find((plugin) => plugin.id === record.servicePluginId)
  );
}

function getPluginName(record: ServicePluginSettingRecord) {
  const plugin = getPlugin(record);
  return plugin?.name || record.servicePluginId || '-';
}

function getMode(pluginId?: string) {
  return getProviderSelectionMode(providerSelectionModes.value, pluginId);
}

function allowsProviderInstances(pluginId?: string, providerCode?: string) {
  const plugin = plugins.value.find((item) => item.id === pluginId);
  return allowsMultipleProviderInstances(plugin, providerCode);
}

function isMultiChoice(record?: ServicePluginSettingRecord) {
  return allowsMultipleActiveProviders(getMode(record?.servicePluginId));
}

const guardedCrudConfig = computed(() => ({
  ...servicePluginSettingPageCrudConfig,
  allowCreate: modesReady.value,
  allowEdit: modesReady.value,
  transformSubmit: (
    values: Record<string, any>,
    editingRecord: null | Record<string, any>,
  ) => {
    if (
      !modesReady.value ||
      !getMode(values.servicePluginId || editingRecord?.servicePluginId)
    ) {
      throw new Error('供应商选择模式未加载，无法保存插件设置');
    }
    return prepareProviderSettingSubmit(values, Boolean(editingRecord));
  },
}));

function getProviderName(record: ServicePluginSettingRecord) {
  const plugin = getPlugin(record);
  const provider = plugin?.providerList?.find(
    (item) => item.code === record.servicePluginProviderCode,
  );
  return provider
    ? resolveServiceProviderName(provider)
    : record.servicePluginProviderCode || '-';
}

function getProviderConfigurationStatus(record: ServicePluginSettingRecord) {
  const code = record.servicePluginProviderCode;
  const provider = getPlugin(record)?.providerList?.find(
    (item) => item.code === code,
  );
  return describeProviderConfiguration(
    Boolean(provider?.disabled),
    code ? record.value?.[code] : undefined,
  );
}

function currentProvider(record: ServicePluginSettingRecord) {
  return getPlugin(record)?.providerList?.find(
    (item) => item.code === record.servicePluginProviderCode,
  );
}

// 仅编辑当前供应商配置，普通编辑与值更新使用独立载荷。
const valueAdapter = {
  allowed(record: Record<string, any>, edit: boolean) {
    if (
      !record.id ||
      !record.servicePluginProviderCode ||
      !Object.hasOwn(record, 'value') ||
      !permission.canCall(servicePluginSettingService, 'retrieve')
    )
      return false;
    if (!edit) return true;
    return (
      permission.canCall(servicePluginSettingService, 'update') &&
      (record.editable === true || isSuperAdminUser(userStore.userInfo)) &&
      Number.isInteger(record.optimisticLock) &&
      modesReady.value &&
      Boolean(getMode(record.servicePluginId)) &&
      Boolean(currentProvider(record))
    );
  },
  prepare(record: Record<string, any>) {
    const code = record.servicePluginProviderCode;
    return {
      id: record.id,
      name: `${getPluginName(record)} / ${getProviderName(record)}`,
      editor: currentProvider(record)?.configEditor?.trim() || 'json',
      valueType: 'Json',
      // Vue 代理不能直接 structuredClone，按配置的 JSON 传输格式复制。
      // eslint-disable-next-line unicorn/prefer-structured-clone
      valueContent: JSON.parse(JSON.stringify(record.value?.[code] ?? {})),
    };
  },
  payload(record: Record<string, any>, value: unknown) {
    return buildProviderConfigurationUpdate(
      record,
      record.servicePluginProviderCode,
      value,
      isPlatformUser(userStore.userInfo),
    );
  },
};

function handlePluginChange(formState: Record<string, any>, pluginId?: string) {
  formState.servicePluginId = pluginId;
  const providerCodes = new Set(
    getProviders(formState).map((item) => item.code),
  );
  if (!providerCodes.has(formState.servicePluginProviderCode)) {
    formState.servicePluginProviderCode = undefined;
  }
  formState.servicePluginProviderInstanceCode = 'default';
  formState.usageWeight = 1;
}

// 切换供应商后恢复默认实例，避免把上一家的实例编码带入新配置。
function handleProviderChange(
  formState: Record<string, any>,
  providerCode?: string,
) {
  formState.servicePluginProviderCode = providerCode;
  formState.servicePluginProviderInstanceCode = 'default';
}

async function loadPlugins() {
  pluginsLoading.value = true;
  modesReady.value = false;
  try {
    const [result, modesResult] = await Promise.all([
      servicePluginService.list({ enable: true, pageIndex: 1, pageSize: 500 }),
      servicePluginService.providerSelectionModes(),
    ]);
    plugins.value = getListItems<ServicePluginRecord>(result);
    providerSelectionModes.value =
      parseProviderSelectionModesResponse(modesResult);
    modesReady.value = true;
  } catch (error) {
    console.error(error);
    providerSelectionModes.value = {};
    notifyApiErrorOnce(error);
  } finally {
    pluginsLoading.value = false;
  }
}

onMounted(() => {
  void loadPlugins();
});
</script>

<template>
  <SettingCrudPage :config="guardedCrudConfig" :value-adapter="valueAdapter">
    <template #search-field-servicePluginId="{ searchState }">
      <Select
        :filter-option="filterServicePluginOption"
        :loading="pluginsLoading"
        :options="pluginOptions"
        :value="searchState.servicePluginId"
        allow-clear
        class="w-full"
        placeholder="请选择服务插件"
        show-search
        @update:value="
          handlePluginChange(
            searchState,
            typeof $event === 'string' ? $event : undefined,
          )
        "
      />
    </template>

    <template #form-field-servicePluginId="{ editingRecord, formState }">
      <Select
        :disabled="Boolean(editingRecord?.id)"
        :filter-option="filterServicePluginOption"
        :loading="pluginsLoading"
        :options="pluginOptions"
        :value="formState.servicePluginId"
        allow-clear
        class="w-full"
        placeholder="请选择服务插件"
        show-search
        @update:value="
          handlePluginChange(
            formState,
            typeof $event === 'string' ? $event : undefined,
          )
        "
      />
    </template>

    <template #search-field-servicePluginProviderCode="{ searchState }">
      <Select
        :disabled="!searchState.servicePluginId"
        :filter-option="filterServiceProviderOption"
        :options="getProviderOptions(searchState)"
        :value="searchState.servicePluginProviderCode"
        allow-clear
        class="w-full"
        placeholder="请先选择服务插件"
        show-search
        @update:value="searchState.servicePluginProviderCode = $event"
      />
    </template>

    <template
      #form-field-servicePluginProviderCode="{ editingRecord, formState }"
    >
      <div class="space-y-1">
        <Select
          :disabled="
            Boolean(editingRecord?.id) ||
            !modesReady ||
            !formState.servicePluginId
          "
          :filter-option="filterServiceProviderOption"
          :options="getProviderOptions(formState)"
          :value="formState.servicePluginProviderCode"
          allow-clear
          class="w-full"
          placeholder="请先选择服务插件"
          show-search
          @update:value="
            handleProviderChange(
              formState,
              typeof $event === 'string' ? $event : undefined,
            )
          "
        />
        <p class="text-muted-foreground text-xs">
          每个供应商单独创建一条设置；新增默认停用，完成配置后再启用。
        </p>
      </div>
    </template>

    <template
      #form-field-servicePluginProviderInstanceCode="{
        editingRecord,
        formState,
      }"
    >
      <Input
        v-if="
          editingRecord?.id ||
          !allowsProviderInstances(
            formState.servicePluginId,
            formState.servicePluginProviderCode,
          )
        "
        :value="formState.servicePluginProviderInstanceCode || 'default'"
        disabled
      />
      <Input
        v-else
        v-model:value="formState.servicePluginProviderInstanceCode"
        placeholder="例如 account-a"
      />
    </template>

    <template #form-field-usageWeight="{ formState }">
      <div class="space-y-1">
        <InputNumber
          v-model:value="formState.usageWeight"
          :disabled="
            getMode(formState.servicePluginId) !== 'MULTI_ACTIVE_BALANCED'
          "
          :min="1"
          :precision="0"
          class="w-full"
        />
        <p class="text-muted-foreground text-xs">
          权重为相对值，默认 1；均衡模式按使用次数与权重自动分配。
        </p>
      </div>
    </template>

    <template #table-cell-servicePluginId="{ record }">
      {{ getPluginName(record) }}
    </template>

    <template #table-cell-servicePluginProviderCode="{ record }">
      <div>{{ getProviderName(record) }}</div>
      <div v-if="isMultiChoice(record)" class="text-muted-foreground text-xs">
        {{ getProviderConfigurationStatus(record) }}
      </div>
    </template>

    <template #value-header="{ record }">
      <ProviderGuidance
        :guidance="currentProvider(record)?.onboardingGuidance"
        :provider-code="record.servicePluginProviderCode"
      />
    </template>
    <template #value-options="{ record, state, readonly }">
      <div
        v-if="getMode(record.servicePluginId) === 'MULTI_CHOICE'"
        class="flex items-center gap-2"
      >
        <Switch
          v-model:checked="state.valueContent.enable"
          :disabled="readonly || currentProvider(record)?.disabled"
        />
        <span>{{
          currentProvider(record)?.disabled
            ? '目录禁用：当前供应商不可运行'
            : '启用当前供应商的登录与绑定'
        }}</span>
      </div>
      <p
        v-else-if="getMode(record.servicePluginId) === 'SINGLE_ACTIVE'"
        class="text-sm"
      >
        单选插件同一范围最多启用一个供应商设置。
      </p>
    </template>
  </SettingCrudPage>
</template>
