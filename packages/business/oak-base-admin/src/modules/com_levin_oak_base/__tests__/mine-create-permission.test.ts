import { getResAuthorizeMeta } from '@levin/admin-framework';
import { describe, expect, it } from 'vitest';

import { channelPartnerService } from '../api/channel-partner-service';
import { customerService } from '../api/customer-service';
import { legalSubjectService } from '../api/legal-subject-service';
import { supplierPartnerService } from '../api/supplier-partner-service';

describe('本人创建资格查询权限', () => {
  it.each([
    [customerService, '客户'],
    [legalSubjectService, '法律主体'],
    [supplierPartnerService, '供应伙伴'],
    [channelPartnerService, '渠道伙伴'],
  ] as const)('%s 复用对应创建权限', (service, name) => {
    const meta = getResAuthorizeMeta(service.mineCreateAvailable);
    expect(meta.type).toBe(`业务数据-${name}`);
    expect(meta.action).toBe(`新增我的${name}`);
  });
});
