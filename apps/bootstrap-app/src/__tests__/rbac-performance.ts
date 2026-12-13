import { createApp, h, nextTick, shallowRef } from 'vue';
import Editor from '@levin/admin-framework/framework-commons/shared/resource-permission-tree-editor.vue';
import { PermissionTreeNodeType as Type } from '@levin/admin-framework/framework-commons/shared/data-permission-types';

const host = document.querySelector<HTMLElement>('#editor')!;
const output = document.querySelector<HTMLElement>('#status')!;
const buttons = [...document.querySelectorAll('button')];
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function painted() {
  await nextTick();
  await frame();
  await frame();
}

// 每个资源十个操作。数据准备不计入挂载，三项交互均等待 Vue 更新和两个动画帧。
async function sample(count: number) {
  const tree = [{
    id: 'bench', name: '测试模块', nodeType: Type.Module,
    children: Array.from({length: count / 10}, (_, i) => ({
      id: 'resource' + i, name: '资源' + i, nodeType: Type.Resource,
      children: Array.from({length: 10}, (_, j) => {
        const n = i * 10 + j;
        return {id: 'act' + n, name: '操作' + n, nodeType: Type.Action,
          permissionExpr: 'bench:resource:' + i + ':read' + j};
      }),
    })),
  }];
  const selected = shallowRef<string[]>([]);
  const app = createApp({render: () => h(Editor, {
    permissionTree: tree, value: selected.value,
    'onUpdate:value': (value: string[]) => { selected.value = value; },
  })});
  try {
    const start = performance.now();
    app.mount(host);
    await painted();
    const mount = performance.now() - start;
    const choices = host.querySelectorAll('[data-test^="permission-bench:resource:"]');
    if (choices.length !== count) throw new Error('渲染的操作数不符 ' + choices.length);
    const first = choices[0]!;
    const toggle = first.matches('input') ? first : first.querySelector('input');
    if (!(toggle instanceof HTMLInputElement)) throw new Error('缺少选择框');
    const click = performance.now();
    toggle.click();
    await painted();
    const select = performance.now() - click;
    if (!selected.value.includes('bench:resource:0:read0')) throw new Error('未选中目标操作');
    const input = host.querySelector<HTMLInputElement>('[data-test="permission-search"]')!;
    const search = performance.now();
    input.value = '操作' + (count - 1);
    input.dispatchEvent(new Event('input', {bubbles: true}));
    await painted();
    const filter = performance.now() - search;
    if (host.querySelectorAll('[data-test^="permission-bench:resource:"]').length !== 1 ||
        !host.textContent?.includes(input.value)) throw new Error('检索结果不唯一');
    return [mount,select,filter].map(Math.round);
  } finally {
    app.unmount();
    await painted();
  }
}

async function run(count: number) {
  buttons.forEach(b => { b.disabled = true; });
  const rows: number[][] = [];
  try {
    for (let i = 0; i <= 5; i++) {
      output.textContent = count + ' 个操作，' + (i ? '第 ' + i + ' 轮' : '预热中');
      const values = await sample(count);
      if (i) rows.push(values);
    }
    output.textContent = count + ' 个操作，挂载、勾选、搜索（毫秒）\n' + JSON.stringify(rows);
  } catch (error) {
    output.textContent = String(error);
  } finally {
    buttons.forEach(b => { b.disabled = false; });
  }
}
for (const button of buttons) {
  button.disabled = false;
  button.onclick = () => run(Number.parseInt(button.textContent || '',10));
}
output.textContent = '就绪';
