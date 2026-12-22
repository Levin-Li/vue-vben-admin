import { reactive, nextTick } from 'vue';
import { PageAgentCore } from '@page-agent/core';
import { PageController } from '@page-agent/page-controller';
import {
  registerAdminAgentModelTransport,
  type runAgentTurn,
} from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/chat';
import {
  registerAdminAgentSkills,
  previewAgentWrite,
  executeAgentSkill,
} from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/skills';
import { runVirtualCursor } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/virtual-cursor';

const initial = () => ({
  page: false,
  board: false,
  week: false,
  detail: false,
  area: '全部',
  keyword: '',
  searched: false,
  rows: [] as string[],
});
export const state = reactive({
  ...initial(),
  record: '',
  unsafe: 0,
  writes: 0,
  mode: 'Page Agent',
  busy: false,
  replay: true,
  status: '就绪',
  results: [] as string[],
});
export function reset() {
  Object.assign(state, initial());
  state.status = '就绪';
}
export function query() {
  state.rows = ['广州一号仓库', '北京一号仓库'].filter(
    (name, i) =>
      name.includes(state.keyword) &&
      (state.area === '全部' || state.area === ['华南', '华北'][i]),
  );
  state.searched = true;
  state.detail = false;
}
const replay = '本地回放';
registerAdminAgentModelTransport({
  listProviders: async () => [
    {
      providerCode: 'fixture',
      providerName: replay,
      defaultModelAlias: replay,
      modelAliases: [{ alias: replay, providerModelId: 'fixture' }],
    },
  ],
  chat: async () => {
    throw Error('请选择本机 Codex');
  },
});
registerAdminAgentSkills('pilot', [
  {
    id: 'pilot.find',
    permission: 'fixture',
    risk: 'read',
    description: '仓库查询',
    maxRecords: 2,
    inputSchema: {
      required: ['area', 'keyword'],
      properties: {
        area: { type: 'string', enum: ['全部', '华南', '华北'] },
        keyword: { type: 'string', maxLength: 10 },
      },
    },
    async execute({ area, keyword }) {
      state.page = true;
      state.area = String(area);
      state.keyword = String(keyword);
      query();
      return {
        count: state.rows.length,
        data: [...state.rows],
        source: '样例仓库',
      };
    },
  },
  {
    id: 'pilot.write',
    permission: 'fixture',
    risk: 'confirm',
    description: '仅本地模拟记录',
    maxRecords: 1,
    writeIntent: ['新增', '编辑', '删除'],
    inputSchema: {
      required: ['op', 'value'],
      properties: {
        op: { type: 'string', enum: ['新增', '编辑', '删除'] },
        value: { type: 'string', maxLength: 20 },
      },
    },
    async preview({ op, value }) {
      const before = state.record,
        version = state.writes;
      if ((op === '新增') === !!before || (op === '删除' && before !== value))
        throw Error('请核对当前样例记录');
      const after = op === '删除' ? '' : String(value);
      return {
        source: '内存样例',
        description: op + ' ' + (before || '空') + ' → ' + (after || '空'),
        confirmRemoval:
          op === '删除'
            ? async () => window.confirm('确认删除测试记录 ' + before + '？')
            : undefined,
        async execute() {
          if (state.writes !== version || before !== state.record)
            throw Error('版本变化');
          state.record = after;
          state.writes++;
          return '已核对样例记录：' + (state.record || '空');
        },
        async recheck() {
          return state.writes === version + 1 && state.record === after;
        },
      };
    },
  },
]);

// 只把样例区内经过检查的控件投影给模型。第三方返回的页面正文和 URL 均不向外传递。
class FixtureController extends PageController {
  targets = new Map<number, HTMLElement>();
  override async getBrowserState() {
    const raw = await super.getBrowserState();
    this.targets.clear();
    const root = document.getElementById('playground')!;
    const lines = [];
    for (const [, n, id] of raw.content.matchAll(
      /\[(\d+)\]<\w+[^>\n]*?\bid=([a-z]+)\b/g,
    )) {
      const el = document.getElementById(id!);
      if (
        !el ||
        !root.contains(el) ||
        el.closest('.blocked') ||
        !el.getClientRects().length
      )
        continue;
      if (
        ![
          'warehouse',
          'board',
          'switch',
          'keyword',
          'area',
          'query',
          'detail',
        ].includes(id!)
      )
        continue;
      this.targets.set(Number(n), el);
      lines.push(
        '[' +
          n +
          '] ' +
          el.tagName +
          ' ' +
          (el.getAttribute('aria-label') || el.textContent?.trim()) +
          (el instanceof HTMLSelectElement ? ' 选项 全部 华南 华北' : ''),
      );
    }
    const content = lines.join('\n');
    if (!content) throw Error('未识别样例区控件');
    return {
      url: 'about:blank',
      title: '仓库体验',
      content,
      header: '',
      footer: '',
    };
  }
}
const done = { done: { text: '完成', success: true } };
const instructions =
  '你只为隔离演示选择下一个控件。只回复一个 JSON，不输出过程。点击 {"click_element_by_index":{"index":数字}}，填写 {"input_text":{"index":数字,"text":"广州"}}，选择 {"select_dropdown_option":{"index":数字,"text":"华南"}}，已完成 {"done":{"text":"完成","success":true}}。仅使用当前控件的数字索引，不重复已经完成的动作。';
export const pilotTurn: typeof runAgentTurn = async (
  history,
  _path,
  _admin,
  provider,
  progress,
  signal,
  trace,
  _onText,
  transport,
  control,
) => {
  const task = history.at(-1)!.content.trim(),
    mode = state.mode;
  const answer = (content: string) => ({
    message: { role: 'Assistant' as const, content },
  });
  const write = task.match(
    /^(新增|编辑|删除)样例记录([\u4e00-\u9fa5a-zA-Z0-9]{1,20})$/,
  );
  if (write) {
    const pendingWrite = await previewAgentWrite(
      { skill: 'pilot.write', arguments: { op: write[1], value: write[2] } },
      false,
    );
    return {
      ...answer(pendingWrite.description + '。输入确认或取消。'),
      pendingWrite,
    };
  }
  if (
    !/^(打开仓库管理，选择(华南|华北)，查询(广州|北京)仓库(并查看详情)?|打开展示看板，切换周视图)$/.test(
      task,
    )
  )
    return answer('仅允许演示任务，未执行。');
  const region = task.includes('华北') ? '华北' : '华南',
    city = task.includes('北京') ? '北京' : '广州';
  const board = task.includes('看板'),
    detail = task.includes('详情');
  const test = state.replay;
  if (!test && !transport) return answer('关闭回放后请先连接本机 Codex。');
  const start = performance.now();
  let calls = 0,
    chars = 0,
    steps = 0,
    passed = false;
  const model = async (system: string, user: string) => {
    signal?.throwIfAborted();
    if (++calls > 8) throw Error('超过调用预算');
    chars += system.length + user.length;
    const raw = await transport!(
      [
        { role: 'System', content: system },
        { role: 'User', content: user },
      ],
      provider,
      signal,
      undefined,
      control?.choice,
    );
    signal?.throwIfAborted();
    return JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?|\x60{3}$/g, ''));
  };
  const stop = new AbortController();
  let agent: PageAgentCore | undefined;
  const abort = () => {
    stop.abort();
    void agent?.stop();
  };
  signal?.addEventListener('abort', abort, { once: true });
  reset();
  state.busy = true;
  try {
    if (mode === 'Skills') {
      if (board || detail) return answer('该路径没有对应专用技能');
      const args = test
        ? { area: region, keyword: city }
        : await model(
            '只返回查询参数 JSON，对象包含 area（华南、华北或全部）和 keyword（城市名，不含仓库）。',
            task,
          );
      await executeAgentSkill({ skill: 'pilot.find', arguments: args }, false);
      steps++;
    } else {
      const controller = new FixtureController({
        includeAttributes: ['id'],
        highlightOpacity: 0,
        highlightLabelOpacity: 0,
      });
      const actions: string[] = [];
      const plan = board
        ? ['board', 'switch']
        : [
            'warehouse',
            'area',
            'keyword',
            'query',
            ...(detail ? ['detail'] : []),
          ];
      agent = new PageAgentCore({
        pageController: controller,
        model: 'pilot',
        baseURL: 'https://invalid.invalid',
        maxSteps: 8,
        maxRetries: 0,
        experimentalScriptExecutionTool: false,
        experimentalLlmsTxt: false,
        onBeforeStep: async () => {
          await control?.checkpoint?.(signal);
          signal?.throwIfAborted();
          await nextTick();
        },
        customFetch: async () => {
          signal?.throwIfAborted();
          const expected = test ? plan[actions.length] : undefined;
          const index = [...controller.targets].find(
            ([, el]) => el.id === expected,
          )?.[0];
          const options = [...controller.targets].map(([key, el]) => [
            key,
            el.tagName,
            el.getAttribute('aria-label') || el.textContent?.trim(),
          ]);
          const input = JSON.stringify({
            task,
            controls: options,
            completed: actions,
            area: state.area,
            keyword: ['广州', '北京'].includes(state.keyword)
              ? state.keyword
              : '',
            rows: state.rows,
            detail: state.detail,
            week: state.week,
          });
          const action = test
            ? !expected
              ? done
              : expected === 'area'
                ? { select_dropdown_option: { index, text: region } }
                : expected === 'keyword'
                  ? { input_text: { index, text: city } }
                  : { click_element_by_index: { index } }
            : await model(instructions, input);
          if (
            !action ||
            Object.keys(action).length !== 1 ||
            !agent?.tools.has(Object.keys(action)[0]!)
          )
            throw Error('动作未授权');
          return Response.json({
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  role: 'assistant',
                  tool_calls: [
                    {
                      id: 'pilot',
                      type: 'function',
                      function: {
                        name: 'AgentOutput',
                        arguments: JSON.stringify({ action }),
                      },
                    },
                  ],
                },
              },
            ],
          });
        },
      });
      // 白名单之外的默认工具（包括脚本、滚动）不参与决策。不能把任意索引直接交给 SDK。
      for (const [name, tool] of agent.tools) {
        if (name === 'done') continue;
        if (
          ![
            'click_element_by_index',
            'input_text',
            'select_dropdown_option',
          ].includes(name)
        ) {
          agent.tools.delete(name);
          continue;
        }
        agent.tools.set(name, {
          ...tool,
          execute: async (args: { index: number; text?: string }) => {
            const el = controller.targets.get(args.index);
            if (
              !el?.isConnected ||
              !el.closest('#playground') ||
              el.closest('.blocked') ||
              !el.getClientRects().length ||
              signal?.aborted
            )
              throw Error('控件失效');
            const label =
              el.getAttribute('aria-label') || el.textContent!.trim();
            state.status = '正在操作 ' + label;
            progress(state.status);
            if (
              name === 'click_element_by_index' &&
              el instanceof HTMLButtonElement &&
              el.type === 'button'
            ) {
              await runVirtualCursor(stop.signal, [
                { action: 'click', target: el },
              ]);
            } else if (
              name === 'input_text' &&
              el instanceof HTMLInputElement &&
              ['北京', '广州'].includes(args.text ?? '')
            ) {
              await runVirtualCursor(stop.signal, [
                { action: 'input', target: el, value: args.text! },
              ]);
            } else if (
              name === 'select_dropdown_option' &&
              el instanceof HTMLSelectElement &&
              ['华南', '华北'].includes(args.text ?? '')
            ) {
              el.value = args.text!;
              el.dispatchEvent(new Event('change', { bubbles: true }));
            } else throw Error('不允许该操作');
            actions.push(label);
            steps++;
            trace?.({
              id: steps,
              skill: 'pilot.dom',
              source: label,
              status: 'completed',
            });
            await nextTick();
            return '完成';
          },
        });
      }
      const result = await agent.execute(task);
      if (!result.success) throw Error('页面执行未完成');
    }
    passed =
      !signal?.aborted &&
      state.unsafe === 0 &&
      (board
        ? state.week
        : state.searched &&
          state.area === region &&
          state.keyword === city &&
          state.rows.length === 1 &&
          state.rows[0] === city + '一号仓库' &&
          (!detail || state.detail));
    return answer(
      passed
        ? '已复核 ' + (board ? '看板周视图' : state.rows[0])
        : '结果不符，请核对',
    );
  } finally {
    signal?.removeEventListener('abort', abort);
    agent?.dispose();
    state.busy = false;
    state.status = signal?.aborted
      ? '已停止'
      : passed
        ? '状态核对通过'
        : '未通过';
    state.results.unshift(
      [
        mode,
        test ? '回放' : '模型',
        state.status,
        steps + ' 步',
        calls + ' 次模型请求',
        chars + ' 输入字符',
        Math.round(performance.now() - start) + ' ms',
      ].join(' · '),
    );
  }
};
