import { afterEach, expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills, confirmAgentWrite } from '../skills';

const scope = 'com.levin.oak.base.authorization';
afterEach(() => registerAdminAgentSkills(scope, []));
const command = (name: string, args: Record<string, string>) =>
  JSON.stringify({
    type: 'skill_call',
    skill: scope + '.' + name,
    arguments: args,
  });
function scenario(next: Record<string, string>) {
  const writes = vi.fn(async () => '已核验');
  const preview = vi.fn(async () => ({
    description: '预览',
    source: '授权管理',
    execute: writes,
    recheck: async () => true,
    finishAfterVerification: true,
  }));
  registerAdminAgentSkills(
    scope,
    ['createRole', 'change'].map((action) => ({
      id: scope + '.' + action,
      risk: 'confirm' as const,
      maxRecords: 1,
      permission: 'write',
      description: action,
      writeIntent: ['创建', '分配'],
      preview,
      inputSchema: {
        required: [],
        properties: Object.fromEntries(
          ['target', 'subject', 'mode', 'kind', 'value', 'code'].map((k) => [
            k,
            { type: 'string' as const },
          ]),
        ),
      },
    })),
  );
  const model = vi
    .fn()
    .mockResolvedValueOnce(command('createRole', { code: 'R_A' }))
    .mockResolvedValueOnce(command('change', next));
  return { writes, preview, model };
}
const message = [
  { role: 'User' as const, content: '创建角色 R_A 并分配给用户 12345' },
];
it('建角任务分步确认，不将创建确认复用为角色分配', async () => {
  const { writes, model } = scenario({
    target: '12345',
    subject: 'user',
    kind: 'roles',
    mode: 'add',
    value: 'R_A',
  });
  const step = await runAgentTurn(
    message,
    '/',
    false,
    '',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    model,
  );
  expect(writes).not.toHaveBeenCalled();
  expect(step.pendingWrite?.finishAfterVerification).toBe(false);
  const result = await confirmAgentWrite(step.pendingWrite!);
  const grant = await step.continueAfterWrite!(result, vi.fn());
  expect(writes).toHaveBeenCalledTimes(1);
  expect(grant.pendingWrite?.finishAfterVerification).toBe(true);
  await confirmAgentWrite(grant.pendingWrite!);
  await expect(confirmAgentWrite(grant.pendingWrite!)).rejects.toThrow();
  expect(writes).toHaveBeenCalledTimes(2);
});
it.each([
  { target: '123', subject: 'user', kind: 'roles', mode: 'add', value: 'R_A' },
  {
    target: '67890',
    subject: 'user',
    kind: 'roles',
    mode: 'add',
    value: 'R_A',
  },
  {
    target: '12345',
    subject: 'user',
    kind: 'roles',
    mode: 'add',
    value: 'R_OTHER',
  },
  { target: 'R_A', subject: 'role', kind: 'page', mode: 'remove', value: 'x' },
])('模型不能把已确认任务转交其它对象或改为撤销 %#', async (next) => {
  const { preview, model } = scenario(next);
  const step = await runAgentTurn(
    message,
    '/',
    false,
    '',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    model,
  );
  const result = await confirmAgentWrite(step.pendingWrite!);
  const follow = await step.continueAfterWrite!(result, vi.fn());
  expect(follow.pendingWrite).toBeUndefined();
  expect(preview).toHaveBeenCalledTimes(1);
});
