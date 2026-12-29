import { createApp } from 'vue';
import View from './info.vue';
import {
  createBusinessAction,
  registerBusinessButtons,
} from '../../packages/business/admin-framework/src/framework-commons/shared/business-action';
import { operationTools } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/operation-tools';
import { executionGoal } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/mission';
export async function readInfo() {
  const nav = {
    path: '/example',
    menus: [{ path: '/example', name: '样本' }],
    captureSessionGuard: () => async () => {},
    scope: () => 'sample',
  };
  let clicks = 0;
  const main = document.querySelector('main');
  const app = createApp(View);
  app.directive(
    'business-action',
    createBusinessAction(() => nav.path),
  );
  app.mount(main);
  main.addEventListener('click', () => clicks++);
  const close = registerBusinessButtons(() => nav.path);
  try {
    const tools = operationTools({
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
