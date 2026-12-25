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
    update();
  };
  options.signal.addEventListener('abort', stop, { once: true });
  const saving = (text: string) => /^(?:保存|提交|上传|save\b)/i.test(text);
  const assert = (resource: string, text: string) => {
    if (!live()) throw new Error('本任务授权已失效，请重新发起任务');
    assertAgentResource(resource);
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
    revoke() {
      override = false;
      update();
    },
    finish() {
      options.signal.removeEventListener('abort', stop);
      stop();
    },
  };
}
