import type { AgentSkill } from './skills';
import { executeAgentSkill, skillAvailable } from './skills';

// 同构只读详情共用一个原生函数定义。枚举由当前权限生成，资源仍由模型明确选择。
export function businessContracts(
  skills: AgentSkill[],
  superAdmin: boolean,
): AgentSkill[] {
  const groups = new Map<string, AgentSkill[]>();
  const result: AgentSkill[] = [];
  for (const skill of skills) {
    if (
      skill.risk !== 'read' ||
      !skill.subject ||
      !skill.id.endsWith('.retrieve') ||
      !skill.execute ||
      'resource' in skill.inputSchema.properties
    ) {
      result.push(skill);
      continue;
    }
    const key = JSON.stringify(skill.inputSchema);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(skill);
  }
  for (const matches of groups.values()) {
    const first = matches[0]!;
    if (matches.length === 1) {
      result.push(first);
      continue;
    }
    const targets = new Map(matches.map((s) => [s.id, s]));
    result.push({
      id: 'records.retrieve_' + first.id.split('.').at(-2),
      risk: 'read',
      permission: '各业务详情权限',
      description:
        '按 ID 读取一项授权详情，resource 枚举对应：' +
        matches.map((s) => s.subject).join('、'),
      inputSchema: {
        required: ['resource', ...first.inputSchema.required],
        properties: {
          resource: { type: 'string', enum: [...targets.keys()] },
          ...first.inputSchema.properties,
        },
      },
      maxRecords: Math.max(...matches.map((s) => s.maxRecords)),
      available: () => matches.every((s) => skillAvailable(s, superAdmin)),
      async execute({ resource, ...args }) {
        const target = targets.get(String(resource));
        if (!target || !skillAvailable(target, superAdmin))
          throw Error('资源未授权');
        const value = await executeAgentSkill(
          { skill: target.id, arguments: args },
          superAdmin,
        );
        if (
          !skillAvailable(target, superAdmin) ||
          value.count > target.maxRecords
        )
          throw Error('结果超出可见范围');
        return value;
      },
    });
  }
  return result;
}
