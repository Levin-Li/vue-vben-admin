import {
  assertAgentResource,
  ordinaryAgentConfirmation,
} from '../../agent-operation-policy';

export interface TaskAuthorization {
  assert(resource: string, text: string): void;
  amend(request: string): void;
  automatic(resource: string, text: string): boolean;
  grant(): void;
  revoke(): void;
  onInvalidated?(listener: () => void): () => void;
  finish(): void;
}
export const authorizationStorageKey = (user: string) =>
  'admin.assistant.auto-authorization.v1:' + encodeURIComponent(user);
export function createTaskAuthorization(options: {
  global: () => boolean;
  scope: () => string;
  signal: AbortSignal;
  request?: string;
  changed?: (enabled: boolean) => void;
}): TaskAuthorization {
  const listeners = new Set<() => void>();
  const invalidate = () => listeners.forEach((fn) => fn());
  const identity = options.scope();
  let override: boolean | undefined;
  let finished = false;
  let request = options.request;
  const live = () => {
    if (options.scope() !== identity) finished = true;
    return !finished && !options.signal.aborted && !!identity;
  };
  const update = () =>
    options.changed?.(live() && (override ?? options.global()));
  const stop = () => {
    finished = true;
    invalidate();
    listeners.clear();
    update();
  };
  options.signal.addEventListener('abort', stop, { once: true });
  const saving = (text: string) => /^(?:保存|提交|上传|save\b)/i.test(text);
  const assert = (resource: string, text: string) => {
    if (!live()) throw new Error('本任务授权已失效，请重新发起任务');
    assertAgentResource(resource);
    // 财务动作必须有明确授权，提及禁止事项或只读上下文不构成授权。
    if (
      /申请红冲|红字冲销|发起退款|确认付款/.test(text) &&
      (!request ||
        /只读|仅查|禁止|严禁|不得|不要|不修改|仅修改|只操作/.test(request) ||
        !request.includes(text.trim()))
    )
      throw new Error('该操作会改变业务数据，超出本任务授权，仅可查看');
    if (
      saving(text) &&
      request &&
      (/只预览|仅预览|只读|仅查看|只查看|不落库|禁止写入|不要写入/.test(
        request,
      ) ||
        /(?:不要|暂不|无需|不必|禁止)(?:保存|提交)/.test(request) ||
        (/上传/.test(text) && /(?:不要|暂不|无需|不必|禁止)上传/.test(request)))
    ) {
      throw new Error(
        '当前任务未授权保存或上传，请保持预览；如需写入请明确调整任务',
      );
    }
  };
  update();
  return {
    assert,
    amend(value) {
      request = value;
      invalidate();
    },
    automatic(resource, text) {
      if (!live()) return false;
      assert(resource, text);
      if (
        saving(text) &&
        request !== undefined &&
        !/保存|上传|提交|写入/.test(request)
      )
        return false;
      return (
        (override ?? options.global()) &&
        ordinaryAgentConfirmation(resource, text)
      );
    },
    grant() {
      if (live()) {
        override = true;
        update();
      }
    },
    onInvalidated(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    revoke() {
      invalidate();
      override = false;
      update();
    },
    finish() {
      options.signal.removeEventListener('abort', stop);
      stop();
    },
  };
}
