import type { AdminFrontendModule } from '@levin/admin-framework';

import { collectAdminModuleLocales as root } from '@levin/admin-framework';
import { collectAdminModuleLocales as commons } from '@levin/admin-framework/framework-commons';
import { collectAdminModuleLocales as original } from '@levin/admin-framework/framework-commons/locale-utils';
import { collectAdminModuleLocales as contract } from '@levin/admin-framework/framework-commons/module-contract';

const modules: AdminFrontendModule[] = [
  { name: 'base', title: 'Base', locales: { en: { title: 'Home' } } },
];
if (root !== original || commons !== original || contract !== original) {
  throw new Error('语言资源收集函数必须保持同一绑定');
}
const messages = commons([
  ...modules,
  { name: 'addon', title: 'Addon', locales: { zh: { title: '首页' } } },
]);
if (messages.en?.title !== 'Home' || messages.zh?.title !== '首页') {
  throw new Error('公开入口未正确合并语言资源');
}
