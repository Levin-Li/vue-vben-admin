<script lang="ts" setup>
import { $t } from '@vben/runtime/locales';
import { Settings } from '@vben/runtime/icons';

import { VbenIconButton } from '@vben-core/ui/shadcn';

import Preferences from './preferences.vue';
</script>
<template>
  <Preferences>
    <VbenIconButton
      :aria-label="$t('preferences.title')"
      class="hover:animate-[shrink_0.3s_ease-in-out]"
    >
      <Settings class="text-foreground size-4" />
    </VbenIconButton>
  </Preferences>
</template>
