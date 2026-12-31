// 诊断只接受有限事件码、枚举和数字。未知工具只记为 other，不记业务名、参数或正文。
const labels = {
  started: '开始',
  stop_requested: '收到停止',
  aborted: '已取消',
  settled: '本轮结束',
  late_result: '丢弃迟到结果',
  invalid_json: '参数 JSON 无效',
  invalid_arguments: '参数不合约束',
  context_required: '缺少入口上下文',
  menu_unavailable: '菜单缺失或不唯一',
  invalid_route: '不支持的站内入口',
  menu_not_ready: '菜单未就绪',
  menu_changed: '菜单已变化',
  navigation_failed: '菜单选择失败',
  navigation_unverified: '未核实到达',
  refresh_failed: '目录刷新失败',
  page_not_ready: '页面仍在加载',
  stale_target: '引用失效',
  control_rejected: '控件未完成',
  denied: '权限拒绝',
  unknown_write: '写入待复核',
  repeated: '重复失败',
  branch_paused: '暂停重复动作',
  no_progress: '未取得进展',
  advanced: '新证据',
  compressed: '已压缩',
  over_limit: '请求超限',
  context_limit: '供应商上下文超限',
  reserve: '为下一次回执预留空间',
  handoff: '切换模型会话',
  intercepted: '已拦截重复输入',
  response_over_limit: '响应超限',
  interrupted: '连接中断',
  timeout: '请求超时',
  recovering: '恢复前核对',
  exhausted: '恢复已用尽',
  refused: '服务拒绝',
  unavailable: '工具不可用',
  dispatched: '已派发',
  tool_failed: '工具未完成',
  transport_abort: '传输取消',
} as const;
const names = [
  'discover',
  'execute',
  'plan',
  'observe',
  'context',
  'navigate',
  'lookup',
  'lookup_many',
  'act',
  'batch',
  'structured_input',
  'local_operations',
  'verify',
  'progress',
  'show_plan',
  'other',
] as const;
export type DiagnosticSample = {
  kind: 'diagnostic';
  stage:
    | 'lifecycle'
    | 'protocol'
    | 'validation'
    | 'target'
    | 'control'
    | 'permission'
    | 'write'
    | 'progress'
    | 'budget'
    | 'transport'
    | 'recovery';
  code: keyof typeof labels;
  at?: number;
  generation?: number;
  tool?: (typeof names)[number];
  attempt?: number;
  executed?: boolean;
  beforeBytes?: number;
  afterBytes?: number;
  shape?: 'invalid' | 'object' | 'array' | 'scalar';
};
export function diagnosticTool(name: string): DiagnosticSample['tool'] {
  return names.find((n) => n === name) ?? 'other';
}
export function formatDiagnostic(sample: DiagnosticSample) {
  const n = (v?: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const shapes = {
    object: '对象',
    array: '数组',
    scalar: '单值',
    invalid: '无法解析',
  };
  return [
    n(sample.generation) ? '任务 ' + sample.generation : '',
    n(sample.at) ? Math.round(sample.at!) + 'ms' : '',
    diagnosticTool(sample.tool ?? '') !== 'other' ? sample.tool : '',
    Object.hasOwn(labels, sample.code) ? labels[sample.code] : '执行事件',
    sample.shape && Object.hasOwn(shapes, sample.shape)
      ? shapes[sample.shape]
      : '',
    n(sample.attempt) ? '第' + sample.attempt + '次' : '',
    n(sample.beforeBytes) && n(sample.afterBytes)
      ? sample.beforeBytes + ' → ' + sample.afterBytes + ' B'
      : '',
    sample.executed === false
      ? '未执行'
      : sample.executed === true
        ? '已执行'
        : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
