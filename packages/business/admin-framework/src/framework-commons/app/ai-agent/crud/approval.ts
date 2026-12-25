import { recordAgentManualDelete } from '../../../agent-operation-policy';
import { h } from 'vue';
import { Modal } from 'ant-design-vue';

export interface PageWrite {
  action: 'save' | 'export' | 'delete' | 'batchEdit' | 'batchDelete';
  row?: number;
  values?: string;
}
export interface SubmitGuard {
  savedId?: string;
  onFailure?: (error:unknown) => void;
  verify: (payload: Record<string, unknown>) => void;
  attempted: boolean;
}

// 只用于普通资料的标准单记录服务。专用权限、流程和高风险操作必须走原技能。
export function ordinaryResource(resource: string) {
  return !/user|role|permission|tenant|org|acl|scope|workflow|payment|pay|account|fund|settlement|order|invoice|contract|cert|domain|plugin|setting|schema|config|dataSource|script|codeGen|task|log|auth|security|secret|clientApp|menu|service|token|password|密钥|凭证|审批|支付|资金|权限|账户|配置|脚本|用户|租户/i.test(
    resource,
  );
}

function ask(
  title: string,
  lines: string[],
  deleting: boolean,
  guard: () => void,
) {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    function finish(answer: boolean) {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      resolve(answer);
    }
    const deadline = Date.now() + 180000;
    const timer = setInterval(() => {
      if (Date.now() >= deadline) {
        finish(false);
        dialog.destroy();
        return;
      }
      try {
        guard();
      } catch {
        finish(false);
        dialog.destroy();
      }
    }, 250);
    const dialog = Modal.confirm({
      title,
      zIndex: 2200,
      width: 'min(38rem, 94vw)',
      maskClosable: false,
      okText: deleting ? '确认删除' : '仅确认本次任务',
      okType: deleting ? 'danger' : 'primary',
      cancelText: '取消',
      content: h(
        'div',
        {
          style: {
            maxHeight: '50vh',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          },
        },
        lines.map((line) => h('p', line)),
      ),
      onOk: () => finish(Date.now() < deadline),
      onCancel: () => finish(false),
      afterClose: () => finish(false),
    });
  });
}

// 清单和授权只存在于此调用的栈内，模型不接收凭证或预览内容。
export async function runApprovedTask(options: {
  title: string;
  automatic?: () => boolean;
  previews: string[];
  deletion?: { text?: string };
  guard: () => void;
  apply: (index: number, attempt: SubmitGuard) => Promise<boolean>;
}) {
  const { previews, guard, deletion } = options;
  const total = previews.length;
  if (!total || total > 20) throw new Error('请选择当前页的 1 至 20 条记录');
  guard();
  const lines = [
    ...previews,
    '只授权本次清单。逐条执行，遇错即停，已成功项不会自动回滚。',
  ];
  if (!(options.automatic?.() && !deletion) && !(await ask(options.title, lines, false, guard)))
    return '已取消或授权失效，没有提交。';
  guard();
  if (deletion) recordAgentManualDelete('delete');
  if (
    deletion &&
    !(await ask(
      total === 1
        ? '确认删除当前记录吗？'
        : '确认删除这 ' + total + ' 条记录吗？',
      [deletion.text || '请再次核对删除对象。', ...previews],
      true,
      guard,
    ))
  )
    return '已取消删除或授权失效，没有提交。';
  let done = 0;
  while (done < total) {
    const attempt: SubmitGuard = { attempted: false, verify: guard };
    try {
      guard();
      if (!(await options.apply(done, attempt))) throw new Error('提交未完成');
      done++;
    } catch {
      return (
        '已完成 ' +
        done +
        ' 条。第 ' +
        (done + 1) +
        ' 条' +
        (attempt.attempted
          ? '结果不确定，请核对原页面，禁止直接重试'
          : '未提交或校验失败') +
        '。未处理 ' +
        (total - done - 1) +
        ' 条。'
      );
    }
  }
  return '本次任务已完成 ' + done + ' 条，授权已结束。';
}
