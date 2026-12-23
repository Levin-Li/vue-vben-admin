import { expect, it, vi } from 'vitest';
import { expertLibrary } from '../experts';
import index from '../experts/library/index.json';

it('全量目录与隔离记录相符，按业务识别，项目角色优先', async () => {
  expect(index.total).toBeGreaterThanOrEqual(328);
  expect(index.groups.length).toBeGreaterThanOrEqual(22);
  expect(
    index.groups.flatMap((g) => g.names).length + index.blocked.length,
  ).toBe(index.total);
});
it('专家目录先查后读，不能读取任意路径或跨会话复用候选', async () => {
  const lib = expertLibrary(vi.fn());
  const found = await lib.search('招聘面试');
  expect(found.length).toBeGreaterThan(0);
  const body = await lib.read(found[0]!.id, '招聘面试');
  expect(body).toMatch(/指引|参考/);
  expect(body.length).toBeLessThan(1500);
  expect(await lib.read('../../secret', 'test')).toContain('检索');
  expect(await expertLibrary(vi.fn()).read(found[0]!.id, 'test')).toContain(
    '检索',
  );
});
it('所有可用的上游角色均能按标题定位并按需读取；本地同名角色优先', async () => {
  const { libraryCandidates, excerpt } = await import('../expert-library');
  const { default: local } = await import('../experts/catalog.json');
  for (const group of index.groups) {
    for (const [i, name] of group.names.entries()) {
      const id = group.ids[i]!;
      if (local.some((c) => c.name === name || c.id === id)) continue;
      const [match] = await libraryCandidates(name);
      expect(match?.card.id, name).toBe(id);
      const body = await excerpt(match!.card, name);
      expect(body?.length, name).toBeGreaterThan(0);
      expect(body?.length, name).toBeLessThanOrEqual(680);
    }
  }
}, 30000);
