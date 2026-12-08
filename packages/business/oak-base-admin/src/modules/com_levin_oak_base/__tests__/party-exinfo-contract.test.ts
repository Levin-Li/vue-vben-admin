import { describe, expect, it } from 'vitest';

import contract from '../api/data-attr-contract.json';

describe('合作方扩展字段契约', () => {
  it.each(['Customer', 'SupplierPartner', 'ChannelPartner', 'LegalSubject'])(
    '%s 同时约束扩展数据及编辑器配置',
    (entity) => {
      const group = `com.levin.oak.base.entities.${entity}#扩展信息`;
      const policies = contract.policies.filter((policy) =>
        policy.pathPatterns.some((path) => path.includes(`/${entity}/`)),
      );
      const fields = policies.flatMap((policy) =>
        Object.values(policy.nodes || {}).flatMap(
          (node: any) => node.fields || [],
        ),
      );
      for (const name of ['exInfo', 'exInfoEditor']) {
        expect(
          fields.some(
            (field: any) =>
              field.name === name && field.groupIds?.includes(group),
          ),
        ).toBe(true);
      }
      expect(fields.some((field: any) => field.name === 'extensionInfo')).toBe(
        false,
      );
    },
  );
  it('交易记录的扩展字段使用 exInfo', () => {
    const fields = contract.policies
      .filter((policy) =>
        policy.pathPatterns.some((path) => path.includes('/FundAccountLog/')),
      )
      .flatMap((policy) =>
        Object.values(policy.nodes || {}).flatMap(
          (node: any) => node.fields || [],
        ),
      );
    expect(fields.some((field: any) => field.name === 'exInfo')).toBe(true);
    expect(fields.some((field: any) => field.name === 'extInfo')).toBe(false);
  });
});
