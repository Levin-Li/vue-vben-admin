import { h } from 'vue';

import { message, Modal, Tag } from 'ant-design-vue';

const states = {
  FAILED: ['失败', 'error'],
  PASSED: ['通过', 'success'],
  PENDING: ['待确认', 'warning'],
  SKIPPED: ['未执行', 'default'],
  UNSUPPORTED: ['不适用', 'default'],
} as const;

export interface OperationReport {
  domain?: string;
  message?: string;
  steps?: { detail: string; name: string; state: keyof typeof states }[];
  success?: boolean;
}

export function showOperationResult(
  action: string,
  domain: string,
  successText: string,
  result: OperationReport,
) {
  const steps = Array.isArray(result?.steps) ? result.steps : [];
  if (
    result?.success &&
    steps.some((s) => s.state === 'PASSED') &&
    steps.every((s) => s.state === 'PASSED' || s.state === 'UNSUPPORTED')
  ) {
    message.success(successText);
    return;
  }
  const rows = steps.length
    ? steps
    : [
        {
          name: '获取检查结果',
          state: 'FAILED' as const,
          detail: '未收到完整步骤，请核对连接、操作权限和服务端版本。',
        },
      ];
  const summary = result?.message || '请按下列结果处理后重试。';
  Modal.warning({
    title: action + '未完成',
    width: 'min(38rem, 94vw)',
    okText: '确认',
    closable: false,
    keyboard: false,
    maskClosable: false,
    content: h('div', { style: { overflowWrap: 'anywhere' } }, [
      h('strong', result?.domain || domain),
      h('p', { style: { margin: '0.5rem 0' } }, summary),
      h(
        'ol',
        {
          style: {
            listStyle: 'none',
            maxHeight: '52vh',
            overflowY: 'auto',
            padding: 0,
            margin: 0,
          },
        },
        rows.map((step, i) => {
          const [label, color] = states[step.state] || states.FAILED;
          return h(
            'li',
            {
              style: {
                padding: '0.55rem 0',
                borderTop: '1px solid var(--ant-color-border-secondary)',
              },
            },
            [
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    gap: '1rem',
                    justifyContent: 'space-between',
                  },
                },
                [
                  h('strong', i + 1 + '. ' + step.name),
                  h(
                    Tag,
                    { color, style: { flexShrink: 0, marginInlineEnd: 0 } },
                    () => label,
                  ),
                ],
              ),
              h('div', { style: { marginTop: '0.2rem' } }, step.detail),
            ],
          );
        }),
      ),
    ]),
  });
}
