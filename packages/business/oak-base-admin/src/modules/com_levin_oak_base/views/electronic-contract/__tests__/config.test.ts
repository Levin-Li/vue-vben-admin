import { setCurrentGlobalUserOrgRecords } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { describe, expect, it, vi } from 'vitest';

import {
  electronicContractPageCrudConfig,
  formatContractLog,
  formatContractParties,
} from '../config';

it('签署服务内部引用和摘要不在合同详情展示', () => {
  for (const key of [
    'signingSettingId',
    'signingAccountFingerprint',
    'merchantAuthorizationId',
    'signingRecoveryKey',
    'signingProviderFileId',
    'signingProviderFileHash',
  ]) {
    expect(
      electronicContractPageCrudConfig.detailExtraFields?.find(
        (field) => field.key === key,
      )?.detail,
    ).toBe(false);
  }
});

vi.mock('../../../api/electronic-contract-service', () => ({
  electronicContractService: {
    prepareTemplateApplication: vi.fn(async () => 'issued-token'),
  },
}));

vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    userInfo: { id: 'actor', tenantId: 'tenant-a', orgId: 'org-a' },
  }),
}));

vi.mock('../../api-module', () => ({
  buildEnumOptionsLoader: () => async () => [],
  buildModuleOptionsLoader: () => async () => [],
  DEFAULT_CRUD_MODAL_WIDTH: 960,
  legalSubjectOptionsLoader: async () => [],
  tenantOptionsLoader: async () => [],
  withModuleCrudConfig: (config: any) => config,
}));

describe('electronic contract page config', () => {
  it('详情以双方名称展示，不暴露文件定位和原始签署数据', () => {
    expect(
      formatContractParties([
        { subjectName: '商户甲', contactMobile: '13800000001' },
        { subjectName: '客户乙', contactMobile: '13800000002' },
      ]),
    ).toBe('甲方：商户甲；乙方：客户乙');
    expect(formatContractParties([{ subjectName: '商户甲' }])).toBe(
      '甲方：商户甲；乙方：未填写',
    );
    expect(formatContractParties(null)).toBe('');
    expect(
      formatContractLog([
        {
          occurTime: '2026-12-01T09:30:00',
          action: '提交签署',
          extInfo: { secret: 'hidden' },
        },
      ]),
    ).toBe('2026-12-01 09:30:00 提交签署');
    for (const key of [
      'fileUrl',
      'contentHash',
      'mimeType',
      'sealPositionRules',
      'providerFlowId',
      'signedFileUrl',
    ]) {
      expect(
        electronicContractPageCrudConfig.fields.find(
          (field) => field.key === key,
        )?.detail,
      ).toBe(false);
    }
    expect(
      electronicContractPageCrudConfig.detailExtraFields?.find(
        (field) => field.key === 'fileResId',
      )?.detail,
    ).toBe(false);
  });
  it('hides the legacy edit action for template-generated contracts', () => {
    expect(electronicContractPageCrudConfig.editVisibleOn).toContain(
      '!__record.templateId',
    );
  });

  it('keeps contract fields and explicit template creation request fields', () => {
    const fieldKeys = electronicContractPageCrudConfig.fields.map(
      (field) => field.key,
    );

    expect(fieldKeys).toEqual(
      expect.arrayContaining([
        'bizOrderId',
        'category',
        'eSigningTechServiceProviderCode',
        'fileName',
        'fileUrl',
        'mimeType',
        'name',
        'sealPositionRules',
        'signingSubjectList',
      ]),
    );
    expect(fieldKeys).not.toEqual(
      expect.arrayContaining([
        'bizOrderNo',
        'bizObjId',
        'contractCategory',
        'contractPartySnapshot',
        'contractType',
        'sealPositionOverrides',
        'signMode',
        'sourceFileName',
        'sourceFileUrl',
      ]),
    );
  });

  it('按模板新增时提交租户和组织归属，不提交查询范围或普通草稿字段', async () => {
    expect(electronicContractPageCrudConfig.allowCreate).toBe(true);
    expect(electronicContractPageCrudConfig.createPath).toBe(
      '/EContract/createFromTemplate',
    );
    expect(electronicContractPageCrudConfig.createSubmitKeys).toContain(
      'orgId',
    );
    const result = await electronicContractPageCrudConfig.transformSubmit?.(
      {
        tenantId: 'tenant-a',
        orgId: 'org-a',
        orgIdList: ['org-b'],
        contractNo: 'C-1',
        name: '测试合同',
        templateId: 'template-1',
        partyALegalSubjectId: 'subject-1',
        counterpartyKind: 'Customer',
        counterpartyId: 'customer-1',
        templateValues: { amount: '100' },
        category: '不应从页面新增提交',
        status: 'Signed',
      },
      null,
    );
    expect(result).toEqual({
      tenantId: 'tenant-a',
      orgId: 'org-a',
      contractNo: 'C-1',
      name: '测试合同',
      templateId: 'template-1',
      partyALegalSubjectId: 'subject-1',
      counterpartyKind: 'Customer',
      counterpartyId: 'customer-1',
      templateValues: { amount: '100' },
      requestNo: 'issued-token',
    });
  });

  it('没有显式选择组织时使用登录组织，不把该组织用于其他租户', async () => {
    const values = {
      contractNo: 'C-default',
      name: '合同',
      templateId: 'template',
      partyALegalSubjectId: 'subject',
      counterpartyKind: 'Customer',
      counterpartyId: 'customer',
      templateValues: {},
    };
    const payload = await electronicContractPageCrudConfig.transformSubmit?.(
      values,
      null,
    );
    expect(payload?.orgId).toBe('org-a');
    expect(payload?.tenantId).toBe('tenant-a');
    await expect(
      electronicContractPageCrudConfig.transformSubmit?.(
        { ...values, tenantId: 'other' },
        null,
      ),
    ).rejects.toThrow('请选择唯一的所属组织');
  });

  it('全局选择多个组织时不会回退到登录组织', async () => {
    setCurrentGlobalUserOrgRecords(
      [
        { id: 'org-a', kind: 'org', tenantId: 'tenant-a' },
        { id: 'org-b', kind: 'org', tenantId: 'tenant-a' },
      ],
      true,
    );
    try {
      await expect(
        electronicContractPageCrudConfig.transformSubmit?.(
          { contractNo: 'C-multi' },
          null,
        ),
      ).rejects.toThrow('请选择唯一的所属组织');
    } finally {
      setCurrentGlobalUserOrgRecords([]);
    }
  });

  it('does not show the technical application identifier in the form or details', () => {
    const field = electronicContractPageCrudConfig.fields.find(
      (item) => item.key === 'requestNo',
    );
    expect(field).toMatchObject({
      form: false,
      detail: false,
      label: '合同申请号',
    });
    expect(field?.table).toBeUndefined();
  });

  it('keeps technical data out of the default table and edit form', () => {
    const fields = electronicContractPageCrudConfig.fields;
    expect(
      fields.filter((field) => field.table).map((field) => field.key),
    ).toEqual([
      '__tenant',
      'orgId',
      'contractNo',
      'name',
      'category',
      'templateId',
      'expireTime',
      'status',
      'createTime',
    ]);
    for (const key of [
      'fileUrl',
      'contentHash',
      'signingSubjectList',
      'sealPositionRules',
    ]) {
      expect(fields.find((field) => field.key === key)?.form).toBe(false);
    }
  });

  it('edits seal position overrides with a constrained JSON Schema form', () => {
    expect(electronicContractPageCrudConfig.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          jsonSchema: expect.objectContaining({
            properties: expect.objectContaining({
              effectivePositions: expect.objectContaining({ type: 'array' }),
            }),
          }),
          jsonSchemaMode: 'popup',
          key: 'sealPositionRules',
        }),
      ]),
    );
  });
});
