import { expect, it, vi } from 'vitest';
import { registerAdminAgentSkills } from '../skills';
import { expertLibrary, rankExperts } from '../experts';
import catalog from '../experts/catalog.json';
import { snapshotSession } from '../history';
it('每个目录项有对应的独立正文', async () => {
  for (const card of catalog) {
    const lib = expertLibrary(vi.fn());
    const list = await lib.search(card.name);
    expect(list.some((c) => c.id === card.id)).toBe(true);
    expect((await lib.read(card.id, card.name)).length).toBeGreaterThan(20);
    expect(lib.id).toBe(card.id);
  }
});
it('专家身份不允许冒充业务技能', () => {
  expect(() =>
    registerAdminAgentSkills('expert', [
      {
        id: 'expert.load',
        description: '重复',
        risk: 'read',
        permission: 'read',
        inputSchema: { properties: {}, required: [] },
        maxRecords: 1,
        execute: vi.fn(),
      },
    ]),
  ).toThrow();
});
it('用户输入本身不选择专家，按显式工具查询返回结果', () => {
  const [match] = rankExperts(catalog[0]!.name);
  expect(match?.card.id).toBe(catalog[0]!.id);
  const message = {
    role: 'Assistant' as const,
    content: '已分析',
    expertId: match!.card.id,
  };
  const snapshot = snapshotSession({
    messages: [message],
    id: 'local',
    traces: [],
    title: '示例',
    pinned: false,
  });
  expect(snapshot.messages[0]?.expertId).toBe(message.expertId);
  expect(JSON.stringify(snapshot)).not.toContain(catalog[0]!.description);
});
