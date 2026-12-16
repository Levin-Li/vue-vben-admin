import type { DataAttrPolicy } from '@levin/admin-framework';

import {
  ensureDataAttrStaticPolicies,
  fieldAllowed,
  initializeDataAttrFieldGrants,
  loadDataAttrPolicy,
  readDataAttrLocalPolicies,
} from '@levin/admin-framework';
import { describe, expect, it } from 'vitest';

import original from '../api/data-attr-contract.json';
import { registerLazyOakDataAttrContract } from '../api/register-lazy-data-attr-contract';
import report from '../api/report-data-attr-contract.json';

describe('基础模块分片字段契约', () => {
  it('供应伙伴列表按原始契约加载并拒绝未授予的敏感字段', async () => {
    registerLazyOakDataAttrContract();
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    const result = await loadDataAttrPolicy(
      'GET',
      '/com.levin.oak.base/V1/api/SupplierPartner/list',
    );
    expect(result.restricted).toBe(true);
    expect(result.id).toBe('2f6f36f7-ffd3-39b2-a54d-3ec90717d35c');
    expect(fieldAllowed(result, 'output', 'bankAccount')).toBe(false);
  });

  it('基础和报表分片保持接口声明并对全部字段名维持相同授权结果', async () => {
    registerLazyOakDataAttrContract();
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    await ensureDataAttrStaticPolicies();
    const restored = new Map(
      readDataAttrLocalPolicies().policies.map((item) => [item.id, item]),
    );
    for (const declaration of [...original.policies, ...report.policies]) {
      const actual = restored.get(declaration.id);
      expect(actual, declaration.id).toBeDefined();
      if (!actual) throw new Error(`缺少接口声明：${declaration.id}`);
      const expected = {
        ...declaration,
        operation: declaration.operation || '',
        groups: declaration.groups.map((group) => ({
          id: group.id,
          name: group.name,
          allowed: false,
        })),
      } as unknown as DataAttrPolicy;
      const hasNameIdList = (policy: DataAttrPolicy) =>
        policy.requestRoots.some(({ nodeId }) =>
          policy.nodes[nodeId]?.fields?.some((field) =>
            field.wireName === 'containsNameOrIdList' &&
            policy.nodes[field.nodeId]?.kind === 'array',
          ),
        );
      expect(hasNameIdList(actual), declaration.id).toBe(hasNameIdList(expected));
      const omitRefs = (value: DataAttrPolicy) => ({
        ...value,
        nodes: {},
        requestRoots: value.requestRoots.map((root) => ({
          ...root,
          nodeId: '',
        })),
        responseRoot: Boolean(value.responseRoot),
        viewRoots: {
          request: value.viewRoots.request.length,
          response: value.viewRoots.response.length,
        },
      });
      expect(omitRefs(actual), declaration.id).toEqual(omitRefs(expected));
      for (const direction of ['input', 'output'] as const) {
        const roots =
          direction === 'input'
            ? expected.viewRoots.request
            : expected.viewRoots.response;
        const paths = new Set<string>();
        function visit(id: string, prefix: string[], seen: Set<string>) {
          if (seen.has(id) || prefix.length > 4) return;
          const node = expected.nodes[id];
          if (!node) return;
          const next = new Set(seen).add(id);
          const child = node.elementNodeId || node.valueNodeId;
          if (child) visit(child, prefix, next);
          for (const field of node.fields || []) {
            for (const name of new Set([
              field.name,
              field.wireName,
              ...(field.aliases || []),
            ])) {
              const path = [...prefix, name];
              paths.add(path.join('.'));
              if (name === field.name) visit(field.nodeId, path, next);
            }
          }
        }
        roots.forEach((id) => visit(id, [], new Set()));
        for (const mode of ['none', 'all', 'alternate'] as const) {
          expected.groups.forEach((group, index) => {
            group.allowed =
              mode === 'all' || (mode === 'alternate' && index % 2 === 0);
          });
          actual.groups.forEach((group, index) => {
            group.allowed =
              mode === 'all' || (mode === 'alternate' && index % 2 === 0);
          });
          for (const path of paths) {
            expect(
              fieldAllowed(actual, direction, path),
              `${declaration.id}: ${direction}: ${mode}: ${path}`,
            ).toBe(fieldAllowed(expected, direction, path));
          }
        }
      }
    }
  }, 30_000);
});
