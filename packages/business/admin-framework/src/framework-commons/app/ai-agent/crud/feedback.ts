// 只从当前提交的已授权字段中定位错误。响应原文、请求值和异常栈不进入模型。
export interface FieldIssue {
  reason: string;
  field?: string;
  rejected: boolean;
}

export function submissionIssue(
  error: unknown,
  submitted: ReadonlyArray<{ key: string; label: string }>,
): FieldIssue {
  const response = (
    error as { response?: { data?: Record<string, unknown>; status?: number } }
  )?.response;
  const body = response?.data;
  const text = [body?.msg, body?.detailMsg]
    .filter((v) => typeof v === 'string')
    .join(' ');
  const code = Number(body?.code ?? body?.status);
  const denied =
    body?.errorType === 'AuthorizationError' ||
    (code >= 20000 && code < 30000) ||
    [401, 403].includes(response?.status ?? 0);
  if (denied)
    return {
      reason: '当前身份或权限不足，请核对登录状态和操作权限',
      rejected: false,
    };
  const reason = /已存在|重复|唯一约束/.test(text)
    ? '存在重复值'
    : /必填|不能为空|不得为空|缺失/.test(text)
      ? '缺少必填值'
      : /格式|长度|不合法|无效|校验失败/.test(text)
        ? '格式或取值不符合要求'
        : /版本冲突|已被修改/.test(text)
          ? '记录版本已变化'
          : '';
  const fields = submitted.filter((f) =>
    [f.key, f.label].some((name) => name && text.includes(name)),
  );
  // 未知错误、超时、部分成功以及仅有 HTTP 状态均不能证明未写入。
  const rejected =
    !!reason &&
    (body?.errorType === 'BizError' || (code >= 10000 && code < 20000)) &&
    body?.successful !== true &&
    body?.data == null &&
    !/部分|已保存|已创建|已写入|成功|超时|异常/.test(text);
  return {
    reason: reason || '未取得明确的保存结果',
    rejected,
    field: fields.length === 1 ? fields[0]?.key : undefined,
  };
}

export function explicitCorrection(request: string, label: string) {
  // 只接受用户明确标出的单值，拒绝多个候选、推测、否定或改写指令。
  if (
    !label ||
    request.split(label).length !== 2 ||
    /不要|不应|或者|不是|别用|不要用/.test(request)
  )
    return;
  const tail = request.slice(request.indexOf(label) + label.length);
  return tail
    .match(
      /^\s*(?:为|是|=|：|:)\s*(?:「([^」]{1,120})」|“([^”]{1,120})”|([\p{L}\d_.@-]{1,120}))(?=\s*(?:$|[，,。；;]))/u,
    )
    ?.slice(1)
    .find(Boolean);
}

export class PageSubmissionStopped extends Error {
  constructor(
    message: string,
    readonly uncertain = false,
  ) {
    super(message);
  }
}
