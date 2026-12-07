import type { CreateOakBaseAdminModuleOptions } from './module-common';

import { registerOakDataAttrContract } from './api/register-data-attr-contract';
import { createOakBaseAdminModuleWithContract } from './module-common';

export type { CreateOakBaseAdminModuleOptions } from './module-common';

/** 保持旧入口同步登记完整契约，兼容下游同步查询。 */
export function createOakBaseAdminModule(
  options: CreateOakBaseAdminModuleOptions = {},
) {
  return createOakBaseAdminModuleWithContract(
    options,
    registerOakDataAttrContract,
  );
}

export const oakBaseAdminModule = createOakBaseAdminModule();
