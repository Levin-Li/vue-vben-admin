import type { AgentMessage } from './chat';

export const reportRoot = 'com.levin.oak.base.report.';
export const reportCatalog = reportRoot + 'catalog';
export const reportCreate = reportRoot + 'create';

const newReport = (text: string) =>
  /(?:做|建|制作|创建|生成|配置|设计|新增).{0,90}报表|报表.{0,20}(?:做一|创建|生成|设计)/.test(
    text,
  ) &&
  !/怎么|如何|教程|示例|不要|取消|不用|不需要|修改现有|编辑已有/.test(text);

// 仅恢复最近一个用户提出的报表目标。普通追问不能重放确认、写入或历史参数。
export function reportGoal(history: AgentMessage[], text: string) {
  if (newReport(text)) return text;
  if (
    !/^(?:是的?|好的?|继续|接着做|重新生成|重试|请继续)[。！!]*$/.test(
      text.trim(),
    )
  )
    return '';
  for (const item of history.slice(-12, -1).reverse()) {
    if (item.role === 'Assistant') {
      if (/已保存并核验|已取消|输入“确认”/.test(item.content)) break;
      continue;
    }
    if (newReport(item.content)) return item.content;
    if (!/^(?:是的?|好的?|继续|请继续|重试)[。！!]*$/.test(item.content.trim()))
      break;
  }
  return '';
}

export function needsEvidence(text: string) {
  return (
    /多少|几个|几条|几人|几笔|总计|总数|数量|金额|统计|人数|合计|收入|排名|增长|占比|利润/.test(
      text,
    ) && !/如何|怎么|是什么|解释|示例/.test(text)
  );
}

export const protocolInText = (text: string) =>
  /["']type["']\s*:\s*["'](?:skill_call|skill_schema|plan|questions|page_view)["']|["']tool_calls["']\s*:/.test(
    text,
  );

export function reportFailure(skill: string, error: unknown) {
  const phase = skill === reportCatalog ? '查询报表目录' : '准备报表预览';
  const value = error as {
    status?: number;
    response?: { status?: number };
    code?: string;
  };
  const status = value?.response?.status ?? value?.status;
  const message = error instanceof Error ? error.message : '';
  if (message === '请先选择报表所属组织')
    return '请先在管理端选择有权限的报表所属组织，再重新生成预览。尚未保存报表。';
  const reason =
    status === -1
      ? '请求未取得有效 HTTP 状态，请核对网络、会话和业务接口返回'
      : message === '未启用报表写入'
        ? '当前范围未启用报表写入，请联系管理员'
        : message === '操作范围已变化'
          ? '当前操作范围已变化，请重新查询'
          : message === '无法打开报表设计预览'
            ? '设计器未就绪，请检查报表菜单与路由'
            : status === 401
              ? '登录已失效，请重新登录'
              : status === 403
                ? '当前账号缺少权限，请核对报表查询及数据范围'
                : status === 404
                  ? '未找到接口，请核对前后端版本及路由'
                  : status === 429
                    ? '请求频率受限，请稍后重试'
                    : status && status >= 500
                      ? '报表服务异常，请核对服务端日志'
                      : value?.code === 'ECONNABORTED' ||
                          value?.code === 'ETIMEDOUT'
                        ? '接口超时，请检查服务可用性'
                        : status === 400
                          ? '参数无效，请核对数据源、字段和统计口径'
                          : '未取得有效结果，请核对报表入口和数据源后重试';
  return (
    phase +
    '失败' +
    (status && Number.isInteger(status) && status >= 100 && status <= 599
      ? '（HTTP ' + status + '）'
      : '') +
    '。' +
    reason +
    '。尚未保存报表。'
  );
}

// 摘要目录会截短说明。仅在当前任务提供已授权技能的受信参数规范，业务字段仍来自只读结果。
export function reportInstructions(offered: Set<string>) {
  if (!offered.has(reportCatalog)) return '没有报表目录权限，不能制作报表。';
  const hints = [
    '制作报表先用 ' +
      reportCatalog +
      ' 查询授权来源。统计用 section=statistics，keyword 只填对象名称，例如用户。复杂设计先查询 schema、operations 或字段。',
  ];
  if (offered.has(reportCreate)) {
    const charts = [
      {
        source: 'SOURCE_ID',
        title: '对象总数',
        fields: 'id:COUNT',
        chart: 'METRIC',
        width: 12,
      },
      {
        source: 'SOURCE_ID',
        title: '每日新增',
        fields: 'createTime:NONE:DAY:ASC,id:COUNT',
        chart: 'LINE',
        width: 12,
        dateField: 'createTime',
        recentDays: 30,
      },
    ];
    hints.push(
      '仅在用户要求制作报表且已取得目录时调用 ' +
        reportCreate +
        ' 做设计预览，不能宣称已经保存。统计图表只传 name 和 charts。charts 必须为 JSON 数组字符串，每项必填 source、title、fields、chart。fields 是字符串，chart 仅 METRIC、LINE、BAR、PIE、TABLE。',
    );
    hints.push(
      '参数格式示例 ' +
        JSON.stringify({ name: '统计报表', charts: JSON.stringify(charts) }) +
        '。替换 SOURCE_ID、id、createTime 为当前授权目录中的实际来源、标识和日期字段，不得照抄示例。仅指定统计对象时先给当前可见范围的对象总数指标卡，不添加时间筛选。仅在明确要求趋势时添加折线，并采用用户指定的天数。用户明确要求状态分布且目录存在 state 时，加一张 chart=PIE，fields 用 state:NONE,id:COUNT。缺少必要口径用 questions 追问。',
    );
  }
  return hints.join('');
}
