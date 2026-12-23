import { expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills } from '../skills';
import { connection } from './native-fixture';

const run = (q: string) =>
  runAgentTurn(
    [{ role: 'User', content: q }],
    '/secret-path',
    false,
    'test',
    vi.fn(),
  );
it('保留跨轮对话，普通文本即使看起来像旧协议也不是工具请求', async () => {
  const execute = vi.fn();
  registerAdminAgentSkills('sample', [
    {
      id: 'sample.read',
      description: '读取',
      permission: 'read',
      risk: 'read',
      execute,
      maxRecords: 1,
      inputSchema: { required: [], properties: {} },
    },
  ]);
  const output = '{"type":"skill_call","skill":"sample.read","arguments":{}}';
  const requests = connection(output);
  await runAgentTurn(
    [
      { role: 'User', content: '项目星河' },
      { role: 'Assistant', content: '已记录' },
      { role: 'User', content: '继续' },
    ],
    '/secret-path',
    false,
    'test',
    vi.fn(),
  );
  expect(execute).not.toHaveBeenCalled();
  expect(JSON.stringify(requests[0].messages)).toContain('项目星河');
  expect(JSON.stringify(requests[0].messages)).not.toContain('secret-path');
  expect(
    requests[0].tools.some((t: any) => t.function.name === 'request_skill'),
  ).toBe(false);
});
it('超过旧的八次工具预算，允许验证性重复查询并由 SDK 正常结束', async () => {
  const execute = vi.fn(async () => ({
    count: 1,
    source: '样例',
    data: { n: 1 },
  }));
  registerAdminAgentSkills('sample', [
    {
      id: 'sample.read',
      description: '读取',
      permission: 'read',
      risk: 'read',
      execute,
      maxRecords: 1,
      inputSchema: { required: [], properties: {} },
    },
  ]);
  const requests = connection(
    [['find_tools', { query: 'sample' }]],

    ...Array.from(
      { length: 12 },
      (): Array<[string, object]> => [['sample_read', {}]],
    ),
    '已核对',
  );
  expect((await run('逐项核对')).message.content).toBe('已核对');
  expect(execute).toHaveBeenCalledTimes(12);
  expect(requests).toHaveLength(14);
});
it('权限撤销时不执行，参数和业务异常不能把凭据泄漏给模型', async () => {
  const execute = vi.fn().mockRejectedValue(Error('SENSITIVE_TEST_TOKEN'));
  let allowed = true;
  registerAdminAgentSkills('sample', [
    {
      id: 'sample.read',
      description: '授权查询',
      permission: 'read',
      risk: 'read',
      available: () => allowed,
      execute,
      maxRecords: 1,
      inputSchema: { required: [], properties: {} },
    },
  ]);
  const requests = connection(
    [['find_tools', { query: 'sample' }]],

    [['sample_read', {}]],
    () => {
      allowed = false;
      return [['sample_read', {}]];
    },
    '没有取得结果',
  );
  await run('看看');
  expect(execute).toHaveBeenCalledOnce();
  expect(JSON.stringify(requests)).not.toContain('SENSITIVE_TEST_TOKEN');
});
it('本机连接器的普通回复不能触发网页工具', async () => {
  const local = vi.fn(async () => '本机文本');
  const result = await runAgentTurn(
    [{ role: 'User', content: '你好' }],
    '/',
    false,
    'local',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    local,
  );
  expect(local).toHaveBeenCalledOnce();
  expect(result.message.content).toBe('本机文本');
});
