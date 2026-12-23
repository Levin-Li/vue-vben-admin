import type { AgentModelTransport } from '@levin/admin-framework';
import { userPersonalSettingService as settings } from './user-personal-setting-service';

import { scopeFor, type SettingScope } from './setting-scope';
export { scopeNames, type SettingScope } from './setting-scope';

const code = 'web-agent.model-config';
const historyCode = 'web-agent.history';
const options = (signal?: AbortSignal) => ({
  signal,
  __sensitiveResponse: true,
  __silentError: true,
});

export interface AiModelConfigurationView {
  configId: string;
  providerCode: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  models: Record<string, string>;
  timeoutSeconds: number;
  enabled: boolean;
}
export interface AiModelConfigurationInput extends Omit<
  AiModelConfigurationView,
  'configId'
> {
  configId?: string;
  apiKey?: string;
  makeDefault: boolean;
}
interface Document {
  version: number;
  defaultConfigId?: string;
  configs: Record<string, AiModelConfigurationView>;
}
interface Row {
  id: string;
  ownerId?: string;
  orgId?: string;
  tenantId?: string;
  optimisticLock: number;
  valueContent: string;
  enable?: boolean;
  editable?: boolean;
}
interface Page {
  items: Row[];
  writableScopes: SettingScope[];
  publicScope: SettingScope;
}
interface Group {
  id: string;
  scope: SettingScope;
  optimisticLock: number;
  document: Document;
}
export interface PersonalModels {
  groups: Group[];
  writableScopes: SettingScope[];
  publicScope: SettingScope;
  settings: Array<AiModelConfigurationView & { scope: SettingScope }>;
  defaultConfigId?: string;
  saved?: AiModelConfigurationView & { scope: SettingScope };
}
async function list(signal?: AbortSignal): Promise<PersonalModels> {
  const page = (await settings.list(
    { code, pageIndex: 1, pageSize: 4 },
    options(signal),
  )) as Page;
  const groups = page.items
    .filter((row) => row.enable !== false)
    .map((row) => ({
      id: row.id,
      optimisticLock: row.optimisticLock,
      scope: scopeFor(row),
      document: JSON.parse(row.valueContent) as Document,
    }));
  const accounts = groups.flatMap(({ scope, document }) =>
    Object.values(document.configs)
      .map((item) => ({ ...item, scope }))
      .sort(
        (a, b) =>
          Number(b.configId === document.defaultConfigId) -
          Number(a.configId === document.defaultConfigId),
      ),
  );
  return {
    groups,
    settings: accounts,
    writableScopes: (page.writableScopes ?? []).filter((scope) =>
      page.items.every(
        (row) => scopeFor(row) !== scope || row.editable === true,
      ),
    ),
    publicScope: page.publicScope,
    defaultConfigId: accounts.find((a) => a.enabled)?.configId,
  };
}

async function change(
  state: PersonalModels,
  scope: SettingScope,
  input: AiModelConfigurationInput | string,
  signal?: AbortSignal,
) {
  if (!state.writableScopes.includes(scope))
    throw new Error('无权维护此范围的设置');
  const group = state.groups.find((g) => g.scope === scope);
  const configs = { ...group?.document.configs };
  let preferred = group?.document.defaultConfigId;
  let selected: string | undefined;
  if (typeof input === 'string') {
    if (!Object.hasOwn(configs, input)) throw new Error('配置已经变化');
    delete configs[input];
  } else {
    const { makeDefault, configId, ...fields } = input;
    if (configId && !Object.hasOwn(configs, configId))
      throw new Error('配置已经变化');
    selected = configId || 'new';
    configs[selected] = { ...fields, configId: selected };
    if (makeDefault) preferred = selected;
  }
  if (!preferred || !configs[preferred]?.enabled)
    preferred = Object.values(configs).find((c) => c.enabled)?.configId;
  const valueContent = JSON.stringify({
    scope: group ? undefined : scope,
    version: group?.document.version ?? 0,
    configs,
    defaultConfigId: preferred,
  });
  if (group) {
    await settings.update(
      { id: group.id, optimisticLock: group.optimisticLock, valueContent },
      options(signal),
    );
  } else {
    await settings.create(
      {
        code,
        categoryName: 'Web Agent',
        valueType: 'Json',
        valueContent,
        privateOwned: scope === 'PERSONAL',
        editable: true,
        enable: true,
      },
      options(signal),
    );
  }
  const next = await list(signal);
  if (selected)
    next.saved = next.settings.find(
      (item) =>
        item.scope === scope &&
        (selected === 'new'
          ? !Object.hasOwn(configs, item.configId)
          : item.configId === selected),
    );
  return next;
}

export const aiModelConfigurationService = { list, change };

// 普通列表仅含目录。按记录和配置标识再次查询列表取单个密钥，不在响应式状态中保留凭据。
export async function providerDirectory(
  signal?: AbortSignal,
  resolve = false,
  configId?: string,
) {
  const state = await list(signal);
  signal?.throwIfAborted();
  const enabled = state.settings.filter((item) => item.enabled);
  const selected = configId
    ? enabled.find((item) => item.configId === configId)
    : enabled[0];
  let key: string | undefined;
  if (resolve && selected) {
    const group = state.groups.find((g) => g.scope === selected.scope)!;
    const page = (await settings.list(
      {
        code,
        id: group.id,
        configId: selected.configId,
        pageIndex: 1,
        pageSize: 1,
      },
      options(signal),
    )) as Page;
    signal?.throwIfAborted();
    const row = page.items[0];
    if (
      !row ||
      page.items.length !== 1 ||
      row.id !== group.id ||
      row.enable === false
    )
      throw new Error('模型配置已变化，请重新选择');
    const doc = JSON.parse(row.valueContent);
    const entry = doc.configs[selected.configId];
    if (
      entry?.configId !== selected.configId ||
      doc.version !== group.document.version ||
      !entry?.enabled ||
      entry.baseUrl !== selected.baseUrl ||
      entry.providerCode !== selected.providerCode
    )
      throw new Error('模型配置已变化，请重新选择');
    key = entry.apiKey;
  }
  return enabled.map((item) => ({
    providerCode: item.configId,
    providerName: item.name,
    vendor: item.providerCode,
    baseUrl: item.baseUrl,
    timeoutSeconds: item.timeoutSeconds,
    defaultModelAlias: item.defaultModel,
    modelAliases: Object.entries(item.models).map(
      ([alias, providerModelId]) => ({ alias, providerModelId }),
    ),
    apiKey: item === selected ? key : undefined,
  }));
}

export const syncHistory: NonNullable<AgentModelTransport['history']> = async (
  history,
  signal,
) => {
  if (history) {
    const revision = await settings.create(
      {
        code: historyCode,
        categoryName: 'Web Agent',
        valueType: 'Json',
        valueContent: JSON.stringify(history),
      },
      options(signal),
    );
    return { ...history, revision };
  }
  const page = (await settings.list(
    { code: historyCode, pageIndex: 1, pageSize: 1 },
    options(signal),
  )) as Page;
  return JSON.parse(page.items[0]!.valueContent);
};
