import { registerDataAttrStaticIndex } from '@levin/admin-framework';

import {
  oakDataAttrIndex,
  oakDataAttrLoaders,
} from './generated-data-attr-shards';

/** 基础模块和报表均登记完整索引，类型图按需加载。 */
export function registerLazyOakDataAttrContract() {
  registerDataAttrStaticIndex(oakDataAttrIndex, oakDataAttrLoaders);
}
