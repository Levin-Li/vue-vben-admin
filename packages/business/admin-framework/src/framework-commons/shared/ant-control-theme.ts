import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';

import { theme } from 'ant-design-vue';

import { antTypography } from './ant-typography';

// 在设计基准上推导各档圆角与行高，避免 Ant 的固定半径上限和固定高度增量影响大字号。
function dimensions(compact: boolean): typeof theme.defaultAlgorithm {
  return (seed) => {
    const scale = seed.sizeUnit / theme.defaultSeed.sizeUnit;
    const design = {
      ...seed,
      borderRadius: seed.borderRadius / scale,
      controlHeight: theme.defaultSeed.controlHeight,
      fontSize: theme.defaultSeed.fontSize,
    };
    // sizeUnit 已随根字号变化，内外边距交给 Ant 按普通或紧凑模式生成。
    const normal = theme.defaultAlgorithm(design);
    const base = compact ? theme.compactAlgorithm(design, normal) : normal;
    const font = seed.fontSize / design.fontSize;
    const height = seed.controlHeight / design.controlHeight;
    return {
      ...base,
      fontSize: seed.fontSize,
      lineHeight: normal.lineHeight,
      fontSizeSM: base.fontSizeSM * font,
      fontSizeLG: base.fontSizeLG * font,
      fontSizeXL: base.fontSizeXL * font,
      fontSizeHeading1: base.fontSizeHeading1 * font,
      fontSizeHeading2: base.fontSizeHeading2 * font,
      fontSizeHeading3: base.fontSizeHeading3 * font,
      fontSizeHeading4: base.fontSizeHeading4 * font,
      fontSizeHeading5: base.fontSizeHeading5 * font,
      controlHeight: base.controlHeight * height,
      controlHeightXS: base.controlHeightXS * height,
      controlHeightSM: base.controlHeightSM * height,
      controlHeightLG: base.controlHeightLG * height,
      borderRadius: seed.borderRadius,
      borderRadiusXS: base.borderRadiusXS * scale,
      borderRadiusSM: base.borderRadiusSM * scale,
      borderRadiusLG: base.borderRadiusLG * scale,
      borderRadiusOuter: base.borderRadiusOuter * scale,
    };
  };
}

const normalDimensions = dimensions(false);
const compactDimensions = dimensions(true);

export function antControlTheme(
  root: number,
  minimum: number | undefined,
  compact: boolean,
) {
  const scale = Number.isFinite(root) && root > 0 ? root / DESIGN_ROOT_SIZE : 1;
  // Ant 主题 API 接收布局像素，2.25rem 按实际根字号换算；不改全局按钮和多行文本行数。
  const singleLine = { controlHeight: 2.25 * DESIGN_ROOT_SIZE * scale };
  return {
    algorithm: compact ? compactDimensions : normalDimensions,
    token: {
      ...antTypography(root, minimum),
      sizeUnit: theme.defaultSeed.sizeUnit * scale,
      controlPaddingHorizontal: 12 * scale,
      controlPaddingHorizontalSM: 8 * scale,
    },
    components: {
      Form: { ...singleLine },
      // 紧凑输入框两侧有固定的最小垂直留白。按 14 字号配 20 行高，避免高于同排按钮。
      Input: { ...singleLine, ...(compact ? { lineHeight: 20 / 14 } : {}) },
      AutoComplete: { ...singleLine },
      Mentions: { ...singleLine, dropdownHeight: 250 * scale, controlItemWidth: 100 * scale },
      Select: { ...singleLine },
      TreeSelect: { ...singleLine },
      Calendar: {
        yearControlWidth: 80 * scale,
        monthControlWidth: 70 * scale,
        miniContentHeight: 256 * scale,
      },
      Slider: { railSize: 4 * scale, dotSize: 8 * scale },
      Transfer: {
        listHeight: 200 * scale,
        listWidth: 180 * scale,
        listWidthLG: 250 * scale,
      },
      Steps: { descriptionWidth: 140 * scale },
      Message: { height: 150 * scale },
      Notification: { width: 384 * scale },
      Menu: { dropdownWidth: 160 * scale },
      Result: { imageWidth: 250 * scale, imageHeight: 295 * scale },
      Spin: { contentHeight: 400 * scale },
      List: { contentWidth: 220 * scale },
      InputNumber: { ...singleLine, controlWidth: 90 * scale },
      Cascader: {
        ...singleLine,
        controlWidth: 184 * scale,
        controlItemWidth: 111 * scale,
        dropdownHeight: 180 * scale,
      },
      DatePicker: {
        ...singleLine,
        presetsWidth: 120 * scale,
        presetsMaxWidth: 200 * scale,
      },
    },
  };
}
