import { expect, it, vi } from 'vitest';

import { prepareSessionMenus } from '../menu-load-failure';

const visible = { accessibleMenus: [{ name: '我的流程' }] };
const empty = { accessibleMenus: [] };
const current = () => true;
const tick = async () => {};

it('首个菜单请求暂时为空时，从同一账号重新加载', async () => {
  const load = vi
    .fn()
    .mockResolvedValueOnce(empty)
    .mockResolvedValueOnce(visible);
  expect(await prepareSessionMenus(load, current, tick)).toBe(visible);
  expect(load).toHaveBeenCalledTimes(2);
});

it('真实空目录不补充其他菜单，也不会无限重试', async () => {
  const load = vi.fn().mockResolvedValue(empty);
  expect(await prepareSessionMenus(load, current, tick)).toBe(empty);
  expect(load).toHaveBeenCalledTimes(2);
});

it('首次加载断开后可恢复，权限拒绝则直接结束', async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce(visible);
  expect(await prepareSessionMenus(load, current, tick)).toBe(visible);
  const denied = vi.fn().mockRejectedValue({ response: { status: 403 } });
  await expect(
    prepareSessionMenus(denied, current, tick),
  ).rejects.toMatchObject({ response: { status: 403 } });
  expect(denied).toHaveBeenCalledOnce();
});

it('切换账号后不安装旧结果，不用新会话为旧请求重试', async () => {
  let active = true;
  const late = vi.fn(async () => {
    active = false;
    return visible;
  });
  expect(await prepareSessionMenus(late, () => active, tick)).toBeUndefined();
  active = true;
  const load = vi.fn().mockResolvedValue(empty);
  expect(
    await prepareSessionMenus(
      load,
      () => active,
      async () => {
        active = false;
      },
    ),
  ).toBeUndefined();
  expect(load).toHaveBeenCalledOnce();
});
