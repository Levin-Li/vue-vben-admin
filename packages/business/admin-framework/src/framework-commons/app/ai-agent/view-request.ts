// 只接收明确的单个界面动作。不能使用模型提议的标签来扩大原始请求。
export interface ViewRequest {
  kind: 'collapse' | 'expand' | 'tab';
  label: string;
}

export function viewRequest(text: string): ViewRequest | undefined {
  const match =
    /^(?:请|帮我|请帮我)?(?:在当前页(?:面)?|把当前页(?:面)?)?(切换到|切到|切换至|展开|收起)(?:当前页(?:面)?的?)?[「“《【"]?([\p{L}\d （）()_-]{1,40}?)[」”》】"]?(?:的)?(选项卡|页签|标签页|面板|分组|部分|栏目)?[。！!]?$/u.exec(
      text.trim(),
    );
  if (!match) return;
  const [, verb, raw, suffix] = match;
  const label = raw!.trim();
  if (
    !label ||
    /保存|删除|提交|撤销|确认|审批|发布|付款|授权|登录|密码|凭据|密钥|令牌|脚本|调试|执行|导出|上传|下载|重置|发送|跳转|退出|并且|然后|不要|禁止|submit|delete|password|secret|token/i.test(
      label,
    )
  )
    return;
  if (verb!.startsWith('切')) {
    if (suffix && !['标签页', '页签', '选项卡'].includes(suffix)) return;
    return { kind: 'tab', label };
  }
  return { kind: verb === '展开' ? 'expand' : 'collapse', label };
}
