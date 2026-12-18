<script setup lang="ts">
import type {
  AiModelConfigurationInput,
  AiModelConfigurationView,
  AiModelScope,
} from '../api/ai-model-configuration-service';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { agentProviderPreset } from '@levin/admin-framework';
import { filterCrudLocalSelectOption } from '@levin/admin-framework/framework-commons/shared/crud-local-search';
import { AutoComplete } from 'ant-design-vue';

import { activeModelIds } from '../api/ai-browser-agent-service';
import {
  catalogUrl,
  fetchModelIds,
  preferredChatModel,
  suggestedModels,
} from '../api/ai-model-catalog';
import { aiModelConfigurationService } from '../api/ai-model-configuration-service';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const emit = defineEmits<{ close: []; saved: [] }>();
const labels: Record<AiModelScope, string> = {
  personal: '个人',
  organization: '当前组织',
  tenant: '当前租户',
  platform: '平台默认',
};
const providers = ref<string[]>([]);
const availableScopes = ref<AiModelScope[]>([]);
const scope = ref<AiModelScope>('personal');
const provider = ref('openai');
const loaded = ref(false);
const records = ref<AiModelConfigurationView[]>([]);
const name = ref('');
const baseUrl = ref('');
const apiKey = ref('');
const keyConfigured = ref(false);
const defaultModel = ref('default');
const aliases = ref<Array<{ alias: string; id: string }>>([
  { alias: 'default', id: '' },
]);
const timeoutSeconds = ref(60);
const enabled = ref(true);
const version = ref<number>();
const busy = ref(false);
const message = ref('');
let requestController = new AbortController();
let sequence = 0;
// 只更新未被用户编辑的新建默认行。
let autoRow: undefined | { alias: string; id: string };
let autoTimer: ReturnType<typeof setTimeout> | undefined;
const remoteIds = ref<string[]>([]);
const catalogMessage = ref('');
const fetching = ref(false);
const search = ref('');
const official = computed(() => catalogUrl(provider.value, baseUrl.value));
const modelOptions = computed(() => {
  const saved = records.value.find(
    (item) => item.providerCode === provider.value,
  );
  const choices = new Set([
    ...Object.values(saved?.models ?? {}),
    ...remoteIds.value,
    ...suggestedModels(provider.value),
  ]);
  return [...choices]
    .map((value) => ({ label: value, value }))
    .filter((item) => filterCrudLocalSelectOption(search.value, item));
});
let catalogRequest: AbortController | undefined;
function clearCatalog() {
  clearTimeout(autoTimer);
  catalogRequest?.abort();
  catalogRequest = undefined;
  remoteIds.value = [];
  fetching.value = false;
  search.value = '';
  catalogMessage.value = '';
}
watch([provider, scope, apiKey, baseUrl], clearCatalog, { flush: 'sync' });

watch(
  [loaded, provider, scope, baseUrl, apiKey, busy],
  () => {
    clearTimeout(autoTimer);
    if (loaded.value && official.value && !busy.value)
      autoTimer = setTimeout(
        () => void refreshCatalog(),
        apiKey.value ? 750 : 80,
      );
  },
  { flush: 'post' },
);
async function refreshCatalog() {
  clearTimeout(autoTimer);
  if (!loaded.value || busy.value || fetching.value || !official.value) return;
  const controller = new AbortController();
  catalogRequest = controller;
  fetching.value = true;
  catalogMessage.value = '';
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const typed = !!apiKey.value.trim();
    const ids = typed
      ? await fetchModelIds(
          provider.value,
          baseUrl.value,
          apiKey.value,
          controller.signal,
        )
      : await activeModelIds(provider.value, baseUrl.value, controller.signal);
    if (catalogRequest !== controller) return;
    controller.signal.throwIfAborted();
    if (!ids) {
      catalogMessage.value =
        '当前没有生效的官方网页凭证，输入 Key 后自动获取。';
      return;
    }
    const choice = preferredChatModel(provider.value, ids);
    remoteIds.value = choice
      ? [choice, ...ids.filter((id) => id !== choice)]
      : ids;
    const row = aliases.value[0];
    const select =
      choice &&
      row &&
      row === autoRow &&
      row.alias === 'default' &&
      defaultModel.value === 'default';
    if (select && choice && row) row.id = choice;
    let notice = '无法确认最新兼容型号，请手动选择。';
    if (choice) notice = select ? `已选 ${choice}` : '保留当前选择。';
    const origin = typed ? '输入的 Key' : '当前生效的网页配置';
    catalogMessage.value = `通过${origin}获取了 ${ids.length} 个模型。${notice}`;
  } catch (error) {
    if (catalogRequest === controller) {
      const status =
        error instanceof Error &&
        error.message.match(/^模型目录不可用 HTTP (\d+)$/)?.[1];
      let reason = '获取失败，请检查网络、跨域或配置';
      if (status) reason = `目录请求失败 HTTP ${status}`;
      if (controller.signal.aborted) reason = '获取超时';
      catalogMessage.value = `${reason}，仍可手动输入。`;
    }
  } finally {
    clearTimeout(timer);
    if (catalogRequest === controller) fetching.value = false;
  }
}

function clearSecret() {
  apiKey.value = '';
}
function applyProvider() {
  clearSecret();
  const found = records.value.find(
    (item) => item.providerCode === provider.value,
  );
  // 读取失败或已有配置时禁止用默认值替换服务端数据。
  const preset =
    loaded.value && !found ? agentProviderPreset(provider.value) : undefined;
  name.value = found?.name ?? '';
  baseUrl.value = found?.baseUrl ?? preset?.baseUrl ?? '';
  keyConfigured.value = found?.keyConfigured ?? false;
  defaultModel.value = found?.defaultModel ?? 'default';
  const entries = Object.entries(found?.models ?? {});
  aliases.value =
    entries.length > 0
      ? entries.map(([alias, id]) => ({ alias, id }))
      : [{ alias: 'default', id: preset?.model ?? '' }];
  autoRow = found ? undefined : aliases.value[0];
  timeoutSeconds.value = found?.timeoutSeconds ?? 60;
  enabled.value = found?.enabled ?? true;
  version.value = found?.version;
}

async function loadScope() {
  loaded.value = false;
  requestController.abort();
  requestController = new AbortController();
  const current = ++sequence;
  clearSecret();
  busy.value = true;
  message.value = '';
  try {
    const result = await aiModelConfigurationService.list(
      scope.value,
      requestController.signal,
    );
    if (current !== sequence) return;
    if (!Array.isArray(result)) throw new Error('invalid response');
    loaded.value = true;
    records.value = result;
    applyProvider();
  } catch {
    if (current === sequence) {
      records.value = [];
      applyProvider();
      message.value = '读取配置失败，请检查当前范围和权限。';
    }
  } finally {
    if (current === sequence) busy.value = false;
  }
}

onMounted(async () => {
  const initialSequence = sequence;
  busy.value = true;
  try {
    const [result, providerResult] = await Promise.all([
      aiModelConfigurationService.scopes(requestController.signal),
      aiModelConfigurationService.providers(requestController.signal),
    ]);
    if (initialSequence !== sequence) return;
    providers.value = Array.isArray(providerResult)
      ? [
          ...new Set(
            providerResult.filter(
              (value) =>
                typeof value === 'string' && /^[a-z][\w-]{0,31}$/.test(value),
            ),
          ),
        ]
      : [];
    if (providers.value.length === 0) {
      message.value = '当前没有可用的网页供应商。';
      return;
    }
    if (!providers.value.includes(provider.value))
      provider.value = providers.value[0] ?? '';
    availableScopes.value = Array.isArray(result)
      ? result.filter((value) => Object.hasOwn(labels, value))
      : [];
    if (availableScopes.value.length === 0) {
      message.value = '当前账号没有可维护的配置范围。';
      return;
    }
    if (availableScopes.value.includes(scope.value)) {
      await loadScope();
    } else {
      scope.value = availableScopes.value[0] ?? 'personal';
    }
  } catch {
    if (initialSequence === sequence)
      message.value = '读取配置范围失败，请检查登录状态和加密连接。';
  } finally {
    if (initialSequence === sequence) busy.value = false;
  }
});

watch(scope, () => {
  if (availableScopes.value.length > 0) void loadScope();
});
watch(provider, applyProvider);
onBeforeUnmount(() => {
  clearCatalog();
  sequence++;
  loaded.value = false;
  requestController.abort();
  clearSecret();
});

async function save() {
  if (busy.value || !loaded.value) return;
  const current = sequence;
  message.value = '';
  try {
    const models: Record<string, string> = Object.create(null);
    for (const row of aliases.value) {
      const alias = row.alias.trim();
      const id = row.id.trim();
      if (
        !alias ||
        !id ||
        alias.length > 256 ||
        id.length > 256 ||
        Object.hasOwn(models, alias) ||
        ['__proto__', 'constructor', 'prototype'].includes(alias)
      )
        throw new Error('invalid models');
      models[alias] = id;
    }
    if (
      !Object.hasOwn(models, defaultModel.value) ||
      !baseUrl.value.trim() ||
      (!keyConfigured.value && !apiKey.value.trim())
    )
      throw new Error('missing configuration');
    const payload: AiModelConfigurationInput = {
      scope: scope.value,
      providerCode: provider.value,
      name: name.value.trim(),
      baseUrl: baseUrl.value.trim(),
      ...(apiKey.value ? { apiKey: apiKey.value } : {}),
      defaultModel: defaultModel.value,
      models,
      timeoutSeconds: Number(timeoutSeconds.value),
      enabled: enabled.value,
      ...(version.value === undefined
        ? {}
        : { expectedVersion: version.value }),
    };
    busy.value = true;
    await aiModelConfigurationService.save(payload, requestController.signal);
    if (current !== sequence) return;
    clearSecret();
    emit('saved');
    await loadScope();
    message.value = '配置已保存。';
  } catch {
    clearSecret();
    if (current === sequence)
      message.value =
        '保存失败，请检查模型、地址、权限和服务端密钥保护配置后重试。';
  } finally {
    if (current === sequence) busy.value = false;
  }
}
</script>

<template>
  <div class="model-settings-backdrop" role="presentation">
    <section
      class="model-settings"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-model-settings-title"
    >
      <header>
        <h2 id="ai-model-settings-title">AI 模型配置</h2>
        <button type="button" @click="emit('close')">关闭</button>
      </header>
      <p>
        浏览器直接请求供应商。使用共享配置时，获准用户可在浏览器中取得对应密钥，请设置供应商额度。
      </p>
      <form @submit.prevent="save">
        <div class="fields">
          <label>
            <span>配置范围</span>
            <select v-model="scope" :disabled="busy">
              <option v-for="item in availableScopes" :key="item" :value="item">
                {{ labels[item] }}
              </option>
            </select>
          </label>
          <label>
            <span>模型供应商</span>
            <select v-model="provider" :disabled="busy">
              <option v-for="item in providers" :key="item" :value="item">
                {{ agentProviderPreset(item)?.name ?? item }}
              </option>
            </select>
          </label>
          <label>
            <span>配置名称</span>
            <input v-model="name" maxlength="128" :disabled="busy" />
          </label>
          <label>
            <span>HTTPS 接口地址</span>
            <input
              v-model="baseUrl"
              type="url"
              maxlength="2048"
              required
              :disabled="busy"
              placeholder="https://..."
            />
          </label>
          <label>
            <span>网页专用 API Key</span>
            <input
              v-model="apiKey"
              type="password"
              autocomplete="new-password"
              :disabled="busy"
              :placeholder="keyConfigured ? '已设置；留空保留' : '首次保存必填'"
            />
          </label>
          <label>
            <span>超时时间（秒）</span>
            <input
              v-model.number="timeoutSeconds"
              type="number"
              min="1"
              max="120"
              required
              :disabled="busy"
            />
          </label>
        </div>
        <fieldset>
          <legend>模型映射</legend>
          <div class="catalog-tools">
            <button
              type="button"
              :disabled="busy || !loaded || fetching || !official"
              @click="refreshCatalog"
            >
              {{ fetching ? '正在获取…' : '获取模型' }}
            </button>
            <small role="status">{{
              catalogMessage ||
              (!official
                ? '自定义地址可选预置模型或手动输入。'
                : '自动获取当前生效的网页模型，输入 Key 可刷新。')
            }}</small>
          </div>
          <div v-for="(row, index) in aliases" :key="index" class="model-row">
            <input
              v-model="row.alias"
              aria-label="模型别名"
              placeholder="别名"
              maxlength="256"
              :disabled="busy"
            />
            <AutoComplete
              v-bind="selectViewport.select"
              :value="row.id"
              @update:value="
                autoRow = undefined;
                row.id = typeof $event === 'string' ? $event : '';
              "
              class="model-picker"
              :options="modelOptions"
              :filter-option="false"
              :dropdown-style="{ zIndex: 1300 }"
              :disabled="busy"
              allow-clear
              @focus="search = ''"
              @search="search = $event"
              @select="search = ''"
            >
              <input
                aria-label="供应商模型 ID"
                placeholder="供应商模型 ID"
                maxlength="256"
                autocomplete="off"
              />
            </AutoComplete>
            <button
              type="button"
              :disabled="busy || aliases.length === 1"
              @click="aliases.splice(index, 1)"
            >
              删除
            </button>
          </div>
          <button
            type="button"
            :disabled="busy || aliases.length >= 100"
            @click="aliases.push({ alias: '', id: '' })"
          >
            添加模型
          </button>
        </fieldset>
        <div class="fields">
          <label>
            <span>默认模型别名</span>
            <select v-model="defaultModel" :disabled="busy">
              <option
                v-for="row in aliases"
                :key="row.alias"
                :value="row.alias"
              >
                {{ row.alias }}
              </option>
            </select>
          </label>
          <label class="switch">
            <input v-model="enabled" type="checkbox" :disabled="busy" />
            <span>启用此范围的配置</span>
          </label>
        </div>
        <p v-if="message" role="status">{{ message }}</p>
        <button
          type="submit"
          :disabled="busy || !loaded || availableScopes.length === 0"
        >
          保存配置
        </button>
      </form>
    </section>
  </div>
</template>

<style scoped>
.model-settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: hsl(var(--overlay));
}
.model-settings {
  box-sizing: border-box;
  width: min(47.5rem, 100%);
  max-height: 90vh;
  overflow: auto;
  padding: 1.25rem;
  border-radius: 0.75rem;
  background: hsl(var(--background));
  color: hsl(var(--foreground));
}
.model-settings * {
  box-sizing: border-box;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
h2 {
  margin: 0;
  font-size: 1.125rem;
}
p {
  margin: 0.625rem 0;
  line-height: 1.5;
}
form,
label {
  display: grid;
  gap: 0.5rem;
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}
input,
select,
textarea {
  width: 100%;
  min-width: 0;
  padding: 0.4375rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.3125rem;
  background: transparent;
  color: inherit;
}
fieldset {
  margin: 0.375rem 0;
  padding: 0.625rem;
  border: 1px solid hsl(var(--border));
}
.model-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.catalog-tools {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  margin-bottom: 0.625rem;
}
.catalog-tools small {
  color: hsl(var(--muted-foreground));
}
.model-picker {
  width: 100%;
  min-width: 0;
}
.model-picker input {
  padding-right: 2rem;
}
.switch {
  display: flex;
  align-items: center;
}
.switch input {
  width: auto;
}
button {
  padding: 0.375rem 0.625rem;
  color: hsl(var(--secondary-foreground));
  background: hsl(var(--secondary));
  border: 1px solid hsl(var(--border));
  border-radius: 0.3125rem;
  cursor: pointer;
}
button[type='submit'] {
  color: hsl(var(--primary-foreground));
  background: hsl(var(--primary));
}
@media (max-width: 600px) {
  .fields {
    grid-template-columns: 1fr;
  }
  .model-row {
    grid-template-columns: 1fr;
  }
}
</style>
