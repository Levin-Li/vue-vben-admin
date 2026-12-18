<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { Plus } from '@vben/runtime/icons';
import { toDesignRem } from '@vben-core/foundation/shared/utils';
import Menu from '../../../../../packages/@core/ui/src/vendor/menu/menu.vue';
import NormalMenu from '../../../../../packages/@core/ui/src/vendor/menu/components/normal-menu/normal-menu.vue';
import Content from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/layout/content.vue';
import Header from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/layout/header.vue';
import Tabbar from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/layout/tabbar.vue';
import Footer from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/layout/footer.vue';
import Sidebar from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/layout/sidebar.vue';
import RemGrowth from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/theme/rem-growth.vue';
import Radius from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/theme/radius.vue';
import FontScale from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/theme/font-scale.vue';
const settings = reactive({
  width: 260,
  gap: 8,
  margin: 6,
  radius: 6,
  border: 1,
  cap: 24,
  font: 0.875,
  ...JSON.parse(localStorage.getItem('pref-demo') || '{}'),
});
watch(settings, () =>
  localStorage.setItem('pref-demo', JSON.stringify(settings)),
);
const collapsed = ref(false);
const menus = [
  { name: '一级菜单', path: '/first', icon: Plus },
  {
    name: '二级入口',
    path: '/second',
    icon: Plus,
    children: [{ name: '测试', path: '/test', icon: Plus }],
  },
];
</script>
<template>
  <div class="flex gap-4">
    <section style="width: 25rem" id="prefs">
      <Sidebar
        :disabled="false"
        :sidebar-enable="true"
        :sidebar-margin-right="8"
        :sidebar-margin-bottom="6"
        :sidebar-margin-left="6"
        :sidebar-radius-top-right="6"
        :sidebar-radius-bottom-left="6"
        :sidebar-radius-bottom-right="6"
        :sidebar-border-right-width="0"
        :sidebar-border-bottom-width="0"
        :sidebar-border-left-width="0"
        :sidebar-buttons="[]"
        current-layout="sidebar-mixed-nav"
        :sidebar-mixed-menu-gap="1"
        v-model:sidebar-width="settings.width"
        v-model:sidebar-menu-item-gap="settings.gap"
        v-model:sidebar-margin-top="settings.margin"
        v-model:sidebar-radius-top-left="settings.radius"
        v-model:sidebar-border-top-width="settings.border"
      />
      <div id="scale"><FontScale v-model="settings.font" /></div>
      <div id="growth">
        <RemGrowth :percent="75" v-model:max-px="settings.cap" />
      </div>
      <div id="radius"><Radius /></div>
      <div id="header">
        <Header :disabled="false" :header-enable="true" :header-height="60" />
      </div>
      <div id="tabs">
        <Tabbar
          :disabled="false"
          :tabbar-enable="true"
          :tabbar-height="48"
          :tabbar-max-count="15"
        />
      </div>
      <div id="footer">
        <Footer :footer-enable="true" :footer-height="40" />
      </div>
      <div id="content"><Content :content-margin-top="8" /></div>
    </section>
    <aside
      class="bg-sidebar"
      :style="{
        '--sidebar-menu-item-gap': toDesignRem(settings.gap),
        '--font-size-sidebar-menu': settings.font + 'rem',
        '--menu-font-size': 'var(--font-size-sidebar-menu)',
        width: toDesignRem(settings.width),
      }"
    >
      <Menu theme="light" :menus="menus" :collapse="collapsed" mode="vertical" />
      <NormalMenu theme="light" :menus="menus" />
      <button id="toggle" @click="collapsed = !collapsed">折叠</button>
    </aside>
  </div>
</template>
