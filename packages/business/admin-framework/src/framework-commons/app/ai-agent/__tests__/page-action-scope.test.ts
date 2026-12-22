import { afterEach, expect, it, vi } from 'vitest';
import { observePageAction } from '../../../page-action-scope';
import { RequestService } from '../../../request-service';
import { ResAuthorize } from '../../../api-authorize';
import { requestClient, setAdminFrameworkRuntime } from '../../../runtime';

const transport = vi.fn(async () => ({ items: [] }));
const signal = new AbortController().signal;
class Example extends RequestService {
  list() {
    return this.get('list');
  }
  update() {
    return this.put('update');
  }
  clearCache() {
    return this.get('clearCache');
  }
  stat() {
    return this.get('stat');
  }
}
ResAuthorize({ action: '查询列表' })(
  Example.prototype,
  'list',
  Object.getOwnPropertyDescriptor(Example.prototype, 'list')!,
);
ResAuthorize({ action: '清除缓存' })(
  Example.prototype,
  'clearCache',
  Object.getOwnPropertyDescriptor(Example.prototype, 'clearCache')!,
);
setAdminFrameworkRuntime({
  requestClient: { request: transport, post: transport },
} as any);
afterEach(() => vi.clearAllMocks());
it('只承认带权限的读取成功，普通业务请求不受影响', async () => {
  const service = new Example();
  expect(
    await observePageAction(() => {
      void service.list();
    }, signal),
  ).toBe(1);
  await service.update();
  expect(transport).toHaveBeenCalledTimes(2);
});
it('阻止界面触发的写入、清缓存、未声明请求和直接请求', async () => {
  const service = new Example();
  for (const run of [
    () => service.update(),
    () => service.clearCache(),
    () => service.stat(),
    () => requestClient.post('/save', {}),
  ]) {
    await expect(
      observePageAction(() => {
        void run().catch(() => {});
      }, signal),
    ).rejects.toThrow();
  }
  expect(transport).not.toHaveBeenCalled();
});
it('读取报错不作为完成，不重放', async () => {
  transport.mockRejectedValueOnce(new Error('403'));
  await expect(
    observePageAction(() => {
      void new Example().list().catch(() => {});
    }, signal),
  ).rejects.toThrow();
  expect(transport).toHaveBeenCalledOnce();
});
