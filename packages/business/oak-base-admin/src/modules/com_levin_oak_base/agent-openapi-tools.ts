import type { AgentSkill } from '@levin/admin-framework';
import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';
import { agentBusinessScope } from './agent-business-common';
import {
  describe,
  toolInput,
  type Module,
  type Operation,
} from './agent-openapi-contract';
import {
  allowed,
  invoke,
  prepare,
  project,
  receipt,
  summarize,
} from './agent-openapi-request';

const prefix = 'com.levin.oak.base.swagger.';
type Group = { owner: string; titles: string[]; methods: [string, string][] };
const assets = import.meta.glob<string>('./api/swagger-tools/*.json', {
  query: '?url&no-inline',
  eager: true,
  import: 'default',
});
// 缓存仅限静态契约。失败不缓存，权限及本次发现的工具不能跨会话复用。
const cache = new Map<string, Promise<unknown>>();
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
        if (
          name === 'index'
            ? !Array.isArray(value)
            : !Array.isArray(value?.items) || !value.models
        )
          throw Error('接口契约不可用');
        return value;
      })
      .catch((error) => {
        cache.delete(url);
        throw error;
      });
    cache.set(url, pending);
  }
  return (await pending) as T;
}
function chooseFile() {
  return new Promise<File>((ok, fail) => {
    const dialog = document.createElement('dialog');
    const input = document.createElement('input');
    input.type = 'file';
    const cancel = document.createElement('button');
    cancel.textContent = '取消';
    dialog.append('为本次上传选择附件，选好后仍需确认。', input, cancel);
    document.body.append(dialog);
    cancel.onclick = () => dialog.close();
    input.onchange = () => dialog.close();
    dialog.onclose = () => {
      const file = input.files?.[0];
      dialog.remove();
      if (file) ok(file);
      else fail(Error('未选择文件'));
    };
    dialog.showModal();
  });
}
// 普通编辑接口也可能通过子对象、逻辑删除标志或动作字段发起敏感变更。
export function needsApprovalForInput(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, entry]) => {
    if (
      /delete|remove|purge|password|token|accessKey|privateKey|secret|credential|permission|roleIds?|roleList|grant|revoke|publish|deploy|webhook|script|sendMessage|notifyUsers|forceReset/i.test(
        key,
      )
    )
      return true;
    if (
      /^(action|operation|op|state|status|event|lifecycle)$/i.test(key) &&
      typeof entry === 'string' &&
      /delet|remov|purge|publish|online|deploy|approv|grant|revoke|send|删除|移除|上线|发布|审批|授权|发送/i.test(
        entry,
      )
    )
      return true;
    return needsApprovalForInput(entry);
  });
}

function bind(
  op: Operation,
  group: Module,
  visible: Set<string>,
  guard: () => Promise<void>,
): AgentSkill {
  const { models } = group;
  const id = prefix + op.id;
  const enabled = () => visible.has(op.id) && allowed(op);
  const source = op.title + ' · ' + op.summary;
  const approval =
    op.risk === 'approval' ||
    op.verb === 'DELETE' ||
    op.body?.media === 'multipart/form-data';
  const read = op.risk === 'read' && !approval;
  const skill: AgentSkill = {
    id,
    description: source + ' ' + op.verb + ' ' + op.path.split('/api/').at(-1),
    risk: read ? 'read' : 'confirm',
    maxRecords: Number.MAX_SAFE_INTEGER,
    permission: op.permission || '业务服务鉴权',
    available: enabled,
    ...toolInput(op, models),
  };
  if (read)
    skill.execute = async (args) => {
      await guard();
      const data = await invoke(op, models, prepare(op, models, args), guard);
      return { source, ...summarize(data) };
    };
  else {
    if (!approval) skill.taskWrite = (args) => !needsApprovalForInput(args);
    skill.preview = async (args) => {
      await guard();
      const parts = prepare(op, models, args);
      const file =
        op.body?.media === 'multipart/form-data'
          ? await chooseFile()
          : undefined;
      const redacted = project(parts, {}, models);
      const description = [
        source,
        op.verb,
        parts.path,
        JSON.stringify(redacted),
        file?.name,
      ]
        .filter(Boolean)
        .join(' ');
      return {
        source,
        description,
        receiptOnly: true,
        execute: async () => {
          if (!enabled()) throw Error('当前权限或工具已变化');
          const data = await invoke(op, models, parts, guard, file);
          return receipt(op, args, data);
        },
        recheck: async () => {
          await guard();
          return enabled();
        },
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
  const scope = JSON.stringify(agentBusinessScope({}));
  const guard = async () => {
    signal?.throwIfAborted();
    await current();
    if (scope !== JSON.stringify(agentBusinessScope({})))
      throw Error('业务范围已变更');
  };
  const visible = new Set<string>();
  const bound = new Map<string, { op: Operation; group: Module }>();
  const pageSize = 4;
  const search: AgentSkill = {
    id: prefix + 'search',
    discovery: true,
    risk: 'read',
    permission: '当前登录范围',
    maxRecords: pageSize,
    description:
      '搜索完整业务 API，query 用资源或服务名，如根域名、AreaService，可选 action 为操作名如 list 或新增。返回本轮可调用函数，未映射权限的操作由服务端判定。按 page 翻页。目录不是业务数据。',
    inputSchema: {
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 100 },
        action: { type: 'string', maxLength: 100 },
        page: { type: 'integer', minimum: 1 },
      },
      required: ['query'],
    },
    async execute({ query, action = '', page = 1 }) {
      await guard();
      const groups = await load<Group[]>('index');
      const term = String(query).trim().toLowerCase(),
        key = String(action).trim().toLowerCase();
      const exactGroups = groups.filter(
        (g) =>
          g.owner.toLowerCase() === term ||
          g.owner.toLowerCase() === term + 'service',
      );
      const matches = (exactGroups.length ? exactGroups : groups)
        .flatMap(({ owner, titles, methods }) => {
          const title = [owner, ...titles].join(' ').toLowerCase();
          return methods.flatMap(([name, summary], i) => {
            const label = (name + ' ' + summary).toLowerCase();
            if (
              !term ||
              !(title + ' ' + label).includes(term) ||
              !label.includes(key)
            )
              return [];
            const exact =
              owner.toLowerCase() === term ||
              owner.toLowerCase() === term + 'service' ||
              titles.includes(String(query));
            return [
              {
                owner,
                i,
                rank:
                  (exact ? 0 : 2) +
                  (key && [name.toLowerCase(), summary].includes(key) ? 0 : 1),
              },
            ];
          });
        })
        .sort((a, b) => a.rank - b.rank);
      const start = (Number(page) - 1) * pageSize;
      const selection = matches.slice(start, start + pageSize);
      const modules = await Promise.all(
        selection.map((r) => load<Module>(r.owner)),
      );
      await guard();
      const items = [];
      for (const [i, match] of selection.entries()) {
        const group = modules[i]!,
          op = group.items[match.i];
        if (!op || !allowed(op)) continue;
        if (!bound.has(op.id)) {
          const skill = bind(op, group, visible, guard);
          expose([skill]);
          bound.set(op.id, { op, group });
        }
        visible.delete(op.id);
        visible.add(op.id);
        // 多次并发检索共用本轮函数窗口，旧函数可以随时再次检索。
        if (visible.size > 12) visible.delete(visible.values().next().value!);
        items.push({
          tool: 'swagger_' + op.id,
          operation: op.summary,
          method: op.verb,
          risk: op.risk,
          permission: op.permission ? '本地已匹配' : '服务端校验',
        });
      }
      return {
        source: 'OpenAPI 接口目录',
        count: items.length,
        data: { items, page, hasMore: start + pageSize < matches.length },
      };
    },
  };
  const inspect: AgentSkill = {
    id: prefix + 'describe',
    discovery: true,
    available: () => visible.size > 0,
    risk: 'read',
    permission: '当前登录范围',
    maxRecords: 1,
    description:
      '查看搜索命中函数的完整字段、枚举或返回结构。path 例 input.body、input.body.items.[]、output.data。',
    inputSchema: {
      properties: {
        tool: { type: 'string', maxLength: 64 },
        path: { type: 'string', maxLength: 512 },
      },
      required: ['tool'],
    },
    async execute({ tool, path = 'input' }) {
      await guard();
      const match = bound.get(String(tool).replace(/^swagger_/, ''));
      if (!match || !allowed(match.op)) throw Error('请先查询该接口');
      return {
        source: 'OpenAPI 契约',
        count: 1,
        data: describe(match.op, match.group.models, String(path)),
      };
    },
  };
  return [search, inspect];
}
