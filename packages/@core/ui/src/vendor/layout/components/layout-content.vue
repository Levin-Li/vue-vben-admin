<script setup lang="ts">
import type { CSSProperties } from 'vue';

import type { ContentCompactType } from '@vben-core/foundation/typings';

import { computed } from 'vue';

import { useLayoutContentStyle } from '@vben-core/foundation/composables';
import { Slot } from '@vben-core/ui/shadcn';

import { toDesignRem, toFixedPx } from '@vben-core/foundation/shared/utils';

interface Props {
  /**
   * 内容区域定宽
   */
  contentCompact: ContentCompactType;
  /**
   * 定宽布局宽度
   */
  contentCompactWidth: number;
  /** 内容区域背景色 */
  backgroundColor?: string;
  /** 固定顶栏预留的结构性偏移 */
  offsetTop?: number;
  padding: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  radiusTopLeft?: number;
  radiusTopRight?: number;
  radiusBottomRight?: number;
  radiusBottomLeft?: number;
  borderTopWidth?: number;
  borderRightWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
}

const props = withDefaults(defineProps<Props>(), {
  backgroundColor: 'transparent',
  borderBottomWidth: 0,
  borderLeftWidth: 0,
  borderRightWidth: 0,
  borderTopWidth: 0,
  offsetTop: 0,
  radiusTopLeft: 0,
  radiusTopRight: 0,
  radiusBottomRight: 0,
  radiusBottomLeft: 0,
});

// @ts-expect-error unused
const { contentElement, overlayStyle } = useLayoutContentStyle();

const style = computed((): CSSProperties => {
  const {
    contentCompact,
    offsetTop,
    padding,
    marginBottom,
    marginLeft,
    marginRight,
    marginTop,
    radiusTopLeft,
    radiusTopRight,
    radiusBottomRight,
    radiusBottomLeft,
    borderTopWidth,
    borderRightWidth,
    borderBottomWidth,
    borderLeftWidth,
  } = props;

  const keepCompactCentered =
    contentCompact === 'compact' && marginLeft === 0 && marginRight === 0;
  const compactStyle: CSSProperties =
    contentCompact === 'compact'
      ? { width: toDesignRem(props.contentCompactWidth) }
      : {};

  return {
    ...compactStyle,
    flex: 1,
    minHeight: 0,
    backgroundColor: props.backgroundColor,
    boxSizing: 'border-box',
    borderColor: 'hsl(var(--border))',
    borderStyle: 'solid',
    borderTopWidth: toFixedPx(borderTopWidth),
    borderRightWidth: toFixedPx(borderRightWidth),
    borderBottomWidth: toFixedPx(borderBottomWidth),
    borderLeftWidth: toFixedPx(borderLeftWidth),
    borderRadius: [
      radiusTopLeft,
      radiusTopRight,
      radiusBottomRight,
      radiusBottomLeft,
    ].map(toDesignRem).join(' '),
    padding: toDesignRem(padding),
    marginBottom: toDesignRem(marginBottom),
    marginLeft: keepCompactCentered ? 'auto' : toDesignRem(marginLeft),
    marginRight: keepCompactCentered ? 'auto' : toDesignRem(marginRight),
    marginTop: toDesignRem(offsetTop + marginTop),
    overflowX: 'hidden',
    overflowY: 'auto',
  };
});
</script>

<template>
  <main ref="contentElement" :style="style" class="relative">
    <Slot :style="overlayStyle">
      <slot name="overlay"></slot>
    </Slot>
    <slot></slot>
  </main>
</template>
