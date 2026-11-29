import type { DataAttrStaticContract } from '@levin/admin-framework';

import { registerDataAttrStaticContract } from '@levin/admin-framework';

import contractJson from './data-attr-contract.json?raw';
import reportContractJson from './report-data-attr-contract.json?raw';

/** 安装构建阶段核对的 API 字段声明；不读取用户许可或发起 HTTP 请求。 */
export function registerOakDataAttrContract() {
  registerDataAttrStaticContract(JSON.parse(contractJson) as DataAttrStaticContract);
  // 报表控制器默认关闭，独立声明保证仍能在开发期登记其字段契约。
  registerDataAttrStaticContract(JSON.parse(reportContractJson) as DataAttrStaticContract);
}
