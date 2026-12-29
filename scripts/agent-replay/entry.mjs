// 仅本地浏览器回放。真实面板、任务控制和 SDK，无业务账号和真实模型请求。
import { createApp, h } from 'vue';
import AgentPanel from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/agent-panel.vue';
import Host from '../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel-host.vue';
import { registerAdminAgentModelTransport } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/chat';
import { registerOperationSurface } from '../../packages/business/admin-framework/src/framework-commons/shared/page-operations';
import { oakBrowserAgentTransport as transport } from '../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/ai-browser-agent-service';

const mode = new URLSearchParams(location.search).get('mode');
const record = (window.record = { calls: 0, events: [], executions: 0 });
function event(kind) {
  record.events.push({ kind, request: record.calls });
}
const nav = {
  path: '/demo',
  viewKey: 'one',
  scope: () => 'local',
  menus: [{ name: '实验台', path: '/demo' }],
  selectSidebar: () => {},
  open: async () => {},
  captureSessionGuard: () => async () => {},
};
const baseFetch = window.fetch.bind(window);
window.fetch = async (url, init) => {
  if (!String(url).startsWith('https://model.invalid/')) {
    if (new URL(String(url), location.href).origin !== location.origin)
      throw Error('外部请求已禁用');
    return baseFetch(url, init);
  }
  const n = ++record.calls;
  if (n > 25) throw Error('夹具异常');
  if (mode === 'body' && n === 4) {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"id":"partial",'));
        init.signal.addEventListener(
          'abort',
          () => {
            event('response-aborted');
            controller.error(init.signal.reason);
          },
          { once: true },
        );
      },
    });
    event('headers-only');
    return new Response(body, {
      headers: { 'content-type': 'application/json' },
    });
  }
  if (mode === 'during' && n === 4) {
    event('disconnected');
    throw Error('local disconnect');
  }
  if ((mode === 'during' && n === 5) || (mode === 'click' && n === 4)) {
    event('in-flight');
    await new Promise((resolve, reject) => {
      init.signal.addEventListener(
        'abort',
        () => {
          event('transport-aborted');
          reject(init.signal.reason);
        },
        { once: true },
      );
      setTimeout(resolve, 900);
    });
  }
  const name = n === 1 ? 'observe' : 'structured_input';
  const args =
    n === 1
      ? '{"offset":0}'
      : n <= 9
        ? '{"id":'.padEnd(402, '!')
        : JSON.stringify({ bad: 'x'.repeat(n <= 14 ? 481 : 180) });
  const message =
    n <= 21
      ? {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'c' + n,
              type: 'function',
              function: { name, arguments: args },
            },
          ],
        }
      : { role: 'assistant', content: '意外到达夹具末尾' };
  return Response.json({
    id: 'r' + n,
    object: 'chat.completion',
    created: 1,
    model: 'offline',
    choices: [
      { index: 0, message, finish_reason: n <= 21 ? 'tool_calls' : 'stop' },
    ],
  });
};
registerOperationSurface(() => ({
  path: '/demo',
  title: '实验台',
  revision: 'v1',
  actions: [
    {
      label: '设置',
      key: 'setup',
      readOnly: true,
      structured: true,
      kind: '输入',
      run: () => {
        record.executions++;
      },
    },
  ],
}));
registerAdminAgentModelTransport({
  ...transport,
  connect: async (provider, signal, choice, measure) => {
    signal.addEventListener('abort', () => event('turn-aborted'), {
      once: true,
    });
    return transport.connect(provider, signal, choice, measure);
  },
});
document.addEventListener(
  'click',
  (e) => {
    if (e.isTrusted && e.target.closest('.agent-stop')) event('clicked');
  },
  true,
);
createApp({
  render: () =>
    h('div', [
      h(AgentPanel, {
        accessToken: 'local-only',
        userId: 'unit',
        navigation: nav,
        initiallyOpen: true,
      }),
      h(Host),
    ]),
}).mount('#app');
