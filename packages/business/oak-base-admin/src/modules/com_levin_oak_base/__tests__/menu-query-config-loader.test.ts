import { expect, it } from 'vitest';

import { oakBaseQueryConfigLoaders } from '../query-config-loaders';

it('客户页面的固定查询条件可以读取该页面的静态查询配置', async () => {
  const loader = oakBaseQueryConfigLoaders[
    '/system/com_levin_oak_base/customer/index.vue'
  ];
  expect(typeof loader).toBe('function');
  const config = await loader!();
  expect(config.fields.some((field) => field.search === true)).toBe(true);
});
