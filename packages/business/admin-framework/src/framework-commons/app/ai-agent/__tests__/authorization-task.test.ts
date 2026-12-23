import { expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills } from '../skills';
import { connection } from './native-fixture';
const run = () =>
  runAgentTurn(
    [{ role: 'User', content: '清理两条记录' }],
    '/',
    false,
    'test',
    vi.fn(),
  );
function setup() {
  const commit = vi.fn(async (id: string) => '已核实 ' + id);
  let enabled = true;
  registerAdminAgentSkills('restricted', [
    {
      id: 'restricted.delete',
      risk: 'confirm',
      permission: '删除权限',
      available: () => enabled,
      description: '删除一条记录',
      maxRecords: 1,
      inputSchema: { required: ['id'], properties: { id: { type: 'string' } } },
      preview: async ({ id }) => ({
        description: '删除 ' + id,
        source: '隔离测试',
        execute: () => commit(String(id)),
        recheck: async () => true,
      }),
    },
  ]);
  return {
    commit,
    revoke: () => {
      enabled = false;
    },
  };
}
it('批量审批只批准列出的调用，下一批仍须确认，取消不会执行', async () => {
  const { commit } = setup();
  connection(
    [['find_tools', { query: 'restricted' }]],

    [
      ['restricted_delete', { id: 'a' }],
      ['restricted_delete', { id: 'b' }],
    ],
    [['restricted_delete', { id: 'c' }]],
    '完成',
  );
  const first = await run();
  expect(first.message.content).toContain('删除 a');
  expect(first.message.content).toContain('删除 b');
  expect(commit).not.toHaveBeenCalled();
  const second = await first.approve!(new AbortController().signal);
  expect(commit.mock.calls.map(([id]) => id).sort()).toEqual(['a', 'b']);
  expect(second.message.content).toContain('删除 c');
  second.reject!();
  await expect(second.approve!(new AbortController().signal)).rejects.toThrow();
  expect(commit).toHaveBeenCalledTimes(2);
});
it('确认时撤权不得执行', async () => {
  const { commit, revoke } = setup();
  connection(
    [['find_tools', { query: 'restricted' }]],
    [['restricted_delete', { id: 'x' }]],
    '已拒绝',
  );
  const first = await run();
  revoke();
  await first.approve!(new AbortController().signal).catch(() => undefined);
  expect(commit).not.toHaveBeenCalled();
});
