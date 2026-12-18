// 只在明确停用时提示。取消必须阻止提交，不能把停用视为授权自动转交。
export async function confirmDisableReview(
  input: Record<string, unknown>,
  ask: () => Promise<boolean>,
) {
  return input.enable !== false || ask();
}

export async function askBeforeDisabling() {
  const { Modal } = await import('ant-design-vue');
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      width: '26rem',
      title: '停用前，请确认待办已安排好',
      content:
        '停用后，这名员工将不能继续审批。请先核对未办事项和接手人。停用不会自动转交所有待办。',
      okText: '确认停用',
      cancelText: '先不停用',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}
