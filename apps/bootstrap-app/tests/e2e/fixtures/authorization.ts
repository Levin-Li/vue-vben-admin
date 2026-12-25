import { createApp, h, ref } from 'vue';
import { createPinia } from 'pinia';
import OpenAI from 'openai';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import AgentPanel from '../../../../../packages/business/admin-framework/src/framework-commons/app/ai-agent/agent-panel.vue';
import FloatingHost from '../../../../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel-host.vue';
import { assertAgentRequest } from '../../../../../packages/business/admin-framework/src/framework-commons/agent-operation-policy';
import { registerAdminAgentModelTransport } from '../../../../../packages/business/admin-framework/src/framework-commons/app/ai-agent/chat';
import { registerOperationSurface } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/page-operations';
if (location.hostname !== '127.0.0.1') throw Error('仅允许本地夹具');
const resource = ref('ReportDefinition'),
  count = ref(0),
  deleted = ref(0);
const titles: Record<string, string> = {
  ReportDefinition: '报表设计',
  User: '用户管理',
  TenantSite: '租户站点管理',
  Domain: '域名管理',
  Tenant: '租户管理',
};
const deleteLabel = () =>
  resource.value === 'TenantSite'
    ? '删除租户站点'
    : resource.value === 'Domain'
      ? '删除域名'
      : '删除用户';
const path = () => '/fixture/' + resource.value;
let snapshot = { revision: '0', threads: [] as any[] };
registerAdminAgentModelTransport({
  listProviders: async () => [
    {
      providerCode: 'fixture',
      providerName: '工具链夹具',
      defaultModelAlias: 'default',
      modelAliases: [{ alias: 'default', providerModelId: 'fixture' }],
    },
  ],
  chat: async () => {
    throw Error('禁止普通文本替代操作');
  },
  history: async (value) => {
    if (value)
      snapshot = { ...value, revision: String(Number(snapshot.revision) + 1) };
    return snapshot;
  },
  connect: async () => {
    let turn = 0;
    const client = new OpenAI({
      apiKey: 'local-fixture',
      baseURL: 'https://model.invalid',
      dangerouslyAllowBrowser: true,
      maxRetries: 0,
      logLevel: 'off',
      fetch: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        const last =
          body.messages.filter((item: any) => item.role === 'user').at(-1)
            ?.content || '';
        const deletion = JSON.stringify(last).includes('删除');
        const step = turn++;
        const recheck = JSON.stringify(last).includes('\u590d\u67e5');
        const tool = recheck
          ? step === 0
            ? ['verify', {}]
            : undefined
          : step === 0
            ? ['observe', { offset: 0 }]
            : step === 1
              ? [
                  'act',
                  {
                    id: deletion ? '@' + deleteLabel() : '@字段与统计',
                    value: '',
                  },
                ]
              : step === 2 && !deletion
                ? ['act', { id: '@添加字段', value: '' }]
                : undefined;
        const delta = tool
          ? {
              tool_calls: [
                {
                  index: 0,
                  id: 'call-' + step,
                  type: 'function',
                  function: {
                    name: tool[0],
                    arguments: JSON.stringify(tool[1]),
                  },
                },
              ],
            }
          : { content: '工具链验收结束；请核对页面计数，不代表真实业务保存。' };
        const event = (value: object, finish: string | null) =>
          'data: ' +
          JSON.stringify({
            object: 'chat.completion.chunk',
            id: 'r' + step,
            model: 'fixture',
            created: 1,
            choices: [{ index: 0, delta: value, finish_reason: finish }],
          }) +
          '\n\n';
        return new Response(
          event({ role: 'assistant', ...delta }, null) +
            event({}, tool ? 'tool_calls' : 'stop') +
            'data: [DONE]\n\n',
          { headers: { 'content-type': 'text/event-stream' } },
        );
      },
    });
    return { client, model: 'fixture', redact: (value) => value };
  },
});
registerOperationSurface(() => ({
  path: path(),
  title: titles[resource.value],
  revision: String(count.value) + ':' + deleted.value,
  summary: '已执行普通步骤：' + count.value + '，删除步骤：' + deleted.value,
  actions: [
    {
      key: 'fields',
      label: '字段与统计',
      run: () => {
        count.value++;
      },
    },
    {
      key: 'add',
      label: '添加字段',
      run: () => {
        count.value++;
      },
    },
    {
      key: 'delete',
      label: deleteLabel(),
      confirm: '删除测试对象，仅计数，不连接业务接口',
      run: () => {
        assertAgentRequest('/' + resource.value + '/delete', 'DELETE');
        deleted.value++;
      },
    },
  ],
}));
const app = createApp({
  setup: () => () =>
    h('div', { style: 'padding:1rem' }, [
      h('main', { id: '__vben_main_content' }, [
        h('h1', '助手授权组件验收'),
        h(
          'p',
          '使用真实面板、Runner、工具和确认；模型网络为固定协议夹具，不连接真实业务。',
        ),
        ...Object.keys(titles).map((key) =>
          h(
            'button',
            {
              onClick: () => {
                resource.value = key;
              },
              style: 'margin:.5rem',
            },
            titles[key] + '场景',
          ),
        ),
        h(
          'p',
          { 'data-testid': 'current-resource' },
          '当前对象：' + resource.value,
        ),
        h(
          'p',
          { 'data-testid': 'operation-count' },
          '普通操作计数：' + count.value,
        ),
        h(
          'p',
          { 'data-testid': 'deletion-count' },
          '删除操作计数：' + deleted.value,
        ),
      ]),
      h(AgentPanel, {
        initiallyOpen: true,
        userId: 'authorization-fixture',
        accessToken: 'fixture',
        scopeKey: 'fixture-user',
        currentPath: path(),
        navigation: {
          path: path(),
          viewKey: path(),
          menus: Object.keys(titles).map((key) => ({
            path: '/fixture/' + key,
            name: titles[key],
          })),
          resolve: (url: string) => ({
            path: url,
            title: titles[url.split('/').at(-1)!],
            resource: url.split('/').at(-1)!,
          }),
          open: async (url: string) => {
            resource.value = url.split('/').at(-1)!;
          },
          selectSidebar: async () => {},
          scope: () => 'fixture-user',
          captureSessionGuard: () => async () => {},
        },
      }),
      h(FloatingHost),
    ]),
});
app.use(createPinia()).mount('#app');
