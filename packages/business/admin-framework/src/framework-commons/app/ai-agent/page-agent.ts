import { PageAgentCore } from '@page-agent/core';
import { PageController } from '@page-agent/page-controller';
import { nextTick } from 'vue';
import { runVirtualCursor } from './virtual-cursor';
import { findViewControl } from './view-controls';
import type { ViewRequest } from './view-request';

type Guard = () => Promise<void>;
const changed = () => new Error('控件或页面已变化，请重新确认当前页面。');

// SDK 的整页树只在本机短暂存在。只返回用户明确指定的单个控件编号。
// 不向模型传递页面正文、URL、属性、截图、输入值或 SDK 内置提示。
class ViewController extends PageController {
  index?: number;
  constructor(
    private target: HTMLElement,
    private guard: Guard,
  ) {
    super({
      enableMask: false,
      interactiveWhitelist: [target],
      includeAttributes: ['data-oak-view-index'],
      highlightOpacity: 0,
      highlightLabelOpacity: 0,
    });
  }
  override async getCurrentUrl() {
    return 'about:blank';
  }
  override async getBrowserState() {
    await this.guard();
    const attr = 'data-oak-view-index';
    if (this.target.hasAttribute(attr)) throw changed();
    const marker = crypto.randomUUID().slice(0, 16);
    try {
      this.target.setAttribute(attr, marker);
      const raw = await this.updateTree();
      const rows = raw
        .split('\n')
        .filter((line) => line.includes(attr + '=' + marker));
      const match = rows.length === 1 && rows[0]!.match(/^\s*\*?\[(\d+)\]</);
      if (!match) throw changed();
      this.index = Number(match[1]);
      return {
        header: '',
        footer: '',
        title: '',
        url: 'about:blank',
        content: '[' + this.index + '] view',
      };
    } finally {
      if (this.target.getAttribute(attr) === marker)
        this.target.removeAttribute(attr);
      await this.cleanUpHighlights();
    }
  }
}

export async function operateView(
  request: ViewRequest,
  verify: Guard,
  signal: AbortSignal,
  choose: (index: number) => Promise<number>,
) {
  signal.throwIfAborted();
  await verify();
  const target = findViewControl(request);
  if (!target)
    throw new Error('未找到唯一可用的页签或折叠项，请检查名称及当前页面。');
  const { el } = target;
  const state = () => {
    signal.throwIfAborted();
    const current = findViewControl(request);
    if (current?.el !== el) throw changed();
    return current.ready;
  };
  const guard = async () => {
    await verify();
    state();
  };
  const caption =
    request.kind === 'tab'
      ? '已切换到'
      : request.kind === 'expand'
        ? '已展开'
        : '已收起';
  if (target.ready) return '当前已是目标状态，无需重复操作。';
  const controller = new ViewController(el, guard);
  let clicked = false,
    requested = false;
  // 通过本轮的受控模型通道决策，SDK 没有独立的密钥或网络端点。
  const agent = new PageAgentCore({
    pageController: controller,
    baseURL: 'https://invalid.invalid',
    model: 'current-session',
    maxSteps: 2,
    maxRetries: 0,
    experimentalScriptExecutionTool: false,
    experimentalLlmsTxt: false,
    onBeforeStep: guard,
    customFetch: async () => {
      await guard();
      const index = controller.index;
      if (index === undefined) throw changed();
      let action;
      if (clicked) {
        if (!state()) throw changed();
        action = { done: { success: true, text: 'verified' } };
      } else {
        if (requested || state()) throw changed();
        requested = true;
        const selected = await choose(index);
        if (selected !== index) throw changed();
        action = { click_element_by_index: { index } };
      }
      return Response.json({
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              role: 'assistant',
              tool_calls: [
                {
                  id: 'view',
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
  const click = agent.tools.get('click_element_by_index');
  if (!click) {
    agent.dispose();
    throw changed();
  }
  // 不调用 SDK 原生点击路径，输入、脚本、跳转、提交和其它工具一律不可达。
  for (const name of agent.tools.keys())
    if (name !== 'done') agent.tools.delete(name);
  agent.tools.set('click_element_by_index', {
    ...click,
    execute: async ({ index }: { index: number }) => {
      if (clicked || !requested || controller.index !== index || state())
        throw changed();
      await runVirtualCursor(signal, [
        {
          action: 'view',
          target: el,
          guard: async () => {
            await guard();
            if (state()) throw changed();
            clicked = true;
          },
        },
      ]);
      await nextTick();
      return 'checked';
    },
  });
  const stop = () => {
    void agent.stop();
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    signal.throwIfAborted();
    await agent.execute('view');
    await guard();
    if (!clicked || !state())
      throw new Error('页面操作未能核验，请检查当前视图。');
    return caption + '「' + request.label + '」。';
  } finally {
    signal.removeEventListener('abort', stop);
    agent.dispose();
  }
}
