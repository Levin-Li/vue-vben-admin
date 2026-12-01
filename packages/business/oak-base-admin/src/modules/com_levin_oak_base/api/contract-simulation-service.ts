import { RequestService, ResAuthorize, Service } from '@levin/admin-framework';

import { OAK_BASE_API_MODULE } from './_module';

/** 后端只在显式启用的本机测试环境提供此接口。 */
@Service({
  basePath: '/EContractSimulation',
  controllerClass:
    'com.levin.oak.base.controller.EContractSimulationController',
  description: '本机电子合同模拟',
  title: '电子合同',
  type: '业务数据-电子合同',
})
class ContractSimulationService extends RequestService {
  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-电子合同',
    res: '电子合同',
    action: '提交签署',
  })
  complete(data: {
    id: string;
    orgId?: string;
    ownerId?: string;
    tenantId?: string;
  }) {
    return this.post('complete', { data });
  }
}

export const contractSimulationService = new ContractSimulationService();
