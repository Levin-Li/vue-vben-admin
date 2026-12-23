import { expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { AgentPlanError, registerAdminAgentSkills } from '../skills';
import { connection } from './native-fixture';
const run = (content: string) =>
  runAgentTurn([{ role: 'User', content }], '/', false, 'test', vi.fn());
function fixture() {
  const save = vi.fn(async () => '草稿已保存并核验');
  const preview = vi.fn(async ({ name }) => {
    if (name === 'bad') throw new AgentPlanError('请使用有效名称');
    return {
      description: '草稿 ' + name,
      execute: save,
      recheck: async () => true,
      source: '报表',
    };
  });
  registerAdminAgentSkills('demo', [
    {
      id: 'demo.draft',
      risk: 'confirm',
      permission: '写入',
      taskWrite: () => true,
      writeKey: (a) => String(a.name),
      maxRecords: 1,
      description: '草稿',
      preview,
      inputSchema: {
        required: ['name'],
        properties: { name: { type: 'string' }, note: { type: 'string' } },
      },
    },
  ]);
  return { preview, save };
}
it('参数不合规交给模型纠正，普通任务保存后回读，重复创建不会落第二笔', async () => {
  const { save } = fixture();
  const req = connection(
    [['find_tools', { query: 'demo' }]],

    [['demo_draft', { name: 'bad' }]],
    [['demo_draft', { name: '增长' }]],
    [['demo_draft', { name: '增长', note: '同一目标' }]],
    '处理完毕',
  );
  const result = await run('创建并保存增长草稿');
  expect(save).toHaveBeenCalledOnce();
  expect(req[2].messages.at(-1).content).toContain('有效名称');
  expect(result.message.content).toContain('已保存并核验');
});
it('明确要求预览不直接写入', async () => {
  const { save } = fixture();
  connection(
    [['find_tools', { query: 'demo' }]],
    [['demo_draft', { name: '测试' }]],
  );
  const result = await run('创建测试草稿的预览，不保存');
  expect(save).not.toHaveBeenCalled();
  expect(result.pendingWrite).toBeDefined();
  result.reject!();
});
