export type LocalStep = '接收回复' | '检查连接' | '等待确认' | '获取模型';
export interface LocalIssue {
  count: number;
  key: string;
  reason: string;
  step: LocalStep;
  time: string;
}

const reasons = new Map([
  ['busy', '本机 Codex 正在处理其他任务。'],
  [
    'capacity',
    '连接人数已满，请在连接助手中断开不用的网页或停用多余的访问码。',
  ],
  ['cli', '没有找到本机 Codex。'],
  ['insecure', '当前网页不支持安全连接，请联系管理员。'],
  ['limit', '内容过长，请缩短问题。'],
  ['login', '本机助手没有识别到 ChatGPT 登录。'],
  ['models', '暂时没有可用的模型。'],
  ['offline', '暂时连不上这台电脑上的 Codex。'],
  ['pair', '本次连接未获确认，或已过期。'],
  ['policy', '当前版本无法安全连接。'],
  ['protocol', '网页和本机服务的版本可能不匹配。'],
  ['quota', '当前账号的可用额度不足。'],
  ['timeout', '等待时间过长，暂时没有收到回复。'],
  ['tools', '本次操作超出允许范围，已停止。'],
  ['unknown', '连接未完成，请联系管理员。'],
]);

// 只记录固定分类，原始异常、确认码、聊天记录和身份信息不进入复制内容。
export function addLocalIssue(
  history: LocalIssue[],
  step: LocalStep,
  code: string,
  now = new Date(),
) {
  const key = reasons.has(code) ? code : 'unknown';
  const recent = history[0];
  const same = recent?.step === step && recent.key === key;
  return [
    {
      step,
      key,
      reason: reasons.get(key) ?? '连接未完成。',
      time: now.toISOString(),
      count: same ? recent.count + 1 : 1,
    },
    ...history.slice(same ? 1 : 0, same ? 5 : 4),
  ];
}

export function diagnosticText(
  history: LocalIssue[],
  origin: string,
  address = 'http://127.0.0.1:17653',
) {
  const site = new URL(origin).origin;
  const events = history.map((item) =>
    [item.time, item.step, item.reason, `连续 ${item.count} 次`].join(' · '),
  );
  return [
    '请修复这台电脑上的 Codex 连接服务。仅在当前授权工作目录操作，不修改业务数据。',
    `网页来源：${site}`,
    `连接地址：${new URL(address).origin}`,
    '最近的连接情况（新到旧，时间为 UTC）',
    ...events,
    '请检查本机服务是否在任务结束后仍运行，能否响应 /status，是否正确处理当前网站的 OPTIONS 和 POST。网页无法区分服务离线、网站限制和浏览器权限，请逐项核实。不要放开其他网站或关闭浏览器安全设置。',
    '请核对 codex login status 和官方 app-server 的 account/read 是否都使用当前 ChatGPT 登录。不要把 HOME 或 CODEX_HOME 指向空目录，不要读取或复制凭证。验证 model/list 和流式回复。不得自动同意配对。',
    '请在修复后保持服务运行，告诉我实际验证结果及还需人工完成的步骤。',
  ].join('\n');
}
