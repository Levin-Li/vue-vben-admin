import { describe, expect, it, vi } from 'vitest';

import { pluginApprovalOptions } from '../plugin-approval';

const fixture = vi.hoisted(() => ({
  modal: vi.fn(),
  info: vi.fn(),
  create: vi.fn(),
  start: vi.fn(),
}));
vi.mock('ant-design-vue', () => ({
  Input: 'input',
  Modal: { confirm: fixture.modal, info: fixture.info },
}));
vi.mock('../workflow-request-service', () => ({
  workflowRequestService: { create: fixture.create },
}));
vi.mock('../workflow-runtime-service', () => ({
  workflowRuntimeService: { start: fixture.start },
}));

const preview = async () => ({
  purposeKey: 'review',
  tenantId: 'a',
  title: '启用 plugin / digest',
});

describe('插件配置审批', () => {
  it('未配置审批时保留原始请求选项', async () => {
    const options = { timeout: 500 };
    expect(
      await pluginApprovalOptions(
        async () => ({ purposeKey: '', tenantId: '', title: '' }),
        options,
      ),
    ).toBe(options);
    expect(fixture.modal).not.toHaveBeenCalled();
  });
  it('取消不发起也不保存', async () => {
    fixture.modal.mockImplementationOnce(({ onCancel }) => onCancel());
    await expect(pluginApprovalOptions(preview)).rejects.toThrow('已取消');
    expect(fixture.create).not.toHaveBeenCalled();
  });
  it('只将脱敏标题发起审批并中止写入', async () => {
    fixture.modal.mockImplementationOnce(({ onOk }) => onOk());
    fixture.create.mockResolvedValueOnce('req-1');
    await expect(pluginApprovalOptions(preview)).rejects.toThrow('等待审批');
    expect(fixture.create).toHaveBeenCalledWith({
      amount: 0,
      title: '启用 plugin / digest',
      category: 'plugin-change',
      documentsComplete: true,
    });
    expect(fixture.start).toHaveBeenCalledWith({
      purposeKey: 'review',
      businessId: 'req-1',
      idempotencyKey: 'plugin-change:req-1',
      businessType: 'workflow-request',
    });
  });
  it('再次提交时携带批准编号并保留现有请求头', async () => {
    fixture.modal.mockImplementationOnce(({ content, onOk }) => {
      content().children.at(-1).props['onUpdate:value']('req-2');
      onOk();
    });
    expect(
      await pluginApprovalOptions(preview, { headers: { foo: 'ok' } }),
    ).toEqual({
      headers: { foo: 'ok', 'X-Oak-Plugin-Approval': 'req-2' },
    });
  });
});
