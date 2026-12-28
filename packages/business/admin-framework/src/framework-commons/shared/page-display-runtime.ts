import type { CrudPageDisplayConfig } from './types';

import { resolveUiSettingRuntimeWithScope } from '../app/api/ui-setting-runtime';
import { mergeDisplaySettings } from './page-display-inheritance';
import { readDisplayRem } from './page-display-rem';

// 所有菜单按当前实际页面编码及上下文匹配，页面明确配置在最后应用。
export async function loadPageDisplayRuntime(
  code: string,
  context: string,
  pageSettings: Record<string, any> | undefined,
  refresh: boolean,
) {
  const resolution = await resolveUiSettingRuntimeWithScope(code, context, { refresh });
  const baseSettings = resolution.setting?.valueContent?.pageDisplay;
  return {
    resolution,
    baseSettings,
    config: mergeDisplaySettings(
      baseSettings ? readDisplayRem(baseSettings) : undefined,
      pageSettings ? readDisplayRem(pageSettings as Parameters<typeof readDisplayRem>[0]) : undefined,
    ) as CrudPageDisplayConfig,
  };
}
