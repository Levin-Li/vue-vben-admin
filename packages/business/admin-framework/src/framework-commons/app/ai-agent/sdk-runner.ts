import type { Model } from '@openai/agents-core';
import type { AgentTurnResult } from './chat';

import { Agent, Runner, Usage, tool } from '@openai/agents-core';
import { z } from 'zod';

// 传输适配器保留多供应商流式输出、脱敏和消息格式。Runner 负责工具调度与停止。
// 预览回调只在当前调用栈内存活，绝不序列化给模型或写进历史。
export async function runBrowserAgent(options: {
  signal?: AbortSignal;
  maxTurns: number;
  input: string;
  conversation: Array<{ role: string; content: string }>;
  request: () => Promise<string>;
  execute: (proposal: string) => Promise<AgentTurnResult | undefined>;
  needsTool: (proposal: string) => boolean;
}) {
  let stopped: AgentTurnResult | undefined;
  let failure: { error: unknown } | undefined;
  let serial = 0;
  const messages = z.array(z.object({ role: z.string(), content: z.string() }));
  const received = new Set<string>();
  const model: Model = {
    async getResponse({ input }) {
      // 只接收本次 Runner 产生的工具结果。供应商兼容协议不支持 Tool 角色，
      // 因此仅还原由本地执行器构造的消息，业务文本始终留在不可信数据边界内。
      const last = typeof input === 'string' ? undefined : input.at(-1);
      if (last?.type === 'function_call_result' && !received.has(last.callId)) {
        const value = last.output;
        const text =
          typeof value === 'string'
            ? value
            : !Array.isArray(value) && value.type === 'text'
              ? value.text
              : '';
        options.conversation.push(...messages.parse(JSON.parse(text)));
        received.add(last.callId);
      }
      options.signal?.throwIfAborted();
      const text = await options.request();
      options.signal?.throwIfAborted();
      const usage = new Usage({ requests: 1 });
      if (!options.needsTool(text)) {
        return {
          usage,
          output: [
            {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text }],
            },
          ],
        };
      }
      return {
        usage,
        output: [
          {
            type: 'function_call',
            name: 'request_skill',
            callId: 'call_' + ++serial,
            arguments: JSON.stringify({ proposal: text }),
          },
        ],
      };
    },
    async *getStreamedResponse() {
      throw new Error('供应商已在网页传输层处理流式输出');
    },
  };
  const dispatch = tool({
    name: 'request_skill',
    description: '按当前授权目录查询、读取参数约束或准备操作预览',
    parameters: z.object({ proposal: z.string().max(24000) }),
    errorFunction: null,
    async execute({ proposal }) {
      options.signal?.throwIfAborted();
      const offset = options.conversation.length;
      try {
        stopped = await options.execute(proposal);
        if (stopped) return '已停止';
        return JSON.stringify(options.conversation.splice(offset));
      } catch (error) {
        // 不允许 SDK 记录或自动转发原始业务异常。
        failure = { error };
        return '已停止';
      }
    },
  });
  const agent = new Agent({
    name: 'AdminAssistant',
    model,
    tools: [dispatch],
    toolUseBehavior: async () =>
      stopped || failure
        ? {
            isInterrupted: undefined,
            isFinalOutput: true as const,
            finalOutput: '停止',
          }
        : { isInterrupted: undefined, isFinalOutput: false as const },
  });
  const runner = new Runner({
    tracingDisabled: true,
    traceIncludeSensitiveData: false,
  });
  const result = await runner.run(agent, options.input, {
    signal: options.signal,
    maxTurns: options.maxTurns,
  });
  if (failure) throw failure.error;
  if (stopped) return stopped;
  const reply = await options.execute(result.finalOutput ?? '');
  if (!reply) throw new Error('本轮未返回有效结论');
  return reply;
}
