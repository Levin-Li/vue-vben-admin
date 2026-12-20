import { h, ref } from 'vue';
import { Input, Modal } from 'ant-design-vue';

export interface PluginApprovalPreview {
  purposeKey: string;
  tenantId: string;
  title: string;
}

// 与请求层共享中止标记，取消或已送审时保留表单，不误报服务器故障。
function approvalError(message: string, stop = false) {
  return Object.assign(new Error(message), {
    __CANCEL__: stop,
    config: { errorMessageOverride: message },
  });
}

function askApproval(preview: PluginApprovalPreview) {
  return new Promise<string>((resolve, reject) => {
    const id = ref('');
    Modal.confirm({
      title: '插件变更需要审批',
      autoFocusButton: 'cancel',
      cancelText: '取消',
      okText: '继续',
      content: () =>
        h('div', { class: 'space-y-3 break-all' }, [
          h(
            'p',
            '审批租户 ' + preview.tenantId + '，用途 ' + preview.purposeKey,
          ),
          h('p', preview.title),
          h(
            'p',
            '留空发起新审批。已有批准结果时，填写申请编号以保存当前配置。审批不保存密钥，请保留原表单。',
          ),
          h(Input, {
            maxlength: 128,
            placeholder: '已批准的申请编号',
            'onUpdate:value': (value: string) => {
              id.value = value;
            },
          }),
        ]),
      onCancel: () => {
        reject(approvalError('已取消，未提交配置', true));
      },
      onOk: () => {
        resolve(id.value.trim());
      },
    });
  });
}

// 只传递服务端返回的审批摘要。配置内容留在原表单，未批准时中止原始写入。
export async function pluginApprovalOptions(
  loadPreview: () => Promise<PluginApprovalPreview>,
  options?: Record<string, any>,
) {
  const preview = await loadPreview();
  if (typeof preview?.purposeKey !== 'string')
    throw approvalError('无法读取插件审批策略');
  if (!preview.purposeKey) return options;
  const id = await askApproval(preview);
  if (id) {
    if (!/^[\w.-]{1,128}$/.test(id)) throw approvalError('审批申请编号无效');
    return {
      ...options,
      headers: { ...options?.headers, 'X-Oak-Plugin-Approval': id },
    };
  }
  const [{ workflowRequestService }, { workflowRuntimeService }] =
    await Promise.all([
      import('./workflow-request-service'),
      import('./workflow-runtime-service'),
    ]);
  const businessId = await workflowRequestService.create({
    amount: 0,
    category: 'plugin-change',
    documentsComplete: true,
    title: preview.title,
  });
  if (!businessId)
    throw approvalError('审批申请没有返回编号，请检查流程申请列表');
  try {
    await workflowRuntimeService.start({
      businessId,
      businessType: 'workflow-request',
      purposeKey: preview.purposeKey,
      idempotencyKey: 'plugin-change:' + businessId,
    });
  } catch {
    throw approvalError(
      '申请已创建，发起结果待核对。请在流程申请中核对编号 ' +
        businessId +
        '，不要重复提交',
    );
  }
  Modal.info({
    title: '已发起审批，尚未保存插件配置',
    content:
      '申请编号 ' + businessId + '。审批通过后再次保存相同配置并填写此编号。',
  });
  throw approvalError(
    '等待审批，尚未写入插件配置。申请编号 ' + businessId,
    true,
  );
}
