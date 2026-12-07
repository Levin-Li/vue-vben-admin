import type { CreateOakBaseAdminModuleOptions } from './module-common';

import { registerLazyOakDataAttrContract } from './api/register-lazy-data-attr-contract';
import { createOakBaseAdminModuleWithContract } from './module-common';

export type { CreateOakBaseAdminModuleOptions } from './module-common';

/** 显式选择按需字段契约的宿主入口。 */
export function createLazyOakBaseAdminModule(
  options: CreateOakBaseAdminModuleOptions = {},
) {
  return createOakBaseAdminModuleWithContract(
    options,
    registerLazyOakDataAttrContract,
  );
}
