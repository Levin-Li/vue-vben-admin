import { defineOverridesPreferences } from '@vben-core/foundation/preferences';

/**
 * @description 项目配置文件
 * 只需要覆盖项目中的一部分配置，不需要的配置不用覆盖，会自动使用默认配置
 * !!! 更改配置后请清空缓存，否则可能不生效
 */
const configuredAccessMode = 'backend' as const;

export const overridesPreferences = defineOverridesPreferences({
  // overrides
  app: {
    accessMode: configuredAccessMode,
    defaultHomePath: '/clob/V1/index',
    name: import.meta.env.VITE_APP_TITLE,
  },
});

/** 入口指定的菜单授权模式不可被旧浏览器偏好覆盖。 */
export function ensureConfiguredAccessMode(
  current: string,
  update: (value: { app: { accessMode: 'backend' } }) => void,
) {
  if (current !== configuredAccessMode) update({ app: { accessMode: configuredAccessMode } });
}
