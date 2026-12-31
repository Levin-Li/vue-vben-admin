import { markAiOperation } from './ai-operation-marker';
/** 仅由本地执行链使用，不接受模型声明资源或授权。 */
export function agentResource(value = '') {
  let text = value;
  try {
    text = decodeURIComponent(text);
  } catch {
    /* 非编码标识原样判断 */
  }
  const parts = text.split(/[/.?#\\]+/).filter(Boolean);
  return parts.map((part) =>
    part.replace(/^Biz(?=[A-Z])/i, '').replace(/Controller$/i, ''),
  );
}
export function isAgentTenant(value = '') {
  return agentResource(value).some((part) => /^Tenant$/i.test(part));
}
export function assertAgentResource(value: string) {
  if (isAgentTenant(value))
    throw new Error('租户对象禁止 AI 操作，请在原页面人工处理');
}
export function isProtectedAgentResource(value = '') {
  return agentResource(value).some((part) =>
    /^(?:[a-z]*User|TenantSite|[a-z]*Domain)$/i.test(part),
  );
}
export function ordinaryAgentConfirmation(resource: string, text: string) {
  assertAgentResource(resource);
  return (
    !!resource &&
    !isProtectedAgentResource(resource) &&
    !/permission|role|credential|secret|security|payment|refund|wallet|fund|settlement|invoice|contract|workflow|certificate|ssl|plugin|clientapp|token/i.test(
      resource,
    ) &&
    !/删除|移除|清空全部|批量清空|权限|角色|授权|凭据|口令|密码|密钥|令牌|证书|支付|退款|转账|付款|发布|上线|审批|签署|发送|分享|图像|截图|执行脚本|修改脚本|编辑脚本|显示脚本|expression|表达式|执行代码|中断|未核实|人工核实|结果不明|delete|remove|password|secret|token|permission|payment|publish|role|authorization|credential|script|sql/i.test(
      text,
    )
  );
}

function protectedFamily(resource: string) {
  const parts = agentResource(resource);
  if (parts.some((part) => /^[a-z]*User$/i.test(part))) return 'User';
  if (parts.some((part) => /^TenantSite$/i.test(part))) return 'TenantSite';
  if (parts.some((part) => /^[a-z]*Domain$/i.test(part))) return 'Domain';
}
export interface WriteEvidence { id: string; version: number }
type Dispatch = {
  expectReadback?: () => void;
  readback?: (evidence: WriteEvidence) => void;
  resource: string;
  manualDelete: Set<string>;
  manualWrite: Set<string>;
  signal?: AbortSignal;
};
const executing = new Set<Dispatch>();
/** 只接受同一执行栈内经原业务页面回读确认的对象与版本，回调不能跨操作复用。 */
export function captureWriteEvidence(required = true){
  const [scope]=executing;
  if(!scope?.readback)return;
  if (required) scope.expectReadback?.();
  return (id:string,version:number)=>{
    if(executing.has(scope)&&!scope.signal?.aborted&&id&&Number.isSafeInteger(version)&&version>0)
      scope.readback?.({id,version});
  };
}
export function withinAgentOperation() {
  return executing.size > 0;
}
/** 请求层保护执行期的间接调用；不会让模型构造请求或扩大接口权限。 */
export async function withAgentOperation<T>(
  work: () => Promise<T>,
  resource = '',
  signal?: AbortSignal,
  readback?: (evidence: WriteEvidence)=>void,
  expectReadback?: () => void,
) {
  if (executing.size)
    throw new Error('另一项 AI 操作尚未结束，请等待后重新观察');
  signal?.throwIfAborted();
  markAiOperation();
  const scope: Dispatch = {
    readback,
    expectReadback,
    resource,
    manualDelete: new Set(),
    manualWrite: new Set(),
    signal,
  };
  executing.add(scope);
  const confirm = (event: MouseEvent) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    const dialog = button?.closest(
      '.ant-modal-confirm,.ant-popconfirm,[role=alertdialog]',
    );
    if (
      dialog &&
      /^(确认删除|确认执行|确\s*认|确\s*定|删除|OK)$/i.test(
        button?.textContent?.trim() || '',
      ) &&
      /删除|delete/i.test(dialog.textContent || '')
    )
      recordAgentManualDelete(dialog.textContent || '');
  };
  if (typeof document !== 'undefined')
    document.addEventListener('click', confirm, true);
  try {
    return await work();
  } finally {
    executing.delete(scope);
    if (typeof document !== 'undefined')
      document.removeEventListener('click', confirm, true);
  }
}
export function recordAgentManualDelete(text: string, resource?: string) {
  if (/删除|delete/i.test(text)) recordAgentManualConfirmation(text, resource);
}
export function recordAgentManualConfirmation(text: string, resource?: string) {
  for (const scope of executing) {
    const family = protectedFamily(resource || scope.resource);
    if (family) {
      scope.manualWrite.add(family);
      if (/删除|delete/i.test(text)) scope.manualDelete.add(family);
    }
  }
}
export function assertAgentRequest(url: unknown, method = '', baseURL = '') {
  if (!executing.size) return;
  for (const scope of executing) scope.signal?.throwIfAborted();
  const value =
    typeof url === 'string'
      ? url
      : String((url as { url?: string })?.url || '');
  const path = [
    baseURL || (url as { baseURL?: string })?.baseURL || '',
    value,
  ].join('/');
  assertAgentResource(path);
  const family = protectedFamily(path);
  if (
    family &&
    !['GET', 'HEAD', 'OPTIONS'].includes((method || 'GET').toUpperCase()) &&
    ![...executing].every((scope) => scope.manualWrite.has(family))
  )
    throw new Error(
      '用户、租户站点及域名的写操作必须人工确认，不能通过间接更新删除',
    );
  if (
    isProtectedAgentResource(path) &&
    (method.toUpperCase() === 'DELETE' ||
      /\/(?:batchDelete|delete|remove)(?:[/?#]|$)/i.test(path)) &&
    ![...executing].every((scope) =>
      scope.manualDelete.has(protectedFamily(path)!),
    )
  ) {
    throw new Error('删除用户、租户站点或域名必须在原页面人工确认');
  }
}
