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

it('同一身份的连续写操作等待刷新完成，失败、切换身份和退出时停止', async () => {
  let release!: () => void;
  const refresh = vi.fn(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const signal = permissionRevision(refresh);
  signal.observe('alice', '1.1');
  const pending = signal.observe('alice', '2.1');
  const next = vi.fn();
  const ready = signal.whenReady('alice').then(next);
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(next).not.toHaveBeenCalled();
  release();
  await Promise.all([pending, ready]);
  expect(next).toHaveBeenCalledOnce();

  refresh.mockRejectedValueOnce(new Error('刷新失败'));
  await expect(signal.observe('alice', '3.1')).rejects.toThrow();
  await expect(signal.whenReady('alice')).rejects.toThrow();
  const retry = signal.observe('alice', '3.1');
  const interrupted = signal.whenReady('alice');
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(3));
  signal.clear();
  release();
  await retry;
  await expect(interrupted).rejects.toThrow();
  signal.observe('bob', '1.0');
  await expect(signal.whenReady('alice')).rejects.toThrow();
});
