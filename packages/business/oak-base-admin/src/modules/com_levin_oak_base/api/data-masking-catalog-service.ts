import type { MaskingEntityCatalogItem } from './data-masking-setting-service';

import { RequestService, ResAuthorize, Service } from '@levin/admin-framework';

import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/DataMaskingSetting',
  controllerClass: 'com.levin.oak.base.controller.DataMaskingCatalogController',
  description: '平台超管读取实体字段目录',
  title: '数据脱敏设置',
  type: '平台数据-数据脱敏设置',
})
export class DataMaskingCatalogService extends RequestService {
  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  // 实体字段目录由服务端依据模型注解与已注册接口生成。
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-数据脱敏设置',
    action: '读取实体字段脱敏覆盖目录',
  })
  async entityCatalog(): Promise<MaskingEntityCatalogItem[]> {
    return this.get('entityCatalog');
  }
}

export const dataMaskingCatalogService = new DataMaskingCatalogService();
