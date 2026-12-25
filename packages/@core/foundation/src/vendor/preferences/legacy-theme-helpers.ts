import type { SystemThemeSnapshot } from './system-theme';
import type { Preferences } from './types';

/** @deprecated 仅保留历史标识供旧调用方读取；该主题已退役，不再可选。 */
export const JADE_PRESET = 'clear-blue';

/** @deprecated 历史颜色常量，不会注册主题或注入任何样式。 */
export const jadeColors = {
  primary: '#008c7a',
  sidebar: '#102e32',
  base: '#f0f6f5',
};

/** @deprecated 退役后的导入兼容入口，不再改写布局。 */
export function applyJadeLayout(snapshot: SystemThemeSnapshot, upgrade = false) {
  void snapshot;
  void upgrade;
}

/** @deprecated 偏好迁移已由 PreferenceManager 统一完成，此入口保留为无操作。 */
export function upgradeJadePreferences(state: Preferences) {
  void state;
}
