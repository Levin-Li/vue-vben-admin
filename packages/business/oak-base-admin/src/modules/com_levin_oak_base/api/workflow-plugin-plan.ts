/** 仅允许工作流投递服务登记的用户渠道，不传递收件人、URL 或插件密钥。 */
export type DeliveryPlugin = 'Email' | 'Sms';
export type SmsPlugin = 'Sms4J' | 'Wlwx';
export interface WorkflowPluginPlan {
  channels: DeliveryPlugin[];
  retries: number;
  onFailure: 'Continue' | 'Stop';
  smsProviders?: SmsPlugin[];
}
export function isDeliveryPlugin(channel: unknown): channel is DeliveryPlugin {
  return channel === 'Email' || channel === 'Sms';
}

export function checkedPluginPlan(
  channel: string,
  plan: WorkflowPluginPlan,
): WorkflowPluginPlan {
  const { channels, retries, onFailure, smsProviders } = plan;
  if (
    !Array.isArray(channels) ||
    channels.length < 1 ||
    channels.length > 2 ||
    !channels.every(isDeliveryPlugin) ||
    channels[0] !== channel ||
    new Set(channels).size !== channels.length
  ) {
    throw new Error('通知顺序应从所选渠道开始，邮件、短信各最多执行一次');
  }
  if (!Number.isInteger(retries) || retries < 0 || retries > 2)
    throw new Error('重试次数须为 0 至 2 的整数');
  if (onFailure !== 'Stop' && onFailure !== 'Continue')
    throw new Error('请选择失败处理方式');
  const result: WorkflowPluginPlan = {
    channels: [...channels],
    retries,
    onFailure,
  };
  if (
    smsProviders !== undefined &&
    (!Array.isArray(smsProviders) || smsProviders.length > 0)
  ) {
    if (
      !channels.includes('Sms') ||
      !Array.isArray(smsProviders) ||
      !smsProviders.length ||
      smsProviders.length > 2 ||
      !smsProviders.every((p) => p === 'Sms4J' || p === 'Wlwx') ||
      new Set(smsProviders).size !== smsProviders.length
    )
      throw new Error('请选择有效且不重复的短信插件');
    if (smsProviders.length > 1 && retries < 1)
      throw new Error('配置备用短信插件至少需要一次重试');
    result.smsProviders = [...smsProviders];
  }
  return result;
}

export const providerOrders = [
  { label: '按已注册插件顺序', value: 'default' },
  { label: '仅 Wlwx', value: 'Wlwx' },
  { label: '仅 Sms4J', value: 'Sms4J' },
  { label: 'Wlwx → Sms4J', value: 'Wlwx,Sms4J' },
  { label: 'Sms4J → Wlwx', value: 'Sms4J,Wlwx' },
];
export function smsOrder(value: string) {
  if (!providerOrders.some((o) => o.value === value))
    throw new Error('未知短信插件');
  return value === 'default' ? undefined : (value.split(',') as SmsPlugin[]);
}

export function planSummary(plan: WorkflowPluginPlan) {
  const order = plan.channels
    .map((c) => (c === 'Email' ? '邮件' : '短信'))
    .join(' → ');
  const providers = plan.channels.includes('Sms')
    ? '，短信' + (plan.smsProviders?.join(' → ') || '按已注册插件顺序')
    : '';
  return (
    order +
    providers +
    '，最多重试 ' +
    plan.retries +
    ' 次，明确失败后' +
    (plan.onFailure === 'Continue' ? '继续' : '停止') +
    '，结果未知时暂停核验'
  );
}
