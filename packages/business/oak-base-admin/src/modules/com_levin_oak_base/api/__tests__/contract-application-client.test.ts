import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ElectronicContractService } from '../electronic-contract-service';

vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    userInfo: { id: 'actor', tenantId: 'tenant', orgId: 'org' },
  }),
}));

describe('合同申请客户端', () => {
  beforeEach(() => sessionStorage.clear());

  it('普通草稿超时后复用申请号，成功后新申请重新准备', async () => {
    const service = new ElectronicContractService();
    let attempts = 0;
    const post = vi
      .spyOn(service as any, 'post')
      .mockImplementation(async (path: unknown) => {
        if (path === 'prepareManualApplication') return 'issued';
        if (path === 'saveDraft' && attempts++ === 0)
          throw new Error('timeout');
        return { id: 'contract' };
      });
    const data = { contractNo: 'C1', name: '合同' };
    await expect(service.create(data)).rejects.toThrow('timeout');
    await expect(service.create(data)).resolves.toEqual({ id: 'contract' });
    await service.create(data);
    expect(
      post.mock.calls.filter(([path]) => path === 'prepareManualApplication'),
    ).toHaveLength(2);
    expect(
      post.mock.calls
        .filter(([path]) => path === 'saveDraft')
        .map(
          ([, options]) =>
            (options as { data: { requestNo: string } }).data.requestNo,
        ),
    ).toEqual(['issued', 'issued', 'issued']);
  });

  it('重签会使用重签准备接口且传回生成的标识', async () => {
    const service = new ElectronicContractService();
    const post = vi
      .spyOn(service as any, 'post')
      .mockImplementation(async (path: unknown) =>
        path === 'prepareResignApplication' ? 'resign-token' : { id: 'copy' },
      );
    await expect(
      service.copyForResign({ id: 'old', newContractNo: 'C2' }),
    ).resolves.toEqual({ id: 'copy' });
    expect(
      (
        post.mock.calls.find(([path]) => path === 'copyForResign')?.[1] as
          | undefined
          | { data: { newRequestNo: string } }
      )?.data.newRequestNo,
    ).toBe('resign-token');
  });

  it('签后下载只接受 PDF 文件，不把接口错误当成合同', async () => {
    const service = new ElectronicContractService();
    const get = vi.spyOn(service as any, 'get');
    get.mockResolvedValueOnce(
      new Blob(['%PDF-1.4\ntest'], { type: 'application/pdf' }),
    );
    await expect(
      service.downloadSignedFile({ id: 'contract' }),
    ).resolves.toBeInstanceOf(Blob);
    expect(get).toHaveBeenCalledWith(
      'downloadSignedFile',
      expect.objectContaining({ responseType: 'blob' }),
    );
    get.mockResolvedValueOnce(
      new Blob(['{"error":"denied"}'], { type: 'application/json' }),
    );
    await expect(
      service.downloadSignedFile({ id: 'contract' }),
    ).rejects.toThrow('签后文件');
  });
});
