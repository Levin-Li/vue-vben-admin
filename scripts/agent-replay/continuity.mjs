// 仅供本地浏览器验收，模拟模型答复。真实控件处理函数在独立浏览器存储写入并重新读取。
import { captureWriteEvidence } from '../../packages/business/admin-framework/src/framework-commons/agent-operation-policy';
const key = 'test-only-continuity';
const read = () => JSON.parse(localStorage.getItem(key) || 'null');
let edited = [],
  version = 0,
  feedback = '',
  ref;
export function surface(record) {
  return {
    path: '/demo',
    title: '实验台',
    revision: JSON.stringify([version, feedback]),
    feedback,
    actions: [
      {
        key: 'edit',
        label: '配置',
        kind: '输入',
        structured: true,
        readOnly: true,
        structuredScope: 'local-v' + version,
        run: (text) => {
          edited = JSON.parse(text);
          feedback = '临时修改 ' + edited.length;
        },
      },
      {
        key: 'store',
        label: '保存',
        run: () => {
          const receipt = captureWriteEvidence();
          localStorage.setItem(
            key,
            JSON.stringify({ version: ++version, items: edited }),
          );
          const saved = read();
          if (
            saved.version !== version ||
            JSON.stringify(saved.items) !== JSON.stringify(edited)
          )
            throw Error('未读回');
          record.executions++;
          receipt?.('sample', saved.version);
          feedback = '已回读版本 ' + saved.version;
        },
      },
      {
        key: 'read',
        label: '复查',
        readOnly: true,
        run: () => {
          record.readback = read();
          feedback = '核对 ' + JSON.stringify(record.readback);
        },
      },
    ],
  };
}
export function answer(body, n, record) {
  const last = body.messages.at(-1);
  const turn = JSON.stringify(body.messages);
  if (n === 3) ref = JSON.parse(last.content).draftRef;
  if (!record.frames) record.frames = [];
  record.frames.push({
    n,
    bytes: new TextEncoder().encode(JSON.stringify(body)).length,
    goal: turn.includes('请在实验台填写设置并核对'),
    ref: !!ref && turn.includes(ref),
    resumed: turn.includes('继续原用户任务'),
    saved: turn.includes('persisted'),
    big: turn.includes('x'.repeat(1000)),
  });
  let args;
  if (n === 1) args = { target: '保存' };
  if (n === 2) args = { draft: { create: true, value: [{ group: '甲' }] } };
  if (n === 3 || n === 9)
    args = {
      bad: 'x'.repeat(Math.max(1, 130647 - record.frames.at(-1).bytes - 590)),
    };
  if (n === 4)
    args = { draft: { ref, operation: 'append', value: { group: '乙' } } };
  if (n === 5)
    args = { draft: { ref, operation: 'append', value: { group: '丙' } } };
  if (n === 6) args = { draft: { ref, operation: 'validate' } };
  if (n === 7) args = { draft: { ref, operation: 'fill', target: '配置' } };
  if (n === 8) args = { target: '保存' };
  if (n === 10) args = { target: '复查' };
  const message = args
    ? {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'session-' + n,
            type: 'function',
            function: { name: 'execute', arguments: JSON.stringify(args) },
          },
        ],
      }
    : { role: 'assistant', content: '已结束跨会话回读' };
  return Response.json({
    id: 'session-' + n,
    object: 'chat.completion',
    model: 'offline',
    created: 1,
    choices: [
      { index: 0, message, finish_reason: args ? 'tool_calls' : 'stop' },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
  });
}
