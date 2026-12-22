import { agentProviderPreset } from '@levin/admin-framework';

// 预置仅用于辅助输入，实际模型权限以供应商账号为准。
const alternatives = new Map([
  ['deepseek', ['deepseek-v4-pro']],
  ['qwen', ['qwen-max', 'qwen-turbo']],
  ['glm', ['glm-5.3-flash']],
  ['kimi', ['kimi-k3.1-pro-highspeed']],
  ['minimax', ['MiniMax-M4-Highspeed', 'MiniMax-M3.1-Flash']],
  ['openai', ['gpt-6.2-sol', 'gpt-5-mini', 'gpt-5', 'gpt-5-nano']],
]);

export function suggestedModels(provider: string) {
  const preset = agentProviderPreset(provider);
  return preset ? [preset.model, ...(alternatives.get(provider) ?? [])] : [];
}

// 目录请求仅允许预置的官方地址，手工配置的代理仍支持直接填写模型。
export function catalogUrl(provider: string, baseUrl: string) {
  const preset = agentProviderPreset(provider);
  if (!preset || baseUrl.trim().replace(/\/$/, '') !== preset.baseUrl) return;
  return `${preset.baseUrl}/models`;
}

interface ModelListResponse {
  data?: Array<{ id?: unknown }>;
}

export async function fetchModelIds(
  provider: string,
  baseUrl: string,
  key: string,
  signal: AbortSignal,
) {
  const url = catalogUrl(provider, baseUrl);
  if (!url || !key.trim()) throw new Error('请检查供应商地址和密钥');
  const response = await fetch(url, {
    method: 'GET',
    signal,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { Authorization: `Bearer ${key.trim()}` },
  });
  if (!response.ok) throw new Error(`模型目录不可用 HTTP ${response.status}`);
  const body: ModelListResponse = await response.json();
  if (!Array.isArray(body?.data)) throw new Error('模型列表格式错误');
  const ids = new Set<string>();
  for (const item of body.data) {
    const id = item?.id;
    if (typeof id === 'string' && id.trim() && id.length <= 256)
      ids.add(id.trim());
  }
  if (ids.size === 0) throw new Error('模型列表为空');
  return [...ids];
}

// 只比较已知聊天系列的版本，不把返回顺序或账号创建时间当成模型发布时间。
const chatFamilies = new Map([
  ['deepseek', /^deepseek-v(\d+(?:\.\d+)*)(?:-(?:flash|pro))?$/i],
  ['glm', /^glm-(\d+(?:\.\d+)*)(?:-flash)?$/i],
  ['kimi', /^kimi-k(\d+(?:\.\d+)*)(?:-pro)?(?:-highspeed)?$/i],
  ['minimax', /^minimax-m(\d+(?:\.\d+)*)(?:-highspeed|-flash)?$/i],
  ['openai', /^gpt-(\d+(?:\.\d+)*)(?:-(?:astra|sol|terra|luna|mini|nano))?$/i],
]);
export function preferredChatModel(provider: string, ids: string[]) {
  const family = chatFamilies.get(provider);
  const matches = ids.flatMap((id) => {
    const match = family?.exec(id);
    return match?.[1] ? [{ id, version: match[1].split('.').map(Number) }] : [];
  });
  // 官方滚动别名当前指向 V4.1，若目录出现更高的显式版本仍应优先。
  if (provider === 'deepseek' && ids.includes('deepseek-flash'))
    matches.push({ id: 'deepseek-flash', version: [4, 1] });
  return matches.toSorted((a, b) => {
    for (let i = 0; i < Math.max(a.version.length, b.version.length); i++) {
      const diff = (b.version[i] ?? 0) - (a.version[i] ?? 0);
      if (diff) return diff;
    }
    return a.id.length - b.id.length || a.id.localeCompare(b.id);
  })[0]?.id;
}
