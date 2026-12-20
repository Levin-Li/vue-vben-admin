import type { Router } from 'vue-router';
import {
  getServiceMeta,
  hasResAuthorizeMeta,
} from '@levin/admin-framework/framework-commons/api-authorize';
import { expect, it } from 'vitest';

import { generatedEntry } from '../agent-api-policy';
import { oakBusinessSkills } from '../agent-business-skills';
import catalog from '../api/agent-api-candidates.json';
import { generatedAgentServices } from '../api/generated-agent-services';

it('真实登记的接口应对应唯一候选，自动接入仍须存在同名授权方法', () => {
  const skills = oakBusinessSkills({} as Router);
  const specialized = new Set(
    skills.flatMap((skill) =>
      (skill.sourceBindings ?? []).map(
        (binding) => binding.controllerClass + '.' + binding.method,
      ),
    ),
  );
  const frequencies = new Map<string, number>();
  for (const row of catalog.candidates) {
    const key = row.controllerClass + '.' + row.method;
    frequencies.set(key, (frequencies.get(key) ?? 0) + 1);
  }
  const counts = { specialized: 0, both: 0, generated: 0, restricted: 0 };
  const ambiguous: string[] = [];
  for (const key of specialized) {
    if (frequencies.get(key) !== 1) ambiguous.push(key);
  }
  expect(ambiguous).toEqual([]);
  for (const entry of catalog.candidates) {
    const key = entry.controllerClass + '.' + entry.method;
    const special = specialized.has(key);
    let binding;
    try {
      binding = generatedEntry(entry.owner!, entry.method!);
    } catch {
      counts[special ? 'specialized' : 'restricted']++;
      continue;
    }
    const service = generatedAgentServices[entry.owner!];
    expect(service).toBeDefined();
    expect(getServiceMeta(service!).controllerClass).toBe(
      entry.controllerClass,
    );
    const handler = (service as Record<string, unknown>)[entry.method!];
    expect(typeof handler).toBe('function');
    expect(
      hasResAuthorizeMeta(handler as Parameters<typeof hasResAuthorizeMeta>[0]),
    ).toBe(true);
    expect(binding.entry).toBe(entry);
    counts[special ? 'both' : 'generated']++;
  }
  console.info(
    '接口覆盖核验',
    counts,
    '另有未解析项',
    catalog.unresolved.length,
  );
  expect(counts.specialized).toBeGreaterThan(0);
  expect(counts.generated).toBeGreaterThan(0);
});

it('全部业务技能和页面辅助可同时纳入 16k 目录并保留完整标识', () => {
  const skills = oakBusinessSkills({} as Router);
  const ids = skills.map((skill) => skill.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const suffix of [
    'plugin.catalog',
    'plugin.configure',
    'plugin.checkConnectivity',
    'workflow.designCatalog',
    'workflow.designDraft',
    'workflowPlugins.nodes',
    'workflowPlugins.create',
    'report.catalog',
  ])
    expect(ids).toContain('com.levin.oak.base.' + suffix);
  const minimum = [...skills, { id: 'page.assist', risk: 'read' }].map(
    ({ id, risk }) => ({ id, risk, description: '' }),
  );
  expect(JSON.stringify(minimum).length).toBeLessThanOrEqual(16_000);
});
