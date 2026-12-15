<script setup lang="ts">
import type { Props } from './types';

import { computed } from 'vue';

import { preferences } from '@vben-core/foundation/preferences';
import {
  Card,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  VbenAvatar,
} from '@vben-core/ui/shadcn';

import { useMediaQuery } from '@vueuse/core';

import { Page } from '../../components';

defineOptions({
  name: 'ProfileUI',
});

const props = withDefaults(defineProps<Props>(), {
  title: '关于项目',
  tabs: () => [],
});

const tabsValue = defineModel<string>('modelValue');
const isDesktop = useMediaQuery('(min-width: 768px)');
const displayName = computed(
  () => props.userInfo?.realName || props.userInfo?.username || '',
);
const secondaryAccount = computed(() => {
  const username = props.userInfo?.username || '';
  return username && username !== displayName.value ? username : '';
});
</script>
<template>
  <Page auto-content-height>
    <div
      data-testid="profile-layout"
      class="flex h-full w-full min-w-0 flex-col gap-4 md:flex-row"
    >
      <Card
        data-testid="profile-navigation"
        class="w-full min-w-0 shrink-0 md:w-[clamp(13.75rem,22vw,17.5rem)]"
      >
        <div
          class="mt-4 flex flex-col items-center justify-center gap-2 px-4 md:h-40 md:gap-4"
        >
          <slot name="avatar" :user-info="userInfo">
            <VbenAvatar
              :src="userInfo?.avatar ?? preferences.app.defaultAvatar"
              class="size-16 md:size-20"
            />
          </slot>
          <span
            class="w-full truncate text-center text-lg font-semibold"
            :title="displayName"
          >
            {{ displayName }}
          </span>
          <span
            v-if="secondaryAccount"
            class="text-foreground/80 w-full truncate text-center text-sm"
            :title="secondaryAccount"
          >
            {{ secondaryAccount }}
          </span>
        </div>
        <Separator class="my-4" />
        <Tabs
          v-model="tabsValue"
          :orientation="isDesktop ? 'vertical' : 'horizontal'"
          class="m-4"
        >
          <TabsList
            class="bg-card grid h-auto w-full grid-cols-2 gap-1 md:grid-cols-1"
          >
            <TabsTrigger
              v-for="tab in tabs"
              :key="tab.value"
              :value="tab.value"
              class="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground h-10 min-w-0 justify-start whitespace-normal text-left md:h-12"
            >
              {{ tab.label }}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Card>
      <Card data-testid="profile-content" class="min-w-0 flex-1 p-4 md:p-8">
        <slot name="content"></slot>
      </Card>
    </div>
  </Page>
</template>
