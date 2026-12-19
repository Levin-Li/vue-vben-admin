import { oakBasePost } from './_module';

export const personalAgentPath = '/UserPersonalSetting/webAgentConfig';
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
  expectedVersion: number;
}
export interface PersonalModels {
  defaultConfigId?: string;
  version: number;
  settings: AiModelConfigurationView[];
  saved?: AiModelConfigurationView;
}
const call = (body: object, signal?: AbortSignal) =>
  oakBasePost<PersonalModels>(personalAgentPath, body, {
    signal,
    __sensitiveResponse: true,
    __silentError: true,
  });
export const aiModelConfigurationService = {
  list: (signal?: AbortSignal) => call({ operation: 'list' }, signal),
  save: (input: AiModelConfigurationInput, signal?: AbortSignal) =>
    call({ ...input, operation: 'save' }, signal),
  remove: (configId: string, expectedVersion: number, signal?: AbortSignal) =>
    call({ operation: 'delete', configId, expectedVersion }, signal),
};
