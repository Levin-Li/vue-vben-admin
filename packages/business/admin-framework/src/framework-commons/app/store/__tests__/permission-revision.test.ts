import { describe, expect, it, vi } from 'vitest';
import { permissionRevision } from '../permission-revision';

describe('权限变更提示', () => {
  it('并发响应合并一次，过期版本、旧身份和无效提示不刷新', async () => {
    const refresh = vi.fn(async () => {});
    const signal = permissionRevision(refresh);
    await signal.observe('alice', '1.1');
    await Promise.all(Array.from({ length: 50 }, () => signal.observe('alice', '2.1')));
    await signal.observe('alice', '1.1');
    await signal.observe('alice', 'unknown');
    expect(refresh).toHaveBeenCalledTimes(1);
    await signal.observe('bob', '0.0');
    await signal.observe('bob', '0.1');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('在途再次变化只追加一次，失败允许重试', async () => {
    let release!: () => void;
    const refresh = vi.fn(async () => {}).mockImplementationOnce(() => new Promise<void>(done => { release = done; }));
    const signal = permissionRevision(refresh);
    await signal.observe('alice', '1.1');
    const pending = signal.observe('alice', '1.2');
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    void signal.observe('alice', '1.3');
    void signal.observe('alice', '2.3');
    release();
    await pending;
    expect(refresh).toHaveBeenCalledTimes(2);
    refresh.mockRejectedValueOnce(new Error('读取失败'));
    await expect(signal.observe('alice', '3.3')).rejects.toThrow();
    await signal.observe('alice', '3.3');
    expect(refresh).toHaveBeenCalledTimes(4);
  });
});
