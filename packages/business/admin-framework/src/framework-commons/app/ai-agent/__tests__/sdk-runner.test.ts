import { expect, it, vi } from 'vitest';

import { runAgentTurn } from '../chat';
import { loadAssistantModules, registerAssistantLoader } from '../loader';
import { registerAdminAgentSkills } from '../skills';

it('首次加载前不初始化工具，多个打开请求共享一次加载，失败可重试', async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(undefined);
  registerAssistantLoader('example', load);
  expect(load).not.toHaveBeenCalled();
  await expect(loadAssistantModules()).rejects.toThrow('offline');
  await Promise.all([loadAssistantModules(), loadAssistantModules()]);
  expect(load).toHaveBeenCalledTimes(2);
});

it('用户调整时拒绝旧工具建议，保留已完成的结果，不把调整反复追加在末尾', async () => {
  const changes: string[] = [];
  const execute = vi.fn(async ({ id }) => ({
    count: 1,
    source: '本机',
    data: { id },
  }));
  registerAdminAgentSkills('step', [
    {
      id: 'step.read',
      description: '读取',
      permission: 'read',
      risk: 'read',
      maxRecords: 1,
      inputSchema: {
        required: ['id'],
        properties: { id: { type: 'integer' } },
      },
      execute,
    },
  ]);
  const { connection } = await import('./native-fixture');
  const requests = connection(
    [['find_tools', { query: 'step' }]],

    [['step_read', { id: 1 }]],
    () => {
      changes.push('把第二项改成3');
      return [['step_read', { id: 2 }]];
    },
    [['step_read', { id: 3 }]],
    '完成',
  );
  await runAgentTurn(
    [{ role: 'User', content: '查1和2' }],
    '/',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { takeAdjustments: () => changes.splice(0) },
  );
  expect(execute.mock.calls.map(([arg]) => arg.id)).toEqual([1, 3]);
  const input = requests.at(-1).messages;
  expect(
    input.filter((m: any) =>
      JSON.stringify(m.content).includes('把第二项改成3'),
    ),
  ).toHaveLength(1);
  expect(input.at(-1).role).toBe('tool');
  expect(
    input.some((m: any) => m.role === 'tool' && m.content.includes('"id":1')),
  ).toBe(true);
});
