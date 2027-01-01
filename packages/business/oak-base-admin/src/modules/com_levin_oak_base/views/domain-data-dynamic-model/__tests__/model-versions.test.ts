import type { DataModelDefinition } from '../../../api/data-model-service';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { shallowRef } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DesignVersionDialogs } from '../../design-versions';
import { useModelVersions } from '../model-versions';

const service = vi.hoisted(() => ({
  approve: vi.fn(),
  approveAndOnline: vi.fn(),
  beginDesign: vi.fn(),
  getDefinition: vi.fn(),
  offline: vi.fn(),
  online: vi.fn(),
  previewOnline: vi.fn(),
  reject: vi.fn(),
  submit: vi.fn(),
  versionDetail: vi.fn(),
  versions: vi.fn(),
}));
vi.mock('../../../api/data-model-service', () => ({
  dataModelService: service,
}));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(),
  showApiErrorMessage: vi.fn(),
}));

enableAutoUnmount(afterEach);

const approved: DataModelDefinition = {
  key: 'invoice',
  name: '发票',
  title: '发票管理',
  fields: [],
  version: 9,
  latestVersion: 3,
  onlineVersion: 1,
  status: 'Approved',
  enabled: true,
};
const draft: DataModelDefinition = { ...approved, status: 'Draft' };
const pending: DataModelDefinition = { ...approved, status: 'Review' };
const identity = { key: 'invoice', expectedVersion: 9 };
const versions = [
  { revision: 1, online: true, recordedAt: '2026-12-31T15:20:00' },
  { revision: 2, recordedAt: '2026-12-31T17:21:15' },
  { revision: 3, recordedAt: '2026-12-31T18:31:27.650' },
];
const checked = {
  key: 'invoice',
  definitionVersion: 9,
  fingerprint: 'v9',
  risks: [],
};

function setup() {
  const options = {
    allowed: vi.fn((_name: string) => true),
    dialogs: shallowRef(
      mount(DesignVersionDialogs, { attachTo: document.body }).vm,
    ),
    context: vi.fn(() => 'user'),
    refresh: vi.fn(),
    submitted: vi.fn(),
    switched: vi.fn(),
  };
  const ui = useModelVersions(options);
  return { ...ui, ...options };
}

async function click(label: string) {
  await flushPromises();
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.replaceAll(/\s/g, '') === label,
  );
  if (!button) throw new Error(`未找到${label}`);
  button.click();
  await flushPromises();
}

beforeEach(() => {
  vi.resetAllMocks();
  service.versions.mockResolvedValue(versions);
  service.getDefinition.mockResolvedValue(approved);
  service.beginDesign.mockResolvedValue(draft);
  service.previewOnline.mockResolvedValue(checked);
  service.online.mockResolvedValue({
    ...approved,
    version: 10,
    onlineVersion: 3,
  });
});

describe('领域数据模型版本', () => {
  it('只在确认后从最新审核版开启设计，已有草稿直接继续，待审只读', async () => {
    const ui = setup();
    const cancelled = ui.design('invoice');
    await click('取消');
    expect(await cancelled).toBeUndefined();
    expect(service.beginDesign).not.toHaveBeenCalled();
    const started = ui.design('invoice');
    await click('开始设计');
    expect(await started).toEqual(draft);
    expect(service.beginDesign).toHaveBeenCalledExactlyOnceWith({
      ...identity,
      versionNo: 3,
    });
    service.getDefinition
      .mockResolvedValueOnce(draft)
      .mockResolvedValueOnce(pending);
    expect(await ui.design('invoice')).toEqual(draft);
    expect(await ui.design('invoice')).toBeUndefined();
    expect(ui.snapshot.value).toEqual(pending);
    expect(service.versions).toHaveBeenCalledTimes(2);
  });

  it('原子保存并提审和直接提审使用不同接口，失败保留输入', async () => {
    const ui = setup();
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('无效'))
      .mockResolvedValue(pending);
    const result = ui.submit({ ...draft, changeDescription: '修改金额' }, save);
    await click('保存并提审');
    expect(ui.submitted).not.toHaveBeenCalled();
    expect(document.querySelector('textarea')?.value).toBe('修改金额');
    await click('保存并提审');
    await result;
    expect(save).toHaveBeenCalledWith('修改金额');
    expect(service.submit).not.toHaveBeenCalled();
    expect(ui.submitted).toHaveBeenCalledTimes(1);
    const direct = ui.submit({ ...draft, changeDescription: '增加筛选' });
    await click('提交审核');
    await direct;
    expect(service.submit).toHaveBeenCalledExactlyOnceWith({
      ...identity,
      changeNote: '增加筛选',
    });
  });

  it('发布使用所选版本的结构指纹，无候选不写，单候选直接上线', async () => {
    const ui = setup();
    const result = ui.publish(approved);
    await click('发布上线');
    await result;
    expect(service.previewOnline).toHaveBeenCalledWith('invoice', 3);
    expect(service.online).toHaveBeenCalledWith({
      ...identity,
      versionNo: 3,
      fingerprint: 'v9',
    });
    service.versions
      .mockResolvedValueOnce(versions.slice(0, 1))
      .mockResolvedValueOnce(versions.slice(0, 2));
    await ui.publish(approved);
    expect(service.online).toHaveBeenCalledTimes(1);
    await ui.publish(approved);
    expect(service.online).toHaveBeenLastCalledWith({
      ...identity,
      versionNo: 2,
      fingerprint: 'v9',
    });
    await ui.offline(approved);
    expect(service.offline).toHaveBeenCalledExactlyOnceWith(identity);
  });

  it('历史预览请求原始定义，确认回滚只切换线上版本', async () => {
    const ui = setup();
    service.versionDetail.mockResolvedValue(approved);
    await ui.history(draft);
    await click('预览');
    expect(service.versionDetail).toHaveBeenCalledWith('invoice', 3);
    expect(ui.snapshot.value).toEqual(approved);
    expect(ui.snapshotLabel.value).toBe('V3 · 2026-12-31 18:31:27.650');
    await click('回滚到此版本');
    expect(service.online).not.toHaveBeenCalled();
    await click('确认回滚');
    expect(service.online).toHaveBeenCalledExactlyOnceWith({
      ...identity,
      versionNo: 3,
      fingerprint: 'v9',
    });
    expect(service.beginDesign).not.toHaveBeenCalled();
    expect(ui.switched).toHaveBeenCalledTimes(1);
  });

  it('结构有风险或并发版本变化时拒绝上线', async () => {
    const ui = setup();
    service.versions.mockResolvedValue(versions.slice(0, 2));
    service.previewOnline
      .mockResolvedValueOnce({ ...checked, risks: ['删除字段'] })
      .mockResolvedValueOnce({ ...checked, definitionVersion: 10 });
    await expect(ui.publish(approved)).rejects.toThrow('删除字段');
    await expect(ui.publish(approved)).rejects.toThrow('已变化');
    expect(service.online).not.toHaveBeenCalled();
    expect(ui.switched).not.toHaveBeenCalled();
  });

  it('打回必填意见，仅审核不切线上，联合审核需上线权限并原子执行', async () => {
    const ui = setup();
    service.getDefinition.mockResolvedValue(pending);
    await ui.openReview('invoice');
    await ui.review('reject');
    expect(service.reject).not.toHaveBeenCalled();
    ui.opinion.value = ' 请修改 ';
    await ui.review('reject');
    expect(service.reject).toHaveBeenCalledWith({
      ...identity,
      opinion: '请修改',
    });
    await ui.openReview('invoice');
    await ui.review('approve');
    expect(service.approve).toHaveBeenCalledWith({ ...identity, opinion: '' });
    await ui.openReview('invoice');
    ui.allowed.mockImplementation((name) => name !== 'online');
    await ui.review('approveAndOnline');
    expect(service.previewOnline).not.toHaveBeenCalled();
    ui.allowed.mockReturnValue(true);
    await ui.review('approveAndOnline');
    expect(service.previewOnline).toHaveBeenCalledWith('invoice', undefined);
    expect(service.approveAndOnline).toHaveBeenCalledExactlyOnceWith({
      ...identity,
      opinion: '',
      fingerprint: 'v9',
    });
    expect(service.online).not.toHaveBeenCalled();
  });
});
