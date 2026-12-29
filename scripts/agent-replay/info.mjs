import { createApp } from 'vue';
import View from './info.vue';
import Editor from './editor.vue';
import {
  createBusinessAction,
  registerBusinessButtons,
} from '../../packages/business/admin-framework/src/framework-commons/shared/business-action';
import { operationTools } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/operation-tools';
import { executionGoal } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/mission';
export async function readInfo(editor = false) {
  const nav = {
    path: '/example',
    menus: [{ path: '/example', name: '样本' }],
    captureSessionGuard: () => async () => {},
    scope: () => 'sample',
  };
  let clicks = 0;
  const main = document.querySelector('main');
  const app = createApp(editor ? Editor : View);
  app.directive(
    'business-action',
    createBusinessAction(() => nav.path),
  );
  app.mount(main);
  main.addEventListener('click', () => clicks++);
  const close = registerBusinessButtons(() => nav.path);
  try {
    const tools = operationTools({
      authorization: editor
        ? { assert() {}, automatic: () => true }
        : undefined,
      goal: executionGoal('查看', () => {}),
      navigate: () => nav,
      signal: () => undefined,
      checkpoint: async () => true,
      trace: () => {},
      stop: () => {},
      redact: (s) => s,
    });
    const invoke = async (name, args) =>
      JSON.parse(
        await tools
          .find((t) => t.name === name)
          .invoke({}, JSON.stringify(args)),
      );
    const first = await invoke('observe', {});
    if (editor) {
      for (const target of ['编辑样本', '还原退出', '编辑样本']) {
        const result = await invoke('execute', { target });
        if (!result.execution?.success) throw Error('未完成本地交互');
      }
      return { clicks, dialog: !!main.querySelector('[role=dialog]') };
    }
    const detail = await invoke('execute', { target: '时间说明' });
    return {
      clicks,
      actions: first.actions.map((x) => x.guidance),
      effect: detail.effect,
      result: detail.result,
      pending: detail.page.pending,
    };
  } finally {
    close();
    app.unmount();
  }
}
