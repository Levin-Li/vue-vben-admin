import type { AgentModelTransport } from './chat';
import { registerHistory } from './history';

let modelTransport: AgentModelTransport | undefined;

export function getAgentConfigurationComponent() {
  return modelTransport?.configurationComponent;
}

// 模型端点由业务模块注册，公共聊天窗不拼接任何模块专属 API 路径。
export function registerAdminAgentModelTransport(
  transport: AgentModelTransport,
) {
  modelTransport = transport;
  registerHistory(transport.history);
}

export function requireTransport() {
  if (!modelTransport) throw new Error('AI助手 模型接口尚未注册');
  return modelTransport;
}
