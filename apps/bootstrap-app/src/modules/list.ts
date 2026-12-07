import type { AdminFrontendModule } from '@levin/admin-framework';

import { createLazyOakBaseAdminModule } from '@levin/oak-base-admin/lazy';

export const enabledFrontendModules: AdminFrontendModule[] = [
  createLazyOakBaseAdminModule(),
];
