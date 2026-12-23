import { PageAgentCore } from '@page-agent/core';
import { PageController } from '@page-agent/page-controller';
import { observePageAction } from '../../page-action-scope';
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
  verified = false;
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
    if (this.verified)
      return {
        header: '',
        footer: '',
        title: '',
        url: 'about:blank',
        content: 'verified',
      };
    const attr = 'data-oak-view-index';
    if (this.target.hasAttribute(attr)) throw changed();
    const marker = crypto.randomUUID().slice(0, 16);
    try {
      this.target.setAttribute(attr, marker);
      // 只在同步命中测试期间避开自己的悬浮面板，不隐藏业务弹窗或修改其他遮罩。
      const panel = document.querySelector<HTMLElement>(
        '.agent-floating-window',
      );
      const previous = panel?.style.getPropertyValue('visibility') ?? '';
      const priority = panel?.style.getPropertyPriority('visibility');
      let raw: string;
      try {
        panel?.style.setProperty('visibility', 'hidden', 'important');
        raw = await this.updateTree();
      } finally {
        if (previous)
          panel?.style.setProperty('visibility', previous, priority);
        else panel?.style.removeProperty('visibility');
      }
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
  mode: 'fast' | 'human' = 'fast',
) {
  signal.throwIfAborted();
  await verify();
  const target = findViewControl(request);
  if (!target)
    throw new Error(
      '未找到唯一可用的控件，请核对页面、行号和名称。未执行此步骤。',
    );
  const { el } = target;
  const originalRow = el
    .closest('[data-row-key]')
    ?.getAttribute('data-row-key');
  const initialValue =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
      ? el.value
      : undefined;
  const state = () => {
    signal.throwIfAborted();
    const current = findViewControl(request);
    if (
      current?.el !== el ||
      el.closest('[data-row-key]')?.getAttribute('data-row-key') !== originalRow
    )
      throw changed();
    if (
      initialValue !== undefined &&
      (el as HTMLInputElement).value !== initialValue
    )
      throw changed();
    return current.ready;
  };
  let clicked = false,
    requested = false;
  const guard = async () => {
    await verify();
    signal.throwIfAborted();
    if (!clicked) state();
  };
  const caption = {
    tab: '已切换到',
    expand: '已展开',
    collapse: '已收起',
    query: '查询已返回',
    detail: '已打开',
    dialog: '已打开',
    sort: '已排序',
    page: '已翻到',
    treeSelect: '已选中',
    treeExpand: '已展开',
    treeCollapse: '已收起',
    input: '已填写',
    select: '已选择',
  }[request.kind];
  if (target.ready) return '当前已是目标状态，无需重复操作。';
  const controller = new ViewController(el, guard);
  let failure: unknown;
  const perform = async () => {
    clicked = true;
    try {
      let reads = 0;
      if (target.execute) await target.execute(guard, signal);
      else reads = await observePageAction(() => el.click(), signal);
      for (let i = 0; i < 30; i++) {
        await nextTick();
        await guard();
        if (target.verify ? target.verify(reads) : state()) {
          controller.verified = true;
          return;
        }
        if (request.kind === 'query') break;
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      throw new Error(
        '页面操作已发出，但结果未能核实。请在原页面核对，不会重复执行。',
      );
    } catch (error) {
      failure = error;
      throw error;
    }
  };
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
        if (!controller.verified) throw changed();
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
      if (mode === 'fast') {
        await guard();
        signal.throwIfAborted();
        if (state()) throw changed();
        await perform();
      } else
        await runVirtualCursor(signal, [
          {
            action: 'view',
            target: el,
            guard: async () => {
              await guard();
              if (state()) throw changed();
            },
            perform,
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
    if (failure) throw failure;
    if (!clicked || !controller.verified)
      throw new Error('页面操作未能核验，请检查当前视图。');
    return (
      caption +
      '「' +
      request.label +
      '」' +
      (request.value ? '（' + request.value + '）' : '') +
      '。'
    );
  } finally {
    signal.removeEventListener('abort', stop);
    agent.dispose();
  }
}
