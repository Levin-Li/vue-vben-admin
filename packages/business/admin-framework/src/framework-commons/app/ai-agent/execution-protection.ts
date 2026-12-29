import { schemas } from './tool-protocol';
import type { AgentInputItem } from '@openai/agents-core';
import type { CostSample, DiagnosticSample } from './turn-cost';
import { diagnosticTool, formatDiagnostic } from './task-diagnostics';

type Dict = Record<string, unknown>;
const object = (value: unknown): value is Dict =>
  !!value && typeof value === 'object' && !Array.isArray(value);
type Output = Extract<AgentInputItem, { type: 'function_call_result' }>;
type Call = Extract<AgentInputItem, { type: 'function_call' }>;

export function transportFailure(error: unknown) {
  let timeout = false,
    abort = false;
  for (let i = 0; i < 8 && object(error); i++, error = error.cause) {
    if (error.code === 'AGENT_RESPONSE_BUDGET') return 'response_over_limit';
    if (error.code === 'AGENT_REQUEST_BUDGET') return 'over_limit';
    if (
      typeof error.status === 'number' &&
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 408
    )
      return 'refused';
    if (
      error.status === 408 ||
      (typeof error.name === 'string' && error.name.includes('Timeout'))
    )
      timeout = true;
    if (error.name === 'AbortError' || error.name === 'APIUserAbortError')
      abort = true;
  }
  return timeout ? 'timeout' : abort ? 'transport_abort' : 'interrupted';
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
function textOf(item: Output) {
  const v = item.output;
  return typeof v === 'string'
    ? v
    : !Array.isArray(v) && v.type === 'text'
      ? v.text
      : '';
}
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, item) =>
    object(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((k) => [k, item[k]]),
        )
      : item,
  );
}
// 仅用于本轮判重，不进入日志或对话，不用于权限、版本或对象校验。
function fingerprint(value: string) {
  let left = 0,
    right = 1;
  for (let i = 0; i < value.length; i++) {
    left = Math.imul(left ^ value.charCodeAt(i), 16777619);
    right = (Math.imul(right, 31) + value.charCodeAt(i)) | 0;
  }
  return [value.length, left, right].join('/');
}
function identity(name: string, args: unknown) {
  if (!object(args)) return name;
  const id = args.target ?? args.detail ?? args.id ?? args.menu ?? args.query;
  const label = typeof id === 'string' ? id.trim().replace(/^@/, '') : '';
  return (
    name +
    '|' +
    (name === 'act' || name === 'execute' || name === 'structured_input'
      ? label.replace(/^[a-f0-9]+-(?:ui|op)\d+ /, '')
      : label)
  );
}
function signature(name: string, args: unknown) {
  if (!object(args)) return fingerprint(name + '|' + canonical(args));
  let rest = { ...args };
  // 错误参数保留完整形态，避免把缺项或互斥冲突的锁套到修正后的调用。
  if (Object.hasOwn(schemas, name)) {
    const result = schemas[name as keyof typeof schemas].safeParse(args);
    if (!result.success)
      return fingerprint(name + '|invalid|' + canonical(args));
    rest = { ...result.data };
  }
  if (name === 'observe') {
    delete rest.detail;
    delete rest.target;
  }
  if (name === 'verify') delete rest.target;
  // 同名行可能具有不同的有效编号。失效编号的拒绝不能冻结另一个编号或更正后的唯一名称。
  // 持久化防重仍由执行器按真实对象和动作签名处理，证据判断也不把编号变化当作进展。
  if (name === 'execute' && typeof rest.target === 'string')
    rest.target = rest.target.replace(/^@/, '');
  if (name === 'act' || name === 'structured_input') delete rest.id;
  // 有效回执基线不改变动作语义。观察则必须区分不同基线和完整读取。
  if (
    name === 'execute' ||
    (name === 'act' &&
      typeof rest.since === 'number' &&
      Number.isSafeInteger(rest.since) &&
      rest.since >= 0)
  )
    delete rest.since;
  if (name === 'execute' && Array.isArray(rest.actions)) {
    rest.actions = rest.actions.map((item) =>
      object(item) && typeof item.target === 'string'
        ? { ...item, target: item.target.replace(/^@/, '') }
        : item,
    );
  }
  return fingerprint(identity(name, args) + '|' + canonical(rest));
}
const watched = new Set([
  'discover',
  'execute',
  'act',
  'structured_input',
  'batch',
  'local_operations',
  'lookup',
  'lookup_many',
  'verify',
  'context',
  'observe',
  'navigate',
]);
function evidence(name: string, data: unknown, args: unknown) {
  if (
    !object(data) ||
    data.error ||
    data.executed === false ||
    data.effect === 'error' ||
    data.effect === 'triggered'
  )
    return;
  if (!watched.has(name)) {
    if (name === 'plan' || name === 'progress' || name === 'show_plan') return;
    // 兼容工具的不同有效查询可以得到同一个空结果。只在实际返回后区分检索目标。
    return canonical([args, data]);
  }
  const page = object(data.page) ? data.page : data;
  if (page.pending || (Array.isArray(page.errors) && page.errors.length))
    return;
  if (name === 'lookup' || name === 'lookup_many') {
    if (!data.content && (!Array.isArray(data.items) || !data.items.length))
      return;
    return JSON.stringify(data, (key, v) => (key === 'ref' ? undefined : v));
  }
  if (name === 'discover')
    return JSON.stringify(
      [data.menus, data.capabilities, data.items, data.content],
      (key, v) => (key === 'ref' || key === 'cursor' ? undefined : v),
    );
  if (name === 'context')
    return canonical([data.menus, data.capabilities, data.total]);
  if (data.effect === 'field' || data.effect === 'working-copy') {
    if (object(args)) {
      const value =
        typeof args.value === 'string' && args.value.startsWith('cfg-')
          ? undefined
          : args.value;
      return canonical([
        identity(name, args),
        args.items,
        value,
        args.overrides,
        page.feedback,
        page.summary,
      ]);
    }
  }
  if (page.unchanged) return;
  const fields = Array.isArray(page.actions)
    ? page.actions
        .filter(object)
        .map((a) => [
          a.label,
          a.kind,
          a.target,
          a.display,
          a.filled,
          a.options,
          a.confirmation,
        ])
    : undefined;
  if (
    !page.summary &&
    !page.feedback &&
    !page.sections &&
    !data.evidence &&
    !fields?.length &&
    !page.detail &&
    !page.details &&
    !page.list &&
    !page.changed
  )
    return;
  return JSON.stringify(
    [
      page.title,
      page.summary,
      page.feedback,
      page.sections,
      data.evidence,
      data.version,
      fields,
      page.detail,
      page.details,
      page.list,
      page.regions,
      page.changed,
    ],
    (k, v) => (k === 'id' || k === 'revision' || k === 'ids' ? undefined : v),
  );
}

function feedback(item: Output, text: string): Output {
  return {
    ...item,
    output: typeof item.output === 'string' ? text : { type: 'text', text },
  };
}
function withNotice(item: Output, notice: string) {
  const raw = textOf(item);
  const data = parse(raw);
  // 保持既有结果仍可解析，不把提示文字拼接到 JSON 末尾。
  if (object(data))
    return feedback(item, JSON.stringify({ ...data, progressNotice: notice }));
  if (Array.isArray(data)) return item;
  return feedback(item, raw + ' ' + notice);
}
function parseReason(raw: string) {
  try {
    JSON.parse(raw);
    return '';
  } catch (error) {
    const position =
      error instanceof SyntaxError
        ? /position (\d+)/.exec(error.message)?.[1]
        : undefined;
    return (
      '[protocol:invalid_json] 参数不是合法 JSON' +
      (position ? '，错误位置 ' + position : '') +
      '。未执行。检查双引号、括号和逗号；按本轮工具定义发送完整对象，不要嵌套转义。'
    );
  }
}

// 在 SDK 处理完同轮调用后统一判断，只改变本次发送给模型的反馈副本。
export function executionProtection(measure?: (sample: CostSample) => void) {
  const known = new Set<string>();
  const failures = new Map<string, number>();
  const blocked = new Map<string, string>();
  const queuedFailures = new Map<string, { issue: string; count: number }>();
  function observeDispatch(name: string, raw: string, reply: unknown) {
    if (!watched.has(name) || typeof reply !== 'string') return;
    const key = signature(name, parse(raw));
    const data = parse(reply);
    if (
      /^\[(validation|control|target):/.test(reply) ||
      (object(data) && data.error)
    ) {
      const issue = fingerprint(
        object(data) ? canonical([data.error, data.field, data.reason]) : reply,
      );
      const prior = queuedFailures.get(key);
      queuedFailures.set(key, {
        issue,
        count: prior?.issue === issue ? prior.count + 1 : 1,
      });
    } else queuedFailures.delete(key);
  }
  let consumed = 0,
    quiet = 0,
    lastIssue = '',
    idleReads = 0;
  function reset() {
    known.clear();
    failures.clear();
    blocked.clear();
    queuedFailures.clear();
    quiet = 0;
    lastIssue = '';
    idleReads = 0;
  }
  function paused(name: string, raw: string) {
    if (!blocked.size && !queuedFailures.size) return false;
    const args = parse(raw);
    if (args === undefined) return false;
    const key = signature(name, args);
    if (name === 'observe') {
      const read = schemas.observe.safeParse(args);
      if (
        read.success &&
        Object.keys(read.data).length === 1 &&
        'offset' in read.data &&
        read.data.offset === 0
      )
        return false;
    }
    return blocked.has(key) || (queuedFailures.get(key)?.count ?? 0) >= 3;
  }
  function review(input: AgentInputItem[]) {
    queuedFailures.clear();
    const result = input.slice();
    const calls = new Map<string, Call>();
    let count = 0,
      advanced = false,
      latest = -1,
      readback = false,
      failed = false;
    for (let i = 0; i < input.length; i++) {
      const item = input[i]!;
      if (item.type === 'function_call') {
        calls.set(item.callId, item);
        continue;
      }
      if (item.type !== 'function_call_result' || ++count <= consumed) continue;
      const call = calls.get(item.callId);
      if (!call) continue;
      latest = i;
      const raw = call.arguments,
        name = call.name,
        tool = diagnosticTool(name);
      const text = textOf(item),
        args = parse(raw),
        data = parse(text);
      const shape =
        args === undefined
          ? 'invalid'
          : object(args)
            ? 'object'
            : Array.isArray(args)
              ? 'array'
              : 'scalar';
      const syntax = args === undefined ? parseReason(raw) : '';
      const tagged =
        /^\[(validation|control|target|permission|write|progress):([a-z_]+)\]/.exec(
          text,
        );
      const invalid =
        !!syntax ||
        !!tagged ||
        (object(data) && (!!data.error || data.effect === 'error')) ||
        item.status === 'incomplete' ||
        (watched.has(name) && typeof data === 'undefined');
      if (!invalid) {
        if (
          object(data) &&
          typeof data.count === 'number' &&
          'data' in data &&
          'source' in data
        )
          readback = true;
        const stamp =
          evidence(name, data, args) ??
          (!watched.has(name) &&
          name !== 'plan' &&
          name !== 'progress' &&
          name !== 'show_plan' &&
          text
            ? text
            : undefined);
        if (stamp) {
          const key = fingerprint(stamp);
          if (!known.has(key)) {
            known.add(key);
            advanced = true;
            const target = fingerprint(identity(name, args));
            for (const [blockedKey, owner] of blocked)
              if (owner === target) blocked.delete(blockedKey);
            for (const failure of failures.keys())
              if (failure.startsWith(target + ':')) failures.delete(failure);
          }
        }
        continue;
      }
      failed = true;
      const reason = syntax ? 'invalid_json' : (tagged?.[2] ?? 'tool_failed');
      lastIssue = formatDiagnostic({
        kind: 'diagnostic',
        stage: 'protocol',
        tool,
        code: reason as DiagnosticSample['code'],
      });
      const target = identity(name, args);
      // 只有控件返回的不同校验事实可作为新的纠错依据。编号和参数错误本身无此作用。
      if (reason === 'control_rejected') {
        const issue = fingerprint('control:' + target + ':' + text);
        if (!known.has(issue)) {
          known.add(issue);
          advanced = true;
        }
      }
      const key =
        fingerprint(target) +
        ':' +
        signature(name, args) +
        ':' +
        reason +
        ':' +
        fingerprint(
          object(data)
            ? canonical([data.error, data.field, data.reason])
            : text,
        );
      const attempt = (failures.get(key) ?? 0) + 1;
      failures.set(key, attempt);
      if (syntax) {
        measure?.({ kind: 'tool', ms: 0, failed: true });
        measure?.({
          kind: 'diagnostic',
          stage: 'protocol',
          code: 'invalid_json',
          tool,
          shape,
          executed: false,
          attempt,
        });
      } else if (!tagged) {
        measure?.({
          kind: 'diagnostic',
          stage: 'protocol',
          code: 'tool_failed',
          tool,
          shape,
          attempt,
        });
      }
      const locked = attempt >= 3 || reason === 'branch_paused';
      if (locked && args !== undefined && watched.has(name))
        blocked.set(signature(name, args), fingerprint(target));
      const hint = locked
        ? '当前分支无新进展，暂停相同失败输入。请修正参数、获取新证据或继续其他独立目标。'
        : attempt === 2
          ? '相同失败再次发生。请核对最新工具参数、目标和可用能力，勿原样重复。'
          : '';
      if (hint)
        measure?.({
          kind: 'diagnostic',
          stage: 'progress',
          code: locked ? 'branch_paused' : 'repeated',
          tool,
          shape,
          attempt,
        });
      if (syntax)
        result[i] = feedback(item, [syntax, hint].filter(Boolean).join(' '));
      else if (hint) result[i] = withNotice(item, hint);
    }
    consumed = count;
    if (latest !== -1) {
      if (advanced) {
        quiet = 0;
        idleReads = 0;
        lastIssue = '';
        measure?.({ kind: 'diagnostic', stage: 'progress', code: 'advanced' });
      } else {
        // 对真正执行且返回了记录数的核对，允许再复读一次；连续失败或空转不获得额外机会。
        if (!failed && readback && idleReads === 0) idleReads = 1;
        else {
          idleReads = 0;
          quiet++;
        }
        if (quiet === 5) {
          const last = result[latest] as Output;
          result[latest] = withNotice(
            last,
            '多轮未取得新证据。请换用可行路径或说明阻塞及未完成项，不得报告未经核验的成功。',
          );
        }
      }
    }
    const stop = quiet >= 8;
    if (stop)
      measure?.({
        kind: 'diagnostic',
        stage: 'progress',
        code: 'no_progress',
        attempt: quiet,
      });
    return {
      input: result,
      stop,
      reason: lastIssue ? '最近失败：' + lastIssue + '。' : '',
    };
  }
  return {
    review,
    decision: () => {
      quiet = 0;
      idleReads = 0;
    },
    reset,
    paused,
    observeDispatch,
    newSession: () => {
      consumed = 0;
      queuedFailures.clear();
    },
  };
}
