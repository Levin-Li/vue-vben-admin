import { expect, it } from 'vitest';

import { nextSidebarState } from '../sidebar-toggle';

it('顶栏只折叠和展开，不隐藏侧栏', () => {
  const expanded = { hidden: false, collapsed: false };
  const rail = nextSidebarState(expanded);
  expect(rail).toEqual({ hidden: false, collapsed: true });
  expect(nextSidebarState(rail)).toEqual(expanded);
});

it.each([false, true])('一次点击恢复旧版隐藏状态，原折叠值为 %s', (collapsed) => {
  expect(nextSidebarState({ hidden: true, collapsed })).toEqual({
    hidden: false, collapsed: false,
  });
});
