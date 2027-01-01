import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import {
  DesignVersionDialogs,
  formatVersionLabel,
  formatVersionTime,
} from '..';

// 用真实 Ant 弹窗、文本框及按钮校验交互，请求错误走框架统一出口。
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(),
}));
enableAutoUnmount(afterEach);
const current = {
  revision: 1,
  online: true,
  recordedAt: '2026-12-20T11:10:09',
};
const second = {
  revision: 2,
  baseVersion: 1,
  recordedAt: '2026-12-21T12:11:10.024',
};
const latest = {
  revision: 3,
  baseVersion: 2,
  changeDescription: '改用日均值',
  reviewDescription: '已核对月度汇总',
  operator: '王审',
  recordedAt: '2026-12-30T12:30:00Z',
};
const versions = [second, current, latest];
function setup() {
  return mount(DesignVersionDialogs, { attachTo: document.body }).vm;
}

function buttons(text: string) {
  return [...document.querySelectorAll('button')].filter(
    (button) => button.textContent?.replaceAll(/\s/g, '') === text,
  );
}

function button(text: string, index = 0) {
  const found = buttons(text).at(index);
  if (!found) throw new Error(`未找到操作 ${text}`);
  return found;
}

function radios() {
  return [
    ...document.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
  ];
}

async function typeNote(value: string) {
  const input = document.querySelector('textarea');
  if (!input) throw new Error('未找到变更说明');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

// 选版只给调用方返回用户确认的版本，单个基础版本也允许放弃。
it('基础版本默认最新，取消和失活不返回版本', async () => {
  const vm = setup();
  const first = vm.pickBase([current]);
  await flushPromises();
  expect(radios()).toHaveLength(1);
  expect(document.body.textContent).not.toContain('变更说明');
  expect(document.body.textContent).not.toContain('审核描述');
  button('取消').click();
  await expect(first).resolves.toBeUndefined();
  const all = vm.pickBase(versions);
  await flushPromises();
  expect(radios()).toHaveLength(3);
  expect(radios()[0]?.checked).toBe(true);
  button('开始设计').click();
  await expect(all).resolves.toEqual(latest);
  const stale = vm.pickBase(versions);
  vm.close();
  await expect(stale).resolves.toBeUndefined();
  expect(vm.isOpen()).toBe(false);
});

it('上线排除当前版本，零个跳过、单个直接返回、多个默认最新可选', async () => {
  const vm = setup();
  await expect(vm.pickOnline([current])).resolves.toBeUndefined();
  await expect(vm.pickOnline([current, second])).resolves.toEqual(second);
  expect(vm.isOpen()).toBe(false);
  const choice = vm.pickOnline(versions);
  await flushPromises();
  expect(radios()).toHaveLength(2);
  expect(radios()[0]?.checked).toBe(true);
  expect(radios()[0]?.labels?.[0]?.textContent).toContain(
    formatVersionLabel(latest.revision, latest.recordedAt),
  );
  expect(document.body.textContent).toContain(
    '基础版本 V1 · 2026-12-20 11:10:09.000',
  );
  radios()[1]?.click();
  await nextTick();
  button('发布上线').click();
  await expect(choice).resolves.toEqual(second);
  expect(versions.map(({ revision }) => revision)).toEqual([2, 1, 3]);
});

// 预览不能改变选项，未授权的操作不会出现在历史中。
it('选版允许独立预览，历史保留所有说明且按回调授权', async () => {
  const vm = setup();
  const preview = vi.fn();
  const choice = vm.pickBase(versions, { preview });
  await flushPromises();
  button('预览', 1).click();
  await flushPromises();
  expect(preview).toHaveBeenCalledWith(second);
  button('开始设计').click();
  await expect(choice).resolves.toEqual(latest);
  vm.history(versions);
  await flushPromises();
  for (const item of [
    '当前线上',
    '变更说明',
    '改用日均值',
    '审核描述',
    '已核对月度汇总',
    '王审',
    formatVersionLabel(latest.revision, latest.recordedAt),
    '基础版本 V2 · 2026-12-21 12:11:10.024',
  ]) {
    expect(document.body.textContent).toContain(item);
  }
  expect(document.body.textContent).not.toContain(latest.recordedAt);
  expect(buttons('预览')).toHaveLength(0);
  expect(buttons('回滚到此版本')).toHaveLength(0);
});

it('回滚明确显示来源与目标，禁止重复切换和重复提交', async () => {
  const vm = setup();
  const rollback = vi.fn(async () => {});
  vm.history(versions, { rollback });
  await flushPromises();
  const actions = buttons('回滚到此版本');
  expect(actions).toHaveLength(3);
  expect(actions[2]?.disabled).toBe(true);
  expect(document.body.textContent).toContain('V1 · 2026-12-20 11:10:09.000');
  expect(actions[1]?.getAttribute('aria-label')).toBe(
    '回滚到此版本 V2 · 2026-12-21 12:11:10.024',
  );
  button('回滚到此版本', 1).click();
  await flushPromises();
  expect(document.body.textContent).toContain(
    '从 V1 · 2026-12-20 11:10:09.000 切换到 V2 · 2026-12-21 12:11:10.024',
  );
  expect(rollback).not.toHaveBeenCalled();
  button('取消', -1).click();
  await flushPromises();
  expect(rollback).not.toHaveBeenCalled();
  button('回滚到此版本').click();
  await flushPromises();
  const confirm = button('确认回滚', -1);
  confirm.click();
  confirm.click();
  await flushPromises();
  expect(rollback).toHaveBeenCalledExactlyOnceWith(latest);
  expect(vm.isOpen()).toBe(false);
});

// 提审必须有说明；服务端拒绝时保留用户已填的内容。
it('拒绝空白说明，保留失败输入，成功仅提交修剪后的内容', async () => {
  const vm = setup();
  const submit = vi
    .fn(async (_note: string) => {})
    .mockRejectedValueOnce(new Error('提审失败'));
  const pending = vm.changeNote('', '保存并提审', submit);
  await flushPromises();
  await typeNote('  ');
  expect(buttons('保存并提审')[0]?.disabled).toBe(true);
  await typeNote('  修正币种  ');
  button('保存并提审').click();
  await flushPromises();
  expect(document.querySelector('textarea')?.value).toBe('  修正币种  ');
  expect(vm.isOpen()).toBe(true);
  button('保存并提审').click();
  await expect(pending).resolves.toBe('修正币种');
  expect(submit).toHaveBeenCalledTimes(2);
  expect(submit).toHaveBeenLastCalledWith('修正币种');
});

it('变更说明有改动时取消需确认，关闭上下文后清理待办', async () => {
  const vm = setup();
  const pending = vm.changeNote('初稿');
  await flushPromises();
  await typeNote('修改');
  button('取消').click();
  await flushPromises();
  expect(buttons('放弃修改')).toHaveLength(1);
  vm.close();
  await expect(pending).resolves.toBeUndefined();
  expect(vm.isOpen()).toBe(false);
});

// 关闭后打开另一条记录，旧请求完成时不得影响新窗口。
it('迟到的回滚结果不改变新的选版会话', async () => {
  const vm = setup();
  let finish = () => {};
  const rollback = () =>
    new Promise<void>((resolve) => {
      finish = resolve;
    });
  vm.history([second], { rollback });
  await flushPromises();
  button('回滚到此版本').click();
  await flushPromises();
  expect(document.body.textContent).toContain(
    '当前未上线，确认切换到 V2 · 2026-12-21 12:11:10.024',
  );
  button('确认回滚').click();
  vm.close();
  const pending = vm.pickOnline([
    second,
    latest,
    { revision: 4, online: true },
  ]);
  finish();
  await flushPromises();
  expect(vm.isOpen()).toBe(true);
  button('发布上线').click();
  await expect(pending).resolves.toEqual(latest);
});

// 按本地时间统一显示，完整保留毫秒。
it('审核时间按本地时间统一显示三位毫秒', () => {
  expect(formatVersionTime('2026-12-20T01:02:03.000')).toBe(
    '2026-12-20 01:02:03.000',
  );
  expect(formatVersionTime('2026-12-20T01:02:03.001')).toBe(
    '2026-12-20 01:02:03.001',
  );
  expect(formatVersionTime(null)).toBe('—');
  expect(formatVersionTime('原记录')).toBe('原记录');
});

it('正式编号与审核时间并列，旧数据只显示已有信息', () => {
  expect(formatVersionLabel(1, current.recordedAt)).toBe(
    'V1 · 2026-12-20 11:10:09.000',
  );
  expect(formatVersionLabel(2, second.recordedAt)).toBe(
    'V2 · 2026-12-21 12:11:10.024',
  );
  expect(formatVersionLabel(7)).toBe('V7');
  expect(formatVersionLabel(0)).toBe('—');
  expect(formatVersionLabel(null, second.recordedAt)).toBe(
    '2026-12-21 12:11:10.024',
  );
});
