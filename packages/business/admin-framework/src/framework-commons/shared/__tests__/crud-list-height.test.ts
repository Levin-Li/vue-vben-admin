import { describe, expect, it, vi } from 'vitest';

import { getCrudListScroll, observeListViewport, remainingListHeight, resolveCrudListHeight } from '../crud-list-height';

describe('当前分页完整显示布局', () => {
  it('默认由表格承接纵向滚动并保留横向滚动', () => {
    expect(resolveCrudListHeight(undefined)).toEqual({
      showAllPageRows: false,
      pageScrollable: false,
    });
    expect(getCrudListScroll(false, 500)).toEqual({ x: 'max-content', y: 500 });
    expect(getCrudListScroll(false, 95).y).toBe(95);
    expect(getCrudListScroll(false, -20).y).toBe(160);
  });
  it('开启后取消纵向高度约束，由页面滚动', () => {
    expect(resolveCrudListHeight({ showAllPageRows: true })).toEqual({
      showAllPageRows: true,
      pageScrollable: true,
    });
    for (const height of [0, 160, 800, Number.NaN]) {
      expect(getCrudListScroll(true, height)).toEqual({ x: 'max-content' });
    }
  });
  it('全屏继续完整展示分页行，但底层页面不滚动', () => {
    expect(resolveCrudListHeight({ showAllPageRows: true }, true)).toEqual({
      showAllPageRows: true,
      pageScrollable: false,
    });
  });
  it('关闭后恢复有限高度', () => {
    expect(getCrudListScroll(false, Number.NaN)).toEqual({
      x: 'max-content',
      y: 160,
    });
    expect(getCrudListScroll(false, 320).y).toBe(320);
  });
});

it('按照主内容区下沿扣除留白、边框和统计区域，缩放与已有滚动只换算一次', () => {
  const main = document.createElement('main');
  const page = document.createElement('div');
  main.append(page);
  document.body.append(main);
  try {
    main.style.paddingBottom = '8px';
    main.style.borderBottom = '1px solid';
    main.getBoundingClientRect = () => ({ bottom: 690 }) as DOMRect;
    page.getBoundingClientRect = () => ({ top: 210 }) as DOMRect;
    main.scrollTop = 10;
    expect(remainingListHeight(main, page, 1.25)).toBe(365);
    main.getBoundingClientRect = () => ({ bottom: window.innerHeight + 100 }) as DOMRect;
    expect(remainingListHeight(main, page, 1)).toBe(window.innerHeight - 220);
  } finally { main.remove(); }
});

it('默认侧边导航及所有布局统一按剩余高度测算，切换布局或在表格前插入统计卡片时重算，离开后释放监听', async () => {
  const main = document.createElement('main');
  const host = document.createElement('div');
  const page = document.createElement('div');
  main.dataset.vbenLayout = 'sidebar-nav';
  host.append(page);
  main.append(host);
  document.body.append(main);
  main.getBoundingClientRect = () => ({ bottom: 650 }) as DOMRect;
  page.getBoundingClientRect = () => ({ top: page.previousElementSibling ? 250 : 120 }) as DOMRect;
  const update = vi.fn();
  const stop = observeListViewport(page, update, () => 1);
  try {
    expect(update).toHaveBeenLastCalledWith(530);
    for (const layout of [
      'header-sidebar-nav',
      'mixed-nav',
      'sidebar-mixed-nav',
      'header-mixed-nav',
      'header-nav',
      'full-content',
    ]) {
      update.mockClear();
      main.dataset.vbenLayout = layout;
      await vi.waitFor(() => expect(update).toHaveBeenCalledWith(530));
    }
    host.prepend(document.createElement('section'));
    await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith(400));
    main.dataset.vbenLayout = 'sidebar-nav';
    await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith(400));
    stop?.();
    update.mockClear();
    host.firstElementChild?.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(update).not.toHaveBeenCalled();
  } finally {
    stop?.();
    main.remove();
  }
});
