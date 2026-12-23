import type { AgentSkill } from '@levin/admin-framework';
import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';
import { getServiceMeta } from '@levin/admin-framework/framework-commons/api-authorize';
type Handlers = typeof import('./agent-generated-business-skills');
const prefix = 'com.levin.oak.base.swagger.';
const pageSize = 8;
type Group = { owner: string; title: string; methods: string[] };
type Operation = Pick<AgentSkill, 'inputSchema' | 'risk' | 'description'> & {
  name: string;
  path: string;
  method: string;
  httpMethod: string;
};
const assets = import.meta.glob<string>('./api/swagger-tools/*.json', {
  query: '?url&no-inline',
  eager: true,
  import: 'default',
});
// 仅缓存构建产物，权限、工具实例和搜索结果均属于本次运行。
const cache = new Map<string, Promise<unknown[]>>();
async function load<T>(name: string) {
  const url = assets['./api/swagger-tools/' + name + '.json'];
  if (!url) throw Error('缺少接口工具文件');
  let pending = cache.get(url);
  if (!pending) {
    pending = fetch(url, {
      credentials: 'same-origin',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
      .then(async (res) => {
        if (!res.ok) throw Error('接口工具文件不可用');
        const value = await res.json();
        if (!Array.isArray(value)) throw Error('接口工具格式错误');
        return value;
      })
      .catch((error) => {
        cache.delete(url);
        throw error;
      });
    cache.set(url, pending);
  }
  return (await pending) as T[];
}

function authorized(
  { getEntry, generatedEntry }: Handlers,
  owner: string,
  method: string,
) {
  try {
    const { risk } = generatedEntry(owner, method);
    getEntry(owner, method);
    if (risk === 'confirm') getEntry(owner, 'retrieve');
    return true;
  } catch {
    return false;
  }
}

function bindOperation(
  handlers: Handlers,
  owner: string,
  operation: Operation,
  visible: Set<string>,
): AgentSkill | undefined {
  const { getEntry, generatedEntry, generatedRead, generatedWrite } = handlers;
  const { method, inputSchema } = operation;
  const { entry, risk } = generatedEntry(owner, method);
  const { service } = getEntry(owner, method);
  if (
    operation.name !== 'swagger_' + owner + '_' + method ||
    risk !== operation.risk ||
    operation.path !== getServiceMeta(service).basePath + '/' + method ||
    operation.httpMethod !==
      (method === 'create' ? 'POST' : method === 'update' ? 'PUT' : 'GET')
  )
    return;
  const current = () => authorized(handlers, owner, method);
  const id = prefix + owner + '.' + method;
  const args = (data: Record<string, unknown>) => {
    if (!visible.has(id) || !current()) throw Error('接口或授权已失效');
    return { service: owner, method, data: JSON.stringify(data) };
  };
  const skill: AgentSkill = {
    id,
    description: [
      operation.description,
      method === 'list' ? '分页从 1 开始，统计只使用返回的 total。' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    permission: entry.action!,
    sourceBindings: [{ controllerClass: entry.controllerClass!, method }],
    inputSchema,
    risk,
    maxRecords: risk === 'read' ? 20 : 1,
    available: () => visible.has(id) && current(),
  };
  if (risk === 'read') {
    skill.execute = async (data, admin) => {
      const result = await generatedRead.execute!(args(data), admin);
      if (!current()) throw Error('调用期间授权失效');
      return result;
    };
  } else {
    skill.taskWrite = () => true;
    skill.preview = async (data) => {
      const pending = await generatedWrite.preview!(args(data));
      return {
        ...pending,
        execute: async () => {
          if (!current()) throw Error('写入前接口或权限已改变');
          return pending.execute();
        },
        recheck: async () => current() && pending.recheck(),
      };
    };
  }
  return skill;
}

export async function swaggerTools(
  signal: AbortSignal | undefined,
  expose: (items: AgentSkill[]) => void,
): Promise<AgentSkill[]> {
  const current = useAuthStore().captureSessionGuard();
  const visible = new Set<string>();
  const bound = new Map<string, AgentSkill>();
  const search: AgentSkill = {
    id: prefix + 'search',
    risk: 'read',
    permission: '当前登录范围',
    maxRecords: pageSize,
    description:
      '搜索当前授权的 Swagger 接口工具，输入资源名、业务名称或操作名，page 从1开始。返回的函数可直接按参数调用。目录不是业务结果。',
    inputSchema: {
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 80 },
        page: { type: 'integer', minimum: 1, maximum: 10000 },
      },
      required: ['query'],
    },
    async execute({ query, page = 1 }) {
      await current();

      const term = String(query).trim().toLowerCase();
      const [groups, handlers] = await Promise.all([
        load<Group>('index'),
        import('./agent-generated-business-skills'),
      ]);
      const matches = groups.flatMap(({ owner, title, methods }) =>
        methods
          .filter(
            (method) =>
              term &&
              (owner + ' ' + title + ' ' + method)
                .toLowerCase()
                .includes(term) &&
              authorized(handlers, owner, method),
          )
          .map((method) => ({ owner, method })),
      );
      const start = (Number(page) - 1) * pageSize;
      const results = await Promise.all(
        matches
          .slice(start, start + pageSize)
          .map(async ({ owner, method }) => {
            const group = await load<Operation>(owner);
            const op = group.find((t) => t.method === method);
            if (
              !op ||
              !authorized(handlers, owner, method) ||
              (op.risk === 'confirm' &&
                !group.some((t) => t.method === 'retrieve'))
            )
              return;
            return bindOperation(handlers, owner, op, visible);
          }),
      );
      signal?.throwIfAborted();
      await current();
      // 并发查找可同时使用多个服务。限制传给模型的定义数量，不限制搜索或执行轮次。
      for (const item of results) if (item) visible.delete(item.id);
      while (visible.size + results.length > 16)
        visible.delete(visible.values().next().value!);
      const items = [];
      for (const skill of results) {
        if (!skill) continue;
        visible.add(skill.id);
        if (!skill.available?.()) {
          visible.delete(skill.id);
          continue;
        }
        if (!bound.has(skill.id)) {
          expose([skill]);
          bound.set(skill.id, skill);
        }
        items.push({
          tool: skill.id
            .slice('com.levin.oak.base.'.length)
            .replaceAll('.', '_'),
          description: skill.description,
          required: skill.inputSchema.required,
          risk: skill.risk,
        });
      }
      return {
        source: 'Swagger 授权接口',
        count: items.length,
        data: { items, hasMore: start + pageSize < matches.length },
      };
    },
  };
  return [search];
}
