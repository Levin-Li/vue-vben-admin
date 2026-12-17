<script setup lang="ts">
import { toDesignRem } from '@vben-core/foundation/shared/utils';
import type {
  AvatarFallbackProps,
  AvatarImageProps,
  AvatarRootProps,
} from 'reka-ui';

import type { CSSProperties } from 'vue';

import type { ClassType } from '@vben-core/foundation/typings';

import { computed } from 'vue';

import { UserRound } from 'lucide-vue-next';

import { Avatar, AvatarFallback, AvatarImage } from '../../ui';

interface Props extends AvatarFallbackProps, AvatarImageProps, AvatarRootProps {
  alt?: string;
  class?: ClassType;
  dot?: boolean;
  dotClass?: ClassType;
  fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';
  size?: number;
}

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(defineProps<Props>(), {
  alt: 'avatar',
  as: 'button',
  dot: false,
  dotClass: 'bg-green-500',
  fit: 'cover',
});

const imageStyle = computed<CSSProperties>(() => {
  const { fit } = props;
  if (fit) {
    return { objectFit: fit };
  }
  return {};
});

const rootStyle = computed(() => {
  return props.size !== undefined && props.size > 0
    ? {
        height: toDesignRem(props.size),
        width: toDesignRem(props.size),
      }
    : {};
});
</script>

<template>
  <div
    :class="props.class"
    :style="rootStyle"
    class="relative flex flex-shrink-0 items-center"
  >
    <Avatar :class="props.class" class="size-full">
      <AvatarImage :alt="alt" :src="src" :style="imageStyle" />
      <AvatarFallback class="bg-muted text-muted-foreground">
        <UserRound aria-hidden="true" class="size-1/2" />
      </AvatarFallback>
    </Avatar>
    <span
      v-if="dot"
      :class="dotClass"
      class="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background"
    >
    </span>
  </div>
</template>
