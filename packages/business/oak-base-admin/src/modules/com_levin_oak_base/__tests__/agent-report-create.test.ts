import { expect, it, vi } from 'vitest';
import { externalDesignType } from '../views/report-center/report-source-kind';
import { saveNewExternalDesign } from '../agent-report-create';
import { newReportDesign } from '../views/report-center/report-design';

it('两个入口兼容已登记数据库的重复枚举名，保留未知类型', () => {
  expect(externalDesignType('PostgreSQL-PostgreSQL')).toBe('PostgreSQL');
  expect(externalDesignType('MySQL-MySQL')).toBe('MySQL');
  expect(externalDesignType('Unknown-Unknown')).toBe('Unknown-Unknown');
});
it('创建后保存中断时保留已有 ID，释放租约且不重新建报表', async () => {
  const service = {
    createBasic: vi.fn(async () => '123'),
    getDraft: async () => ({
      name: '经营',
      reportId: '123',
      draftReviewStatus: 'Draft-草稿',
      definitionVersion: 1,
      optimisticLock: 0,
      draft: {},
    }),
    acquireEditLease: async () => 'lease',
    releaseEditLease: vi.fn(async () => true),
    saveDraft: vi.fn(async () => {
      throw Error('失效');
    }),
  };
  const run = () =>
    saveNewExternalDesign(
      service as any,
      '经营',
      newReportDesign('经营'),
      'org',
      () => {},
      () => {},
    );
  await expect(run()).rejects.toThrow('123');
  expect(service.createBasic).toHaveBeenCalledOnce();
  expect(service.releaseEditLease).toHaveBeenCalledWith('123', 'lease');
});

// 无版本的新报表不能借用其他报表的预览身份。核对失败只保留空白草稿。
it('确认创建后先核对新版本，失败不写入设计且释放租约', async () => {
  const record = {
    reportId: 'sample',
    name: '新报表',
    draft: { datasets: [], components: [] },
    definitionVersion: 1,
    optimisticLock: 0,
  };
  const calls: string[] = [];
  const service = {
    createBasic: async () => record.reportId,
    getDraft: async () => record,
    acquireEditLease: async () => 'lease',
    releaseEditLease: async () => {
      calls.push('release');
      return true;
    },
    saveDraft: vi.fn(),
  };
  await expect(
    saveNewExternalDesign(
      service as any,
      record.name,
      newReportDesign(record.name),
      'org',
      () => {},
      () => {},
      async (draft) => {
        expect(draft).toEqual(record);
        calls.push('verify');
        throw Error('核对不通过');
      },
    ),
  ).rejects.toThrow('sample');
  expect(calls).toEqual(['verify', 'release']);
  expect(service.saveDraft).not.toHaveBeenCalled();
});
