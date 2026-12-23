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

it('Runner 传递计划、纠错及两次工具结果，未通过参数检查的请求不执行', async () => {
  const plan = vi.fn();
  const execute = vi.fn(async ({ id }) => ({
    count: 1,
    data: { label: '记录' + id },
    source: '授权接口',
  }));
  registerAdminAgentSkills('demo', [
    {
      id: 'demo.read',
      permission: 'read',
      description: '读取记录',
      risk: 'read',
      maxRecords: 1,
      inputSchema: {
        required: ['id'],
        properties: { id: { type: 'integer' } },
      },
      execute,
    },
  ]);
  const read = (id: unknown) =>
    JSON.stringify({
      type: 'skill_call',
      skill: 'demo.read',
      arguments: { id },
    });
  const model = vi
    .fn()
    .mockResolvedValueOnce(
      JSON.stringify({ type: 'plan', steps: ['读取两条记录', '汇总'] }),
    )
    .mockResolvedValueOnce(read('bad'))
    .mockResolvedValueOnce(read(1))
    .mockResolvedValueOnce(read(2))
    .mockResolvedValueOnce('两条记录');
  try {
    const result = await runAgentTurn(
      [{ role: 'User', content: '核对两条记录' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      model,
      { plan },
    );
    expect(plan).toHaveBeenCalledWith(['读取两条记录', '汇总']);
    expect(execute.mock.calls.map(([a]) => a.id)).toEqual([1, 2]);
    expect(JSON.stringify(model.mock.calls[2]?.[0])).toContain('参数校验失败');
    const last = JSON.stringify(model.mock.calls.at(-1)?.[0]);
    expect(last).toContain('记录1');
    expect(last).toContain('记录2');
    expect(result.message.content).toContain('两条记录');
  } finally {
    registerAdminAgentSkills('demo', []);
  }
});
