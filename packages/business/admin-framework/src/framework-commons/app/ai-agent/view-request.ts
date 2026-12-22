// 模型只能选择用户原话明确要求的操作，不能补出字段、行号或输入内容。
export interface ViewRequest {
  kind:
    | 'collapse'
    | 'expand'
    | 'tab'
    | 'query'
    | 'detail'
    | 'page'
    | 'input'
    | 'select'
    | 'treeExpand'
    | 'treeCollapse'
    | 'treeSelect'
    | 'dialog'
    | 'sort';
  label: string;
  row?: number;
  value?: string;
}
const unsafe =
  /保存|删除|提交|撤销|确认|审批|发布|付款|授权|登录|密码|凭据|密钥|令牌|证书|脚本|调试|执行|导出|上传|下载|重置|发送|跳转|退出|不要|禁止|签署|支付|退款|收款|转账|权限|启用|停用|开通|禁用|凭证|验证码|手机|邮箱|身份证|银行|签名|私钥|口令|敏感|绑定|submit|delete|password|secret|token|credential|api.?key|cookie|script|auth|payment|upload|download|sign|session|private|https?:|@|\d{11}/i;
const valid = (v: string) =>
  /^[\p{L}\d （）()_.-]{1,48}$/u.test(v) && !unsafe.test(v) && !!v.trim();

export function viewRequest(text: string): ViewRequest | undefined {
  const s = text
    .trim()
    .replace(/^(?:请帮我|帮我|请)?(?:在当前页(?:面)?|把当前页(?:面)?)?/, '')
    .replace(/[。！!]$/, '')
    .trim();
  if (
    !s ||
    s.length > 110 ||
    unsafe.test(s) ||
    /并且|然后|[,，。;；\n]/.test(s)
  )
    return;
  const command = s
    .replace(/^(?:点击|点一下|按下|单击|点开|操作|翻到|翻至)/, '')
    .replace(/(?:按钮|控件)$/, '')
    .replace(/^[「“【"]|[」”】"]$/g, '')
    .trim();
  if (/^(?:刷新|刷新列表|重新加载|查询|搜索|筛选|查找|重新查询)$/.test(command))
    return { kind: 'query', label: command };
  if (/^(?:下一页|上一页|首页|第[1-9]\d{0,2}页)$/.test(command))
    return { kind: 'page', label: command };
  const detail =
    /^(?:查看|打开)?(?:第\s*([1-9]\d?)\s*行的?)?(?:查看)?(详情|明细|详细信息|帮助|使用说明|预览)$/.exec(
      command,
    );
  if (detail)
    return {
      kind: detail[1] ? 'detail' : 'dialog',
      label: detail[2]!,
      ...(detail[1] ? { row: Number(detail[1]) } : {}),
    };
  const tree =
    /^(展开|收起|选择|选中)(?:树节点|树中的|树上(?:的)?节点)[「“【"]?(.+?)[」”】"]?$/.exec(
      s,
    );
  if (tree && valid(tree[2]!))
    return {
      kind:
        tree[1] === '展开'
          ? 'treeExpand'
          : tree[1] === '收起'
            ? 'treeCollapse'
            : 'treeSelect',
      label: tree[2]!.trim(),
    };
  const sort = /^按(.+?)(升序|降序)(?:排列|排序)?$/.exec(s);
  if (sort && valid(sort[1]!))
    return { kind: 'sort', label: sort[1]!.trim(), value: sort[2] };
  const field =
    /^(?:在|把|将)?[「“【"]?(.+?)[」”】"]?(?:中|里|框中)?(填写|输入|填入|选择为|选择|选为|切换为|设置为)\s*[「“【"]?(.+?)[」”】"]?$/.exec(
      s,
    );
  if (field && valid(field[1]!) && valid(field[3]!))
    return {
      kind: /选|设置|切换/.test(field[2]!) ? 'select' : 'input',
      label: field[1]!.trim(),
      value: field[3]!.trim(),
    };
  const match =
    /^(切换到|切到|切换至|展开|收起)(?:当前页(?:面)?的?)?[「“《【"]?(.+?)[」”》】"]?(?:的)?(选项卡|页签|标签页|面板|分组|部分|栏目)?$/.exec(
      s,
    );
  if (!match || !valid(match[2]!)) return;
  const label = match[2]!.trim();
  if (match[1]!.startsWith('切')) {
    if (match[3] && !['标签页', '页签', '选项卡'].includes(match[3])) return;
    return { kind: 'tab', label };
  }
  return { kind: match[1] === '展开' ? 'expand' : 'collapse', label };
}

export function viewSteps(text: string) {
  const parts = text.trim().split(/(?:[，,；;]\s*(?:然后|再|接着)?|然后|接着)/);
  if (parts.length > 4) return;
  const actions = parts.map(viewRequest);
  if (
    actions.some((a) => !a) ||
    new Set(actions.map((a) => JSON.stringify(a))).size !== actions.length
  )
    return;
  return actions as ViewRequest[];
}
