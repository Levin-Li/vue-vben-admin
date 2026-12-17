import type { AgentAvailableProvider, AgentModelChoice } from './chat';
import type { LocalAgentModel } from './local-agent';

import { localCode } from './local-agent';
import { agentProviderPreset } from './provider-presets';

export interface ModelOption {
  key: string;
  title: string;
  provider: string;
  choice?: AgentModelChoice;
  isDefault?: boolean;
}

export function modelKey(choice: AgentModelChoice) {
  return JSON.stringify([choice.providerCode, choice.alias, choice.modelId]);
}

export function localChoice(id: string): AgentModelChoice {
  return { providerCode: localCode, alias: id, modelId: id };
}

export function modelGroups(
  providers: AgentAvailableProvider[],
  localModels: LocalAgentModel[],
) {
  const groups = providers.map((provider) => {
    const { providerCode, providerName, modelAliases, defaultModelAlias } =
      provider;
    const label = agentProviderPreset(providerCode)?.name || providerName;
    const options: ModelOption[] = modelAliases
      .map(({ alias, providerModelId }) => {
        const choice = { providerCode, alias, modelId: providerModelId };
        return {
          key: modelKey(choice),
          provider: providerCode,
          choice,
          title:
            alias === providerModelId ? alias : alias + ' · ' + providerModelId,
          isDefault: alias === defaultModelAlias,
        };
      })
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    return { label, provider: providerCode, options };
  });
  const localOptions: ModelOption[] = localModels.map((item) => {
    const choice = localChoice(item.id);
    return {
      key: modelKey(choice),
      provider: localCode,
      choice,
      title: item.label || item.id,
      isDefault: item.isDefault,
    };
  });
  groups.push({
    label: '本机 Codex',
    provider: localCode,
    options: localOptions.length
      ? localOptions
      : [{ key: localCode, provider: localCode, title: '连接本机 Codex' }],
  });
  return groups;
}

export function filterModels(
  groups: ReturnType<typeof modelGroups>,
  query: string,
) {
  const term = query.trim().toLocaleLowerCase();
  return groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) =>
        [group.label, group.provider, option.title, option.choice?.modelId]
          .join(' ')
          .toLocaleLowerCase()
          .includes(term),
      ),
    }))
    .filter((group) => group.options.length);
}
