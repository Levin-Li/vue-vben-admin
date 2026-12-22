import { describe, expect, it, vi } from 'vitest';
import { useCrudActionLoading } from '../crud-action-loading';

describe('CRUD 耗时操作', () => {
  const check = { label: '检查', loading: 'dns' };
  const enable = { label: '开启', loading: 'dns' };

  it('同一记录同步拦截重入，跨行和不同组并行，仅触发项显示进度', async () => {
    const { run, state } = useCrudActionLoading();
    let finish!: () => void;
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const first = run(check, 'row:1', () => wait);
    const another = vi.fn(async () => {});
    await run({ ...enable }, 'row:1', another);
    await run(check, 'row:1', another);
    expect(another).not.toHaveBeenCalled();
    expect(state(check, 'row:1')).toEqual({ busy: true, active: true });
    expect(state(enable, 'row:1')).toEqual({ busy: true, active: false });
    await run(enable, 'row:2', another);
    await run({ ...enable, loading: true }, 'row:1', another);
    await run(enable, 'toolbar', another);
    expect(another).toHaveBeenCalledTimes(3);
    finish();
    await first;
    expect(state(check, 'row:1').busy).toBe(false);
  });

  it('异常、取消、未启用及页面隔离', async () => {
    const { run, state } = useCrudActionLoading();
    await expect(
      run(check, 'toolbar', async () => {
        throw new Error('fail');
      }),
    ).rejects.toThrow('fail');
    expect(state(check, 'toolbar').busy).toBe(false);
    await run(check, 'toolbar', async () => {
      expect(useCrudActionLoading().state(check, 'toolbar').busy).toBe(false);
      await run({ label: '普通操作' }, 'toolbar', async () => {
        expect(state({ label: '普通操作' }, 'toolbar').busy).toBe(false);
      });
    });
    expect(state(check, 'toolbar').busy).toBe(false);
  });
});

it('直接 AJAX 和提示类结果默认启用，编辑、跳转、未声明以及显式关闭的按钮不接管', async () => {
  const { run, state } = useCrudActionLoading();
  for (const extra of [{ action: 'Ajax' }, { successAction: 'Toast' }]) {
    const action = { label: '提交', ...extra };
    await run(action, 'batch', async () => {
      expect(state(action, 'batch').active).toBe(true);
    });
  }
  for (const extra of [
    {},
    { action: 'ShowForm', loading: true },
    { action: 'ajax', successAction: 'url' },
    { action: 'ajax', loading: false },
  ]) {
    const action = { label: '查看', ...extra };
    await run(action, 'row:1', async () => {
      expect(state(action, 'row:1').busy).toBe(false);
    });
  }
  const action = { label: '续期', loading: true };
  const request = vi.fn(async () => {});
  await run(action, 'row:1', request, async () => {
    expect(state(action, 'row:1')).toEqual({ busy: true, active: false });
    return false;
  });
  expect(request).not.toHaveBeenCalled();
  expect(state(action, 'row:1').busy).toBe(false);
});
