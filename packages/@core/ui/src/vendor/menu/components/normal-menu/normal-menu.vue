<script setup lang="ts">
import type { MenuRecordRaw } from '@vben-core/foundation/typings';

import type { NormalMenuProps } from './normal-menu';

import { useNamespace } from '@vben-core/foundation/composables';
import { VbenIcon, VbenTooltip } from '@vben-core/ui/shadcn';

interface Props extends NormalMenuProps {}

defineOptions({
  name: 'NormalMenu',
});

const props = withDefaults(defineProps<Props>(), {
  activePath: '',
  collapse: false,
  menus: () => [],
  theme: 'dark',
});

const emit = defineEmits<{
  enter: [MenuRecordRaw];
  select: [MenuRecordRaw];
}>();

const { b, e, is } = useNamespace('normal-menu');

function menuIcon(menu: MenuRecordRaw) {
  return props.activePath === menu.path
    ? menu.activeIcon || menu.icon
    : menu.icon;
}

function handleSelect(menu: MenuRecordRaw) {
  if (menu.disabled) {
    return;
  }
  emit('select', menu);
}

function handleEnter(menu: MenuRecordRaw) {
  if (menu.disabled) {
    return;
  }
  emit('enter', menu);
}
</script>

<template>
  <ul
    :class="[
      theme,
      b(),
      is('collapse', collapse),
      is(theme, true),
      is('rounded', rounded),
    ]"
    class="relative"
  >
    <template v-for="menu in menus" :key="menu.path">
      <li
        :class="[
          e('item'),
          is('active', activePath === menu.path),
          is('disabled', menu.disabled),
        ]"
        :aria-label="menu.name"
        @click="() => handleSelect(menu)"
        @mouseenter="() => handleEnter(menu)"
      >
        <VbenTooltip v-if="collapse" :content-class="[theme]" side="right">
          <template #trigger>
            <div class="vben-normal-menu__collapsed-trigger">
              <VbenIcon :class="e('icon')" :icon="menuIcon(menu)" fallback />
            </div>
          </template>
          {{ menu.name }}
        </VbenTooltip>
        <template v-else>
          <VbenIcon :class="e('icon')" :icon="menuIcon(menu)" fallback />
          <span :class="e('name')" class="truncate"> {{ menu.name }}</span>
        </template>
      </li>
    </template>
  </ul>
</template>
<style lang="scss" scoped>
$namespace: vben;

.#{$namespace}-normal-menu {
  --menu-unit: calc(var(--font-size-sidebar-menu, 0.875rem) / 0.875);
  --menu-item-margin-y: var(--sidebar-menu-item-gap, 0.25rem);
  --menu-item-margin-x: 0px;
  --menu-item-padding-y: calc(0.5625 * var(--menu-unit));
  --menu-item-padding-x: 0px;
  --menu-item-radius: 0px;

  /* 建立独立布局上下文，防止首项外边距塌陷造成虚假溢出。 */
  display: flow-root;
  height: calc(100% - 0.25rem);

  &.is-rounded {
    --menu-item-radius: 0.375rem;
    --menu-item-margin-x: 0.5rem;
  }

  &.is-dark {
    .#{$namespace}-normal-menu__item {
      @apply text-foreground/80;
      // color: hsl(var(--foreground) / 80%);

      &:not(.is-active):hover {
        background-color: hsl(
          var(--sidebar-menu-hover-background-color, var(--accent))
        ) !important;
        @apply text-foreground;
      }

      &.is-active {
        background-color: var(
          --sidebar-menu-active-background-color,
          hsl(var(--accent))
        ) !important;
        color: var(
          --sidebar-menu-active-color,
          hsl(var(--accent-foreground))
        ) !important;

        .#{$namespace}-normal-menu__name,
        .#{$namespace}-normal-menu__icon {
          color: inherit !important;
        }
      }
    }
  }

  &.is-collapse {
    .#{$namespace}-normal-menu__name {
      width: 0;
      height: 0;
      margin-top: 0;
      overflow: hidden;
      opacity: 0;
    }

    .#{$namespace}-normal-menu__icon {
      font-size: calc(var(--menu-unit) * 1.25);
    }
  }

  &__item {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    // max-width: 64px;
    // max-height: 64px;
    padding: var(--menu-item-padding-y) var(--menu-item-padding-x);
    margin: var(--menu-item-margin-y) var(--menu-item-margin-x);
    color: hsl(var(--foreground) / 90%);
    cursor: pointer;
    border-radius: var(--menu-item-radius);
    transition:
      background 0.15s ease,
      padding 0.15s ease,
      border-color 0.15s ease;

    &.is-active {
      @apply bg-primary text-primary dark:bg-accent;

      .#{$namespace}-normal-menu__name,
      .#{$namespace}-normal-menu__icon {
        @apply text-primary-foreground font-semibold;
      }
    }

    &.is-disabled {
      cursor: not-allowed;
      opacity: 0.35;
    }

    &:not(.is-active):not(.is-disabled):hover {
      @apply bg-heavy text-primary dark:bg-accent dark:text-foreground;
    }

    &:not(.is-disabled):hover {
      .#{$namespace}-normal-menu__icon {
        transform: scale(1.2);
      }
    }
  }

  &__icon {
    width: calc(var(--menu-unit) * 1.25);
    height: calc(var(--menu-unit) * 1.25);
    font-size: calc(var(--menu-unit) * 1.25);
    transition: all 0.25s ease;
  }

  &__collapsed-trigger {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
  }

  &__name {
    width: 100%;
    margin-top: calc(var(--menu-unit) * 0.5);
    margin-bottom: 0;
    font-size: var(--font-size-sidebar-menu);
    font-weight: 400;
    text-align: center;
    transition: all 0.25s ease;
  }
}
</style>
