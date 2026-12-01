import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applicationToken,
  clearCompletedApplication,
} from '../../../utils/contract-application-token';

describe('合同申请标识', () => {
  beforeEach(() => sessionStorage.clear());

  it('重复输入复用申请号，修改内容或切换用户获取新申请号，成功后重新开始', async () => {
    const issue = vi
      .fn()
      .mockResolvedValueOnce('first')
      .mockResolvedValueOnce('second')
      .mockResolvedValueOnce('third')
      .mockResolvedValueOnce('fourth');
    const identity = { id: 'user', tenantId: 'tenant', orgId: 'org' };
    const values = { contractNo: 'C1', templateValues: { b: '2', a: '1' } };
    expect(await applicationToken(values, identity, issue)).toBe('first');
    expect(
      await applicationToken(
        { ...values, templateValues: { a: '1', b: '2' } },
        identity,
        issue,
      ),
    ).toBe('first');
    expect(
      await applicationToken({ ...values, contractNo: 'C2' }, identity, issue),
    ).toBe('second');
    expect(
      await applicationToken(values, { ...identity, id: 'other' }, issue),
    ).toBe('third');
    clearCompletedApplication('third');
    expect(
      await applicationToken(values, { ...identity, id: 'other' }, issue),
    ).toBe('fourth');
    expect(issue).toHaveBeenCalledTimes(4);
    expect(
      sessionStorage.getItem('oak.econtract.pending-applications.v1'),
    ).not.toContain('C1');
  });

  it('页面脚本重新加载后从同一标签页恢复未完成申请', async () => {
    const issue = vi.fn().mockResolvedValue('retry-token');
    const data = { contractNo: 'C-refresh', templateValues: {} };
    const actor = { id: 'user', tenantId: 'tenant', orgId: 'org' };
    expect(await applicationToken(data, actor, issue)).toBe('retry-token');
    vi.resetModules();
    const reloaded = await import('../../../utils/contract-application-token');
    expect(await reloaded.applicationToken(data, actor, issue)).toBe(
      'retry-token',
    );
    expect(issue).toHaveBeenCalledOnce();
  });
});
