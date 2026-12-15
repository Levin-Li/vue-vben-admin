import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../../foundation/src/vendor/preferences/config';

describe('defaultPreferences immutability test', () => {
  // 创建快照，确保默认配置对象不被修改
  it('should not modify the config object', () => {
    expect(defaultPreferences).toMatchSnapshot();
  });

  it('presets card spacing while keeping the footer disabled and borderless', () => {
    expect(defaultPreferences.footer).toMatchObject({
      enable: false,
      fixed: false,
      height: 32,
      marginTop: 0,
      marginRight: 6,
      marginBottom: 6,
      marginLeft: 0,
      radiusTopLeft: 6,
      radiusTopRight: 6,
      radiusBottomRight: 6,
      radiusBottomLeft: 6,
      borderTopWidth: 0,
      borderRightWidth: 0,
      borderBottomWidth: 0,
      borderLeftWidth: 0,
    });
  });
});
