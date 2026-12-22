// 与供应商编码解耦，未知供应商仍由服务端定义。
const presets = new Map([
  [
    'qwen',
    {
      name: '通义千问（阿里云百炼）',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
    },
  ],
  [
    'deepseek',
    {
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
    },
  ],
  [
    'glm',
    {
      name: 'GLM',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-5.4',
    },
  ],
  [
    'kimi',
    {
      name: 'Kimi',
      baseUrl: 'https://api.moonshot.cn/v1',
      model: 'kimi-k3.1-pro',
    },
  ],
  [
    'minimax',
    {
      name: 'MiniMax',
      baseUrl: 'https://api.minimax.cn/v1',
      model: 'MiniMax-M4',
    },
  ],
  [
    'openai',
    {
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-6.3-astra',
    },
  ],
]);

export function agentProviderPreset(code: string) {
  return presets.get(code.toLowerCase());
}
