import { isAgentTenant } from '../../agent-operation-policy';
// 仅业务适配器在尚未写入、可由模型纠正的参数错误上显式抛出。
export class AgentPlanError extends Error {}

export interface AgentSkillCall {
  arguments: Record<string, unknown>;
  skill: string;
}

export interface AgentSkillResult {
  count: number;
  data: unknown;
  source: string;
}

export interface PendingAgentWrite {
  /** 权限变更以本地核验为准，禁止模型自行确认移除或重述为未执行。 */
  confirmRemoval?: () => Promise<boolean>;
  /** 普通接口回执只证明提交成功，业务状态由模型另行查询。 */
  receiptOnly?: boolean;
  finishAfterVerification?: boolean;
  description: string;
  dismiss?: () => void;
  execute: () => Promise<string>;
  present?: (signal: AbortSignal) => Promise<void>;
  recheck: () => Promise<boolean>;
  resultAction?: { label: string; open: () => void };
  source: string;
}

export interface AgentSkill {
  /** 设计器模块登记的目录、草稿预览及回读入口。写入必须提供页面预览与审批。 */
  designPreview?: boolean;
  /** 仅模块的只读检索入口可作为基础函数；业务能力须按会话发现。 */
  discovery?: boolean;
  /** 业务对象标题，用于本地检索和无筛选列表计数。 */
  subject?: string;
  /** 只读工具的关联技能元数据，仅供说明。是否调用由 SDK 和模型决定。 */
  nextSkill?: string;
  available?: () => boolean;
  description: string;
  execute?: (
    args: Record<string, unknown>,
    superAdmin: boolean,
  ) => Promise<AgentSkillResult>;
  id: string;
  /** 复杂契约由 SDK 使用 JSON Schema 公开，完整验证器保留在本地。 */
  jsonInput?: {
    properties: Record<string, object>;
    validate: (args: Record<string, unknown>) => void;
  };
  inputSchema: {
    properties: Record<
      string,
      {
        description?: string;
        enum?: readonly (boolean | number | string)[];
        maximum?: number;
        maxLength?: number;
        minimum?: number;
        minLength?: number;
        type: 'boolean' | 'integer' | 'string';
      }
    >;
    required: string[];
  };
  maxRecords: number;
  permission: string;
  preview?: (args: Record<string, unknown>) => Promise<PendingAgentWrite>;
  risk: 'confirm' | 'read';
  /** 只有已审查的普通写入可以按任务直接提交。未声明或包含敏感动作时需人工审批。 */
  writeKey?: (args: Record<string, unknown>) => string | undefined;
  taskWrite?: (args: Record<string, unknown>) => boolean;
  sourceBindings?: readonly { controllerClass: string; method: string }[];
  writeIntent?: readonly string[];
}

// 运行时工具只属于创建它的 SDK 会话。只缓存工厂，不把当次用户的可见项写回全局目录。
type Expose = (skills: AgentSkill[]) => void;
type ToolSource = (
  signal: AbortSignal | undefined,
  expose: Expose,
) => Promise<AgentSkill[]>;
const sources = new Map<string, ToolSource>();
const scoped = new WeakMap<AgentSkill, () => boolean>();
export async function sessionSkills(
  superAdmin: boolean,
  signal: AbortSignal | undefined,
  expose: Expose,
) {
  const calls = [...sources].map(async ([moduleId, factory]) => {
    const check = (tools: AgentSkill[]) => {
      signal?.throwIfAborted();
      for (const tool of tools) {
        if (!tool.id.startsWith(moduleId + '.'))
          throw Error('运行时工具缺少所属模块');
        scoped.set(
          tool,
          () => sources.get(moduleId) === factory && !signal?.aborted,
        );
      }
      return tools.filter((t) => superAdmin || t.permission !== 'superAdmin');
    };
    return check(await factory(signal, (items) => expose(check(items))));
  });
  return (await Promise.all(calls)).flat();
}

const moduleSkills = new Map<string, readonly AgentSkill[]>();

// 业务模块逐项注册真实接口处理器；菜单、页面动作和模型输出均不是技能注册源。
export function registerAdminAgentSkills(
  moduleId: string,
  skills: readonly AgentSkill[],
  source?: ToolSource,
) {
  if (
    !moduleId ||
    new Set(skills.map((skill) => skill.id)).size !== skills.length ||
    skills.some(
      (skill) =>
        ['expert.search', 'expert.load'].includes(skill.id) ||
        !skill.id.startsWith(`${moduleId}.`) ||
        !skill.inputSchema ||
        !Array.isArray(skill.inputSchema.required) ||
        !skill.inputSchema.properties,
    )
  ) {
    throw new Error('Agent 技能 ID 不得重复，必须带所属模块前缀与输入 Schema');
  }
  moduleSkills.set(moduleId, [...skills]);
  if (source) sources.set(moduleId, source);
  else sources.delete(moduleId);
}

export function skillAvailable(skill: AgentSkill, superAdmin: boolean) {
  if (isAgentTenant(skill.id) || skill.sourceBindings?.some(binding => isAgentTenant(binding.controllerClass))) return false;
  if (!superAdmin && skill.permission === 'superAdmin') return false;
  try {
    return (
      (scoped.get(skill)?.() ??
        [...moduleSkills.values()].some((entries) =>
          entries.includes(skill),
        )) &&
      skill.available?.() !== false
    );
  } catch {
    return false;
  }
}
export function listAdminAgentSkills(superAdmin: boolean): AgentSkill[] {
  return [...moduleSkills.values()]
    .flat()
    .filter((skill) => skillAvailable(skill, superAdmin));
}

export function agentObject(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') {
    throw new Error('技能参数必须是对象');
  }
  return value as Record<string, unknown>;
}

export function agentExactKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new Error('技能参数包含未登记字段');
  }
}

export function agentId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^[\w.-]{1,128}$/.test(value)) {
    throw new Error(`${name} 格式不正确`);
  }
  return value;
}

export function agentLimit(value: unknown, maximum: number): number {
  const limit = value === undefined ? Math.min(20, maximum) : value;
  if (
    !Number.isInteger(limit) ||
    Number(limit) < 1 ||
    Number(limit) > maximum
  ) {
    throw new Error(`查询条数必须在 1 到 ${maximum} 之间`);
  }
  return Number(limit);
}

function requireSkill(
  call: AgentSkillCall,
  superAdmin: boolean,
  bound?: AgentSkill,
): AgentSkill {
  if (bound) {
    if (bound.id !== call.skill || !skillAvailable(bound, superAdmin))
      throw Error('当前用户不可调用此技能');
    return bound;
  }
  const skill = listAdminAgentSkills(superAdmin).find(
    (entry) => entry.id === call.skill,
  );
  if (!skill) throw new Error('当前用户不可调用此技能');
  return skill;
}

// 在任何接口处理器之前统一校验，缺省字段不强行补值，具体业务仍执行自己的语义校验。
export function validateAgentSkillArguments(skill: AgentSkill, value: unknown) {
  const args = agentObject(value);
  if (skill.jsonInput) {
    skill.jsonInput.validate(args);
    return args;
  }
  agentExactKeys(args, Object.keys(skill.inputSchema.properties));
  for (const key of skill.inputSchema.required) {
    if (args[key] === undefined || args[key] === null) {
      throw new Error(`技能参数 ${key} 为必填项`);
    }
  }
  for (const [key, value] of Object.entries(args)) {
    const schema = skill.inputSchema.properties[key];
    if (!schema) throw new Error('技能参数包含未登记字段');
    const validType =
      schema.type === 'integer'
        ? Number.isSafeInteger(value)
        : (schema.type === 'string' && typeof value === 'string') ||
          (schema.type === 'boolean' && typeof value === 'boolean');
    if (!validType) throw new Error(`技能参数 ${key} 类型不正确`);
    if (
      typeof value === 'string' &&
      (value.length > (schema.maxLength ?? 4000) ||
        value.length < (schema.minLength ?? 0))
    )
      throw new Error(`技能参数 ${key} 长度超限`);
    if (
      typeof value === 'number' &&
      (value < (schema.minimum ?? -Number.MAX_SAFE_INTEGER) ||
        value > (schema.maximum ?? Number.MAX_SAFE_INTEGER))
    )
      throw new Error(`技能参数 ${key} 范围超限`);
    if (
      schema.enum &&
      !schema.enum.includes(value as boolean | number | string)
    ) {
      throw new Error(`技能参数 ${key} 不在允许范围`);
    }
  }
  return args;
}

export async function executeAgentSkill(
  call: AgentSkillCall,
  superAdmin: boolean,
  bound?: AgentSkill,
) {
  const skill = requireSkill(call, superAdmin, bound);
  if (skill.risk !== 'read' || !skill.execute)
    throw new Error('此技能不允许直接执行');
  return skill.execute(
    validateAgentSkillArguments(skill, call.arguments),
    superAdmin,
  );
}

export async function previewAgentWrite(
  call: AgentSkillCall,
  superAdmin: boolean,
  bound?: AgentSkill,
) {
  const skill = requireSkill(call, superAdmin, bound);
  if (skill.risk !== 'confirm' || !skill.preview)
    throw new Error('不是已登记的写入技能');
  const args = { ...validateAgentSkillArguments(skill, call.arguments) };
  const pending = await skill.preview(args);
  let consumed = false;

  // 预览不是授权凭据；确认与只读复查都重新检查当前权限，提交一经尝试就不可重放。
  return {
    ...pending,
    execute: async () => {
      if (consumed) throw new Error('本次写入已尝试提交，禁止重复执行');
      requireSkill(call, superAdmin, skill);
      validateAgentSkillArguments(skill, args);
      consumed = true;
      return pending.execute();
    },
    recheck: async () => {
      requireSkill(call, superAdmin, skill);
      return pending.recheck();
    },
  };
}

export async function confirmAgentWrite(
  pending: PendingAgentWrite,
): Promise<string> {
  return pending.execute();
}
