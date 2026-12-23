<script setup lang="ts">
import type {
  SettingScope,
  PersonalModels,
} from '../api/ai-model-configuration-service';
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import {
  Alert,
  AutoComplete,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Radio,
  Select,
} from 'ant-design-vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import { agentProviderPreset } from '@levin/admin-framework';
import {
  checkAgentModel,
  configuredModels,
} from '../api/ai-browser-agent-service';
import {
  catalogUrl,
  preferredChatModel,
  suggestedModels,
} from '../api/ai-model-catalog';
import {
  aiModelConfigurationService as api,
  scopeNames,
} from '../api/ai-model-configuration-service';

const emit = defineEmits<{ close: []; saved: [] }>();
const vendors = ['openai', 'qwen', 'deepseek', 'kimi', 'glm', 'minimax'];
type Account = PersonalModels['settings'][number];
const data = ref<PersonalModels>({
  groups: [],
  writableScopes: [],
  publicScope: 'PLATFORM',
  settings: [],
});
const scope = ref<SettingScope>('PERSONAL');
const writable = computed(() =>
  data.value.writableScopes.includes(scope.value),
);
const groupDefault = computed(
  () =>
    data.value.groups.find((g) => g.scope === scope.value)?.document
      .defaultConfigId,
);
const search = ref('');
const matches = computed(() =>
  data.value.settings.filter((item) =>
    [
      item.name,
      item.providerCode,
      ...Object.keys(item.models),
      ...Object.values(item.models),
    ]
      .join(' ')
      .toLowerCase()
      .includes(search.value.trim().toLowerCase()),
  ),
);
function blank(providerCode = 'openai') {
  const preset = agentProviderPreset(providerCode);
  return {
    providerCode,
    baseUrl: preset?.baseUrl ?? '',
    rows: [{ id: preset?.model ?? '', alias: '' }],
    index: 0,
    name: '',
    enabled: true,
    timeoutSeconds: 60,
    makeDefault: false,
    configId: undefined as string | undefined,
  };
}
const form = ref(blank());
const key = ref('');
const replacing = ref(false);
const saved = computed(() =>
  data.value.settings.find((a) => a.configId === form.value.configId),
);
const url = computed(() => form.value.baseUrl.trim().replace(/\/+$/, ''));
const same = computed(
  () =>
    saved.value &&
    saved.value.baseUrl === url.value &&
    saved.value.providerCode === form.value.providerCode,
);
const baseline = ref('');
const dirty = computed(
  () => !!key.value || JSON.stringify(form.value) !== baseline.value,
);
const catalog = ref<string[]>([]);
const status = ref<Record<string, string>>(Object.create(null));
const busy = ref('');
const ready = ref(false);
const message = ref('');
const error = ref('');
const life = new AbortController();
const modal = ref<HTMLDialogElement>();
const selectViewport = useSelectViewport();
const locked = computed(() => !!busy.value || !ready.value || !writable.value);
const providerOptions = vendors.map((value) => ({
  value,
  label: agentProviderPreset(value)?.name,
}));
// 原生 dialog 位于浏览器顶层，挂到 body 的选项会被遮住。
function popupContainer(trigger: HTMLElement) {
  return modal.value ?? trigger.parentElement!;
}
const modelSearch = ref('');
function resetSearch() {
  modelSearch.value = '';
}
onBeforeUnmount(() => {
  life.abort();
  key.value = '';
});
watch(
  () => [form.value.configId, form.value.providerCode, url.value, key.value],
  () => {
    catalog.value = [];
    status.value = Object.create(null);
  },
  { flush: 'sync' },
);
function open(item?: Account) {
  scope.value = item?.scope ?? 'PERSONAL';
  touched.value = false;
  const rows = Object.entries(item?.models ?? {}).map(([alias, id]) => ({
    // 存储时空名称使用 ID，重新编辑时恢复自动跟随，避免切换后仍显示旧 ID。
    alias: alias === id ? '' : alias,
    id,
  }));
  form.value = item
    ? {
        name: item.name,
        configId: item.configId,
        providerCode: item.providerCode,
        baseUrl: item.baseUrl,
        timeoutSeconds: item.timeoutSeconds,
        enabled: item.enabled,
        makeDefault: item.configId === groupDefault.value,
        rows,
        index: Math.max(
          0,
          rows.findIndex((row) => (row.alias || row.id) === item.defaultModel),
        ),
      }
    : { ...blank(), makeDefault: !groupDefault.value };
  baseline.value = JSON.stringify(form.value);
  key.value = '';
  replacing.value = false;
  status.value = Object.create(null);
  catalog.value = [];
  message.value = '';
  error.value = '';
}
function discard() {
  return (
    !busy.value && (!dirty.value || window.confirm('放弃当前未保存的更改？'))
  );
}
function changeVendor() {
  touched.value = false;
  const preset = blank(form.value.providerCode);
  Object.assign(form.value, {
    baseUrl: preset.baseUrl,
    rows: preset.rows,
    index: 0,
  });
  key.value = '';
}
function duplicate() {
  scope.value = 'PERSONAL';
  touched.value = true;
  form.value.configId = undefined;
  form.value.name += ' 副本';
  form.value.makeDefault = false;
  key.value = '';
  status.value = Object.create(null);
  catalog.value = [];
  message.value = '已创建副本，请输入独立密钥后保存。';
}
async function run(label: string, work: () => Promise<void>) {
  if (busy.value) return;
  busy.value = label;
  error.value = '';
  message.value = '';
  try {
    await work();
  } catch (cause) {
    // 仅映射已知业务错误，避免展示供应商原文、请求内容或异常栈。
    if (label === '保存') {
      const failure = cause as {
        message?: string;
        msg?: string;
        response?: { data?: { msg?: string } };
      } | null;
      const reason =
        failure?.response?.data?.msg ?? failure?.msg ?? failure?.message;
      switch (reason) {
        case 'AI 模型密钥保护未配置':
          error.value =
            '服务器的 AI 模型密钥保护未配置，请联系管理员检查配置。无需更换 API Key。';
          break;
        case 'AI 模型密钥保护文件不可用':
          error.value = '服务器无法读取模型密钥，请联系管理员检查服务端配置。';
          break;
        case '模型配置版本已变化，请重新加载':
          error.value = '配置已被修改，请重新打开设置后再试。';
          break;
        case '无权在该范围创建设置':
        case '无权维护此范围的设置':
          error.value = '你没有权限保存到此范围，请选择其他使用范围。';
          break;
        default:
          error.value = '模型配置保存失败，请稍后重试。';
      }
      return;
    }
    error.value =
      label +
      '失败。' +
      (label === '获取模型'
        ? '请检查密钥、跨域许可或手动填写模型。'
        : '请检查配置和网络。如有并发修改，请重新打开设置。');
  } finally {
    busy.value = '';
  }
}
function refresh(next: PersonalModels) {
  data.value = next;
  search.value = '';
  open(
    next.saved ??
      next.settings.find((a) => a.configId === next.defaultConfigId) ??
      next.settings[0],
  );
  ready.value = true;
}
function load() {
  return run('加载', async () => refresh(await api.list(life.signal)));
}
onMounted(() => {
  modal.value?.showModal?.();
  void load();
});
function connection() {
  return {
    apiKey: key.value.trim() || undefined,
    configId: replacing.value ? undefined : form.value.configId,
    baseUrl: url.value,
    vendor: form.value.providerCode,
    timeoutSeconds: form.value.timeoutSeconds,
  };
}
const candidates = computed(() => [
  ...new Set([...catalog.value, ...suggestedModels(form.value.providerCode)]),
]);
const modelOptions = computed(() =>
  candidates.value
    .filter((id) =>
      id.toLowerCase().includes(modelSearch.value.trim().toLowerCase()),
    )
    .map((value) => ({ value })),
);
const touched = ref(false);
let pending: AbortController | undefined;
watch(
  () => [
    form.value.configId,
    form.value.providerCode,
    url.value,
    key.value,
    replacing.value,
    ready.value,
  ],
  (_, __, cleanup) => {
    pending?.abort();
    if (
      !ready.value ||
      !catalogUrl(form.value.providerCode, url.value) ||
      (!key.value.trim() &&
        (!same.value || !saved.value?.enabled || replacing.value))
    )
      return;
    const request = new AbortController();
    pending = request;
    const timer = setTimeout(async () => {
      if (request.signal.aborted || busy.value) return;
      try {
        const ids = await configuredModels(
          connection(),
          AbortSignal.any([
            life.signal,
            request.signal,
            AbortSignal.timeout(15000),
          ]),
        );
        if (request.signal.aborted || busy.value) return;
        catalog.value = ids;
        const model = preferredChatModel(form.value.providerCode, ids);
        const first = form.value.rows[0];
        if (
          !touched.value &&
          !saved.value &&
          first &&
          model &&
          first.id === agentProviderPreset(form.value.providerCode)?.model
        )
          first.id = model;
      } catch {
        if (!request.signal.aborted && !busy.value && !message.value)
          message.value = '未能获取模型目录，可手动填写或重新获取。';
      }
    }, 750);
    cleanup(() => {
      clearTimeout(timer);
      request.abort();
    });
  },
);
function fetchCatalog() {
  pending?.abort();
  void run('获取模型', async () => {
    catalog.value = await configuredModels(
      connection(),
      AbortSignal.any([life.signal, AbortSignal.timeout(15000)]),
    );
    message.value =
      '已获取 ' + catalog.value.length + ' 个模型，请在模型 ID 输入框中选择。';
  });
}
function removeRow(i: number) {
  const f = form.value;
  f.rows.splice(i, 1);
  if (f.index === i) f.index = 0;
  else if (f.index > i) f.index--;
}
function check() {
  void run('检测兼容性', async () => {
    const id = form.value.rows[form.value.index]?.id.trim();
    if (!id) {
      error.value = '请先填写默认模型 ID';
      return;
    }
    status.value[id] = '检测中';
    try {
      const ok = await checkAgentModel(connection(), id, life.signal);
      status.value[id] = ok ? '检测通过' : '格式不符';
      message.value = ok
        ? '默认模型通过流式回复和模拟技能调用检查。'
        : '模型回复未符合 Web Agent 技能格式。';
    } catch {
      status.value[id] = '未通过';
      error.value = '默认模型检测失败，请检查接口、密钥、跨域许可及模型输出。';
    }
  });
}
function save() {
  if (!writable.value) return;
  const f = form.value;
  if (
    !Number.isInteger(f.timeoutSeconds) ||
    f.timeoutSeconds < 1 ||
    f.timeoutSeconds > 120
  ) {
    error.value = '超时时间请输入 1 至 120 的整数。';
    return;
  }
  const pairs = f.rows.map(
    (row) => [row.alias.trim() || row.id.trim(), row.id.trim()] as const,
  );
  if (
    !f.name.trim() ||
    !pairs.length ||
    pairs.some(
      ([name, id]) =>
        !id ||
        id.length > 256 ||
        ['__proto__', 'prototype', 'constructor'].includes(name),
    ) ||
    new Set(pairs.map((p) => p[0])).size !== pairs.length
  ) {
    error.value = '请填写配置名称和模型 ID，显示名称不能重复或使用保留字。';
    return;
  }
  if ((!same.value || replacing.value) && !key.value.trim()) {
    error.value = '请输入当前配置的密钥';
    return;
  }
  void run('保存', async () => {
    refresh(
      await api.change(
        data.value,
        scope.value,
        {
          configId: f.configId,
          providerCode: f.providerCode,
          name: f.name.trim(),
          baseUrl: url.value,
          timeoutSeconds: f.timeoutSeconds,
          enabled: f.enabled,
          makeDefault: f.enabled && f.makeDefault,
          models: Object.fromEntries(pairs),
          defaultModel: pairs[f.index]![0],
          apiKey: key.value.trim() || undefined,
        },
        life.signal,
      ),
    );
    message.value = '配置已保存';
    emit('saved');
  });
}
function remove() {
  const item = saved.value;
  if (
    !writable.value ||
    !item ||
    !window.confirm(
      '删除配置「' + item.name + '」及其密钥？已保存的会话仍会保留。',
    )
  )
    return;
  void run('删除', async () => {
    refresh(
      await api.change(data.value, scope.value, item.configId, life.signal),
    );
    message.value = '配置已删除';
    emit('saved');
  });
}
</script>

<template>
  <dialog
    ref="modal"
    aria-label="AI 模型配置"
    @cancel.prevent="discard() && emit('close')"
  >
    <header>
      <h2>AI 模型配置</h2>
      <span>Web Agent · {{ scopeNames[scope] }}</span
      ><Button
        html-type="button"
        type="text"
        aria-label="关闭"
        :disabled="!!busy"
        @click="discard() && emit('close')"
      >
        ×
      </Button>
    </header>
    <div class="body">
      <aside>
        <h3>
          已保存的配置 <small>{{ data.settings.length }}</small>
        </h3>
        <Button
          type="primary"
          :disabled="!!busy || !ready"
          @click="discard() && open()"
        >
          ＋ 新增配置
        </Button>
        <Input
          v-model:value="search"
          type="search"
          placeholder="搜索配置名称或模型"
          aria-label="搜索配置"
        />
        <div class="accounts">
          <Button
            v-for="a in matches"
            :key="a.configId"
            :disabled="!!busy"
            class="account"
            :aria-pressed="form.configId === a.configId"
            @click="discard() && open(a)"
          >
            <b>{{ a.name }}</b
            ><small v-if="a.configId === data.defaultConfigId">默认</small>
            <span
              >{{ agentProviderPreset(a.providerCode)?.name }} ·
              {{ Object.keys(a.models).length }} 个模型</span
            >
            <span :class="{ ok: a.enabled }"
              >{{ scopeNames[a.scope] }} ·
              {{ a.enabled ? '已启用' : '已停用' }}</span
            >
          </Button>
          <p v-if="ready && !matches.length">
            {{ search ? '没有匹配的配置' : '尚未保存配置' }}
          </p>
        </div>
        <span>{{
          writable ? scopeNames[scope] : scopeNames[scope] + ' · 只读'
        }}</span>
      </aside>
      <form @submit.prevent="save">
        <fieldset :disabled="locked">
          <div class="bar">
            <h3>{{ saved ? '编辑配置' : '新增配置' }}</h3>
            <span v-if="dirty">未保存</span>
            <Checkbox
              class="right"
              v-model:checked="form.makeDefault"
              :disabled="
                locked ||
                !form.enabled ||
                (!!saved && form.configId === groupDefault)
              "
              >设为默认配置</Checkbox
            >
            <Checkbox v-model:checked="form.enabled" :disabled="locked"
              >启用配置</Checkbox
            >
          </div>
          <div class="bar">
            <span>使用范围</span>
            <Radio.Group
              v-if="!saved"
              v-model:value="scope"
              name="ownership"
              :disabled="locked"
              @change="form.makeDefault = !groupDefault"
            >
              <Radio
                v-for="level in data.writableScopes"
                :key="level"
                :value="level"
                >{{ scopeNames[level] }}</Radio
              >
            </Radio.Group>
            <strong v-else
              >{{ scopeNames[scope] }}{{ writable ? '' : ' · 只读' }}</strong
            >
            <span v-if="scope === 'PERSONAL'">仅自己可用</span>
            <span v-else
              >{{
                scopeNames[scope]
              }}，可使用此模型的用户能从浏览器取得密钥。</span
            >
          </div>
          <div class="fields">
            <label
              >配置名称<Input
                v-model:value="form.name"
                required
                :maxlength="256"
                :disabled="locked"
                placeholder="例如：日常助手"
            /></label>
            <div>
              模型供应商<Select
                v-model:value="form.providerCode"
                v-bind="selectViewport.select"
                aria-label="模型供应商"
                :options="providerOptions"
                :get-popup-container="popupContainer"
                :disabled="locked"
                @change="changeVendor"
              />
            </div>
            <label
              >HTTPS 接口地址<Input
                v-model:value="form.baseUrl"
                type="url"
                pattern="https://.+"
                required
                :disabled="locked"
                @input="key = ''"
            /></label>
            <label
              >超时时间（秒）<InputNumber
                v-model:value="form.timeoutSeconds"
                :min="1"
                :max="120"
                :precision="0"
                :disabled="locked"
                required
            /></label>
          </div>
          <label>网页专用 API Key</label>
          <div class="bar">
            <Input.Password
              v-if="!same || replacing"
              v-model:value="key"
              :disabled="locked"
              autocomplete="new-password"
              placeholder="请输入 API Key"
              aria-label="API Key"
              required
            />
            <Input
              v-else
              disabled
              value="••••••••••••"
              aria-label="已保存的密钥"
            />
            <Button
              v-if="same"
              html-type="button"
              @click="
                replacing = !replacing;
                key = '';
              "
            >
              {{ replacing ? '取消更换' : '更换密钥' }}
            </Button>
          </div>
          <p>浏览器直连供应商。请使用限额密钥，仅向可信地址发送请求。</p>
          <div class="bar">
            <h3>模型管理</h3>
            <Button
              html-type="button"
              class="right"
              :disabled="!catalogUrl(form.providerCode, url)"
              @click="fetchCatalog"
            >
              获取模型
            </Button>
            <Button
              html-type="button"
              @click="form.rows.push({ alias: '', id: '' })"
            >
              ＋ 手动添加
            </Button>
          </div>
          <div class="headings grid">
            <span>模型 ID</span><span>显示名称</span><span>Agent 兼容性</span
            ><span>默认</span><span>操作</span>
          </div>
          <div v-for="(row, i) in form.rows" :key="i" class="grid">
            <AutoComplete
              v-model:value="row.id"
              v-bind="selectViewport.select"
              :options="modelOptions"
              :filter-option="false"
              :get-popup-container="popupContainer"
              :disabled="locked"
              :show-arrow="true"
              :default-active-first-option="false"
              aria-label="模型 ID"
              placeholder="供应商模型 ID"
              @search="modelSearch = $event"
              @blur="resetSearch"
              @select="resetSearch"
              @dropdown-visible-change="(open) => !open && resetSearch()"
              @change="touched = true"
            />
            <Input
              v-model:value="row.alias"
              placeholder="同模型 ID"
              :maxlength="256"
              aria-label="显示名称"
              :disabled="locked"
            />
            <span :class="{ ok: status[row.id.trim()] === '检测通过' }">{{
              status[row.id.trim()] || '未检测'
            }}</span>
            <Radio
              :checked="form.index === i"
              :disabled="locked"
              name="default-model"
              aria-label="默认模型"
              @change="form.index = i"
            />
            <Button
              html-type="button"
              danger
              type="text"
              :disabled="form.rows.length === 1"
              @click="removeRow(i)"
            >
              删除
            </Button>
          </div>
        </fieldset>
        <div class="feedback" role="status" :class="{ danger: error }">
          <Alert
            v-if="error && !busy"
            type="error"
            show-icon
            :message="error"
          />
          <template v-else>{{ busy ? busy + '中…' : message }}</template>
          <Button v-if="!ready && !busy" html-type="button" @click="load">
            重试
          </Button>
        </div>
        <footer>
          <Button
            v-if="saved && writable"
            danger
            type="text"
            html-type="button"
            :disabled="!!busy"
            @click="remove"
          >
            删除配置
          </Button>
          <Button
            html-type="button"
            class="right"
            title="仅检测默认模型，将向供应商发送一次测试请求，可能产生费用"
            :disabled="!!busy || !ready"
            @click="check"
          >
            检测兼容性
          </Button>
          <Button
            v-if="saved"
            html-type="button"
            :disabled="!!busy"
            @click="duplicate"
          >
            另存为新配置
          </Button>
          <Button
            html-type="submit"
            v-if="writable"
            type="primary"
            :disabled="!!busy || !ready"
          >
            {{ saved ? '保存修改' : '保存配置' }}
          </Button>
        </footer>
      </form>
    </div>
  </dialog>
</template>
<style scoped>
dialog {
  --line: hsl(var(--border, 215 22% 88%));
  --blue: hsl(var(--primary, 212 76% 48%));
  --muted: hsl(var(--muted-foreground, 215 14% 44%));
  --fill: hsl(var(--background, 0 0% 100%));
  --soft: color-mix(in srgb, var(--blue) 4%, var(--fill));
  margin: auto;
  padding: 0;
  color: hsl(var(--foreground, 220 30% 15%));
  background: var(--fill);
  font: inherit;
  font-size: 0.9rem;
  width: min(75rem, 96vw);
  max-width: 96vw;
  max-height: 94dvh;
  border: 0;
  border-radius: 1rem;
  box-shadow: 0 1rem 5rem #0f234531;
}
dialog::backdrop {
  background: #0b172860;
}
header,
footer,
.bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
header,
footer {
  padding: 1rem 1.5rem;
  border-bottom: 1px solid var(--line);
}
header button {
  margin-left: auto;
  font-size: 1.4rem;
  padding: 0 0.55rem;
  border: 0;
}
h2,
h3 {
  margin: 0;
  font-weight: 600;
  font-size: 1.05rem;
}
h2 {
  font-size: 1.2rem;
}
p,
span {
  color: var(--muted);
  font-size: 0.82rem;
}
p {
  margin: 0.5rem 0 1.5rem;
}
small {
  background: color-mix(in srgb, var(--blue) 10%, var(--fill));
  color: var(--blue);
  padding: 0.13rem 0.48rem;
  border-radius: 0.4rem;
}
.body {
  display: grid;
  grid-template-columns: 18rem minmax(0, 1fr);
  height: min(45rem, calc(94dvh - 5rem));
}
aside,
form {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
aside {
  padding: 1.25rem;
  background: var(--soft);
  gap: 1rem;
  border-right: 1px solid var(--line);
}
.accounts {
  flex: 1;
  overflow: auto;
}
.account {
  display: grid;
  width: 100%;
  grid-template-columns: 1fr auto;
  text-align: left;
  gap: 0.55rem;
  padding: 1rem;
  margin-bottom: 0.7rem;
  border-radius: 0.65rem;
}
.account b,
.account span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.account[aria-pressed='true'] {
  background: color-mix(in srgb, var(--blue) 8%, var(--fill));
  border-color: var(--blue);
  color: var(--blue);
}
.account span:first-of-type {
  grid-column: 1;
}
fieldset {
  padding: 1.5rem;
  flex: 1;
  overflow: auto;
  border: 0;
  min-width: 0;
  margin: 0;
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem 1.25rem;
  margin: 1rem 0;
}
.fields > * {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
}
.fields .ant-select,
.fields .ant-input-number,
.grid .ant-select {
  width: 100%;
  min-width: 0;
  text-align: left;
}
label + .bar {
  margin-top: 0.4rem;
}
.bar .ant-input-affix-wrapper,
.bar > .ant-input {
  flex: 1;
  min-width: 0;
}
.account {
  height: auto;
}
.right {
  margin-left: auto;
}
.grid {
  display: grid;
  align-items: center;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) 6rem 3rem 3rem;
  gap: 0.6rem;
  text-align: center;
  padding: 0.62rem;
  border-bottom: 1px solid var(--line);
}
.grid button {
  border: 0;
  padding: 0.25rem;
}
.headings {
  background: var(--soft);
  margin-top: 0.85rem;
}
.headings span:nth-child(-n + 2) {
  text-align: left;
}

.feedback {
  padding: 0.5rem 1.5rem;
  color: var(--blue);
  font-size: 0.85rem;
  min-height: 1.5rem;
}
.danger {
  color: #df4149;
}
.ok {
  color: #139664;
}
footer {
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
}
@media (max-width: 52rem) {
  .body {
    display: block;
    height: auto;
  }
  aside {
    border-right: 0;
    border-bottom: 1px solid var(--line);
    gap: 0.5rem;
  }
  .accounts {
    max-height: 9rem;
    flex: auto;
  }
  .fields {
    grid-template-columns: 1fr;
  }
  .grid {
    grid-template-columns: 1fr 1fr 1fr;
  }
  .grid > :nth-child(-n + 2) {
    grid-column: 1/-1;
  }
  .headings {
    display: none;
  }
  .bar,
  header {
    flex-wrap: wrap;
  }
  fieldset {
    padding: 1rem;
  }
}
</style>
