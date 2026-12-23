import type { Model, ModelRequest } from '@openai/agents-core';
import { Usage } from '@openai/agents-core';

export type PagePlanner = (
  input: string,
  signal?: AbortSignal,
) => Promise<unknown>;
const permitted = new Set([
  'find_page',
  'page_assist',
  'page_commit',
  'view_control',
]);

// 只消费本轮已配对连接器的结构化结果。普通聊天、历史文本均不能变成工具调用。
export function codexPageModel(plan: PagePlanner): Model {
  async function getResponse(request: ModelRequest) {
    const tools = request.tools.filter(
      (item) => item.type === 'function' && permitted.has(item.name),
    );
    const input = JSON.stringify({
      instructions: request.systemInstructions,
      tools,
      input: request.input,
    });
    const decision = await plan(input, request.signal);
    request.signal?.throwIfAborted();
    if (!decision || typeof decision !== 'object')
      throw Error('本机页面指令无效');
    const { tool, args, text } = decision as Record<string, unknown>;
    if (
      typeof tool !== 'string' ||
      typeof args !== 'string' ||
      typeof text !== 'string' ||
      args.length > 6000 ||
      text.length > 24000
    )
      throw Error('页面指令格式无效');
    const usage = new Usage();
    if (tool === 'final' && text.trim())
      return {
        usage,
        output: [
          {
            type: 'message' as const,
            role: 'assistant' as const,
            status: 'completed' as const,
            content: [{ type: 'output_text' as const, text }],
          },
        ],
      };
    if (
      !tools.some((item) => item.type === 'function' && item.name === tool) ||
      text.trim()
    )
      throw Error('本机指令未获授权');
    const parsed = JSON.parse(args);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw Error('页面参数无效');
    const id = crypto.randomUUID();
    return {
      usage,
      output: [
        {
          type: 'function_call' as const,
          name: tool,
          arguments: args,
          status: 'completed' as const,
          callId: id,
          id,
        },
      ],
    };
  }
  return {
    getResponse,
    async *getStreamedResponse(request) {
      const { output } = await getResponse(request);
      yield {
        type: 'response_done',
        response: {
          id: crypto.randomUUID(),
          usage: {
            requests: 1,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
          },
          output,
        },
      };
    },
  };
}
