import { expect, it, vi } from 'vitest';
import { createToolDirectory } from '../tool-discovery';
it('按权限分页，并能重新发现移出上下文的工具而不重复注册', () => {
  const d = createToolDirectory();
  const install = vi.fn();
  for (let i = 0; i < 15; i++)
    d.register({
      name: 'demo_' + i,
      subject: '演示',
      description: '详情',
      available: () => i !== 0,
      install,
    });
  expect(d.search('演示', 1)).toEqual({
    tools: ['demo_1', 'demo_2', 'demo_3', 'demo_4'],
    hasMore: true,
  });
  d.search('演示', 2);
  d.search('演示', 3);
  expect(d.search('演示', 4)).toEqual({
    tools: ['demo_13', 'demo_14'],
    hasMore: false,
  });
  expect(d.enabled('demo_1')).toBe(false);
  expect(d.search('demo_1', 1).tools[0]).toBe('demo_1');
  expect(d.enabled('demo_1')).toBe(true);
  expect(install).toHaveBeenCalledTimes(14);
});
