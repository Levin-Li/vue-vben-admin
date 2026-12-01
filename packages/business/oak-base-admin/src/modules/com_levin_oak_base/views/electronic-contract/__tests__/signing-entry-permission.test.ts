import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { describe, expect, it } from 'vitest';

import { contractSimulationService } from '../../../api/contract-simulation-service';
import { electronicContractService } from '../../../api/electronic-contract-service';

describe('电子合同签署入口权限', () => {
  it('requires the signed-contract download permission', () => {
    expect(
      buildApiMethodPermissions(
        electronicContractService,
        'downloadSignedFile',
      ),
    ).toEqual(['com.levin.oak.base:业务数据-电子合同::下载已签文件']);
  });
  it('requires contract submit permission for local simulation completion', () => {
    expect(
      buildApiMethodPermissions(contractSimulationService, 'complete'),
    ).toEqual(['com.levin.oak.base:业务数据-电子合同:电子合同:提交签署']);
  });
  it('uses the dedicated action instead of ordinary detail access', () => {
    expect(
      buildApiMethodPermissions(electronicContractService, 'signingEntry'),
    ).toEqual(['com.levin.oak.base:业务数据-电子合同:电子合同:领取签署入口']);
  });

  it('uses the dedicated onboarding permission for all merchant service actions', () => {
    for (const method of [
      'openPlatformService',
      'platformServiceStatus',
      'refreshPlatformService',
    ] as const) {
      expect(
        buildApiMethodPermissions(electronicContractService, method),
      ).toEqual([
        'com.levin.oak.base:业务数据-电子合同:电子合同:开通电子合同服务',
      ]);
    }
  });

  it('requires the dedicated status query permission', () => {
    expect(
      buildApiMethodPermissions(electronicContractService, 'syncSigningStatus'),
    ).toEqual(['com.levin.oak.base:业务数据-电子合同:电子合同:查询签署状态']);
  });

  it('requires the dedicated resume permission', () => {
    expect(
      buildApiMethodPermissions(
        electronicContractService,
        'resumePlatformSigning',
      ),
    ).toEqual(['com.levin.oak.base:业务数据-电子合同:电子合同:继续签署申请']);
  });

  it('requires the same dedicated permission for every own-service operation', () => {
    for (const method of [
      'ownServiceSettings',
      'createOwnServiceSettings',
      'updateOwnServiceSettings',
      'setOwnServiceEnabled',
    ] as const) {
      expect(
        buildApiMethodPermissions(electronicContractService, method),
      ).toEqual([
        'com.levin.oak.base:业务数据-电子合同:电子合同:管理自有电子合同服务',
      ]);
    }
  });
});
