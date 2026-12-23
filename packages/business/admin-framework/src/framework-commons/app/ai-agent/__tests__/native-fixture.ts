import OpenAI from 'openai';
import { registerAdminAgentModelTransport } from '../chat';
// 仅替代网络响应。Runner、原生工具、Session、审批及流解析均走真实实现。
export function connection(
  ...answers: Array<
    string | Array<[string, object]> | (() => string | Array<[string, object]>)
  >
) {
  const requests: any[] = [];
  const client = new OpenAI({
    apiKey: 'local-test',
    baseURL: 'https://model.invalid',
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    logLevel: 'off',
    fetch: async (_, init) => {
      const body = JSON.parse(String(init?.body));
      requests.push(body);
      const answer = answers.shift();
      const result = typeof answer === 'function' ? answer() : answer;
      if (!result) throw Error('unexpected model call');
      const delta =
        typeof result === 'string'
          ? { content: result }
          : {
              tool_calls: result.map(([name, args], index) => ({
                index,
                id: 'c' + requests.length + '_' + index,
                type: 'function',
                function: { name, arguments: JSON.stringify(args) },
              })),
            };
      const event = (delta: object, finish_reason: string | null) =>
        'data: ' +
        JSON.stringify({
          object: 'chat.completion.chunk',
          id: 'r' + requests.length,
          model: 'test',
          created: 1,
          choices: [{ index: 0, delta, finish_reason }],
        }) +
        '\n\n';
      return new Response(
        event({ role: 'assistant', ...delta }, null) +
          event({}, typeof result === 'string' ? 'stop' : 'tool_calls') +
          'data: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      );
    },
  });
  registerAdminAgentModelTransport({
    connect: async () => ({ client, model: 'test', redact: (t) => t }),
    listProviders: async () => [],
    chat: async () => {
      throw Error('legacy');
    },
  });
  return requests;
}
