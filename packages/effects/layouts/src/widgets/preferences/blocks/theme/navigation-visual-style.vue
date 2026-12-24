<script setup lang="ts">
import { computed } from 'vue';
import { preferences, updatePreferences, surfaceGradientValue } from '@vben-core/foundation/preferences';
import type { GradientTarget } from '@vben-core/foundation/preferences';

import { Switch } from '@vben-core/ui/shadcn';

import SwitchItem from '../switch-item.vue';

defineOptions({
  name: 'PreferenceNavigationVisualStyle',
});

const props = defineProps<{ disabled?: boolean }>();

const navigationGradientEnabled = defineModel<boolean>(
  'navigationGradientEnabled',
);
const navigationGradientStartColor = defineModel<string>(
  'navigationGradientStartColor',
);
const navigationGradientStartColorEnabled = defineModel<boolean>(
  'navigationGradientStartColorEnabled',
);
const navigationGradientTransitionColor = defineModel<string>(
  'navigationGradientTransitionColor',
);
const navigationGradientTransitionColorEnabled = defineModel<boolean>(
  'navigationGradientTransitionColorEnabled',
);
const navigationGradientEndColor = defineModel<string>(
  'navigationGradientEndColor',
);
const navigationGradientCrudToolbarEnabled = defineModel<boolean>(
  'navigationGradientCrudToolbarEnabled',
);
const navigationGradientCrudHeaderEnabled = defineModel<boolean>(
  'navigationGradientCrudHeaderEnabled',
);
const navigationGradientCrudTableEnabled = defineModel<boolean>(
  'navigationGradientCrudTableEnabled',
);
const navigationGradientCrudRowsEnabled = defineModel<boolean>(
  'navigationGradientCrudRowsEnabled',
);
defineModel<boolean>(
  'navigationGradientSidebarEnabled',
);
defineModel<boolean>(
  'navigationGradientHeaderEnabled',
);
defineModel<boolean>(
  'navigationGradientTabbarEnabled',
);
const navigationGradientCrudQueryEnabled = defineModel<boolean>(
  'navigationGradientCrudQueryEnabled',
);
const navigationGradientCrudCreateFormEnabled = defineModel<boolean>(
  'navigationGradientCrudCreateFormEnabled',
);
const navigationGradientCrudEditFormEnabled = defineModel<boolean>(
  'navigationGradientCrudEditFormEnabled',
);
const navigationGradientCrudDetailFormEnabled = defineModel<boolean>(
  'navigationGradientCrudDetailFormEnabled',
);
const emit = defineEmits<{
  openColorSettings: [
    target: 'gradientStart' | 'gradientEnd' | 'gradientTransition',
  ];
}>();

function regionToggle(target:GradientTarget) {
  return computed({
    get:()=>!props.disabled && preferences.navigation.gradientEnabled && surfaceGradientValue(preferences,target).enabled,
    set:(enabled:boolean)=>updatePreferences({theme:{surfaceGradients:{[target]:{...surfaceGradientValue(preferences,target),enabled}}}}),
  });
}
const sidebarGradientEnabled = regionToggle('sidebar');
const headerGradientEnabled = regionToggle('header');
const tabbarGradientEnabled = regionToggle('tabbarBackground');
const crudHeaderGradientEnabled = computed({
  get: () => navigationGradientCrudHeaderEnabled.value !== false,
  set: (value: boolean) => {
    navigationGradientCrudHeaderEnabled.value = value;
  },
});
</script>

<template>
  <SwitchItem v-model="navigationGradientEnabled" :disabled="disabled">开启渐变</SwitchItem>
  <template v-if="navigationGradientEnabled">
    <!-- 起始色和过渡色可直接选取，点击即启用自定义颜色。 -->
    <div class="gradient-colors-row">
      <span>起始色</span>
      <div class="gradient-color-controls">
        <button
          v-if="navigationGradientStartColorEnabled"
          type="button"
          class="gradient-follow"
          @click="navigationGradientStartColorEnabled = false"
        >
          跟随区域背景
        </button>
        <span v-else class="gradient-following">跟随区域背景</span>
        <button
          aria-label="起始色"
          title="设置起始色"
          class="gradient-color-preview"
          type="button"
          @click="
            navigationGradientStartColorEnabled = true;
            emit('openColorSettings', 'gradientStart');
          "
        >
          <span
            :style="{ backgroundColor: navigationGradientStartColor }"
          ></span>
        </button>
      </div>
    </div>
    <div class="gradient-colors-row">
      <span>过渡色</span>
      <div class="gradient-color-controls">
        <Switch
            :disabled="disabled"
          v-model="navigationGradientTransitionColorEnabled"
          aria-label="过渡色开关"
        />
        <button
          aria-label="过渡色"
          title="设置过渡色"
          class="gradient-color-preview"
          type="button"
          @click="
            navigationGradientTransitionColorEnabled = true;
            emit('openColorSettings', 'gradientTransition');
          "
        >
          <span
            :style="{ backgroundColor: navigationGradientTransitionColor }"
          ></span>
        </button>
      </div>
    </div>
    <div class="gradient-colors-row">
      <span>最终色</span>
      <button
        aria-label="最终色"
        title="设置最终色"
        class="gradient-color-preview"
        type="button"
        @click="emit('openColorSettings', 'gradientEnd')"
      >
        <span :style="{ backgroundColor: navigationGradientEndColor }"></span>
      </button>
    </div>
    <p class="gradient-help">
      从起始色经可选过渡色到最终色，大致由左上向右下渐变。
    </p>
    <div class="gradient-colors-row">
      <span>表格</span>
      <div class="gradient-table-controls">
        <label>
          <span>工具栏</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudToolbarEnabled"
            aria-label="工具栏渐变"
          />
        </label>
        <label>
          <span>表头</span>
          <Switch :disabled="disabled" v-model="crudHeaderGradientEnabled" aria-label="表头渐变" />
        </label>
        <label>
          <span>整表</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudTableEnabled"
            aria-label="整个表格渐变"
          />
        </label>
        <label>
          <span>表行</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudRowsEnabled"
            aria-label="表行渐变"
          />
        </label>
      </div>
    </div>
    <div class="gradient-colors-row gradient-sub-row">
      <span>表单</span>
      <div class="gradient-table-controls">
        <label>
          <span>查询</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudQueryEnabled"
            aria-label="查询面板渐变"
          />
        </label>
        <label>
          <span>新增</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudCreateFormEnabled"
            aria-label="新增表单渐变"
          />
        </label>
        <label>
          <span>编辑</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudEditFormEnabled"
            aria-label="编辑表单渐变"
          />
        </label>
        <label>
          <span>详情</span>
          <Switch
            :disabled="disabled"
            v-model="navigationGradientCrudDetailFormEnabled"
            aria-label="详情表单渐变"
          />
        </label>
      </div>
    </div>
    <div class="gradient-colors-row">
      <span>布局渐变</span>
      <div class="gradient-table-controls">
        <label>
          <span>侧边栏</span>
          <Switch :disabled="disabled" v-model="sidebarGradientEnabled" aria-label="侧边栏渐变" />
        </label>
        <label>
          <span>顶栏</span>
          <Switch :disabled="disabled" v-model="headerGradientEnabled" aria-label="顶栏渐变" />
        </label>
        <label>
          <span>标签栏</span>
          <Switch :disabled="disabled" v-model="tabbarGradientEnabled" aria-label="标签栏渐变" />
        </label>
      </div>
    </div>
  </template>
</template>

<style scoped>
.gradient-help {
  width: 100%;
  padding: 0 0.5rem 0.5rem;
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
}
.gradient-follow,
.gradient-following {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}
.gradient-follow {
  cursor: pointer;
  text-decoration: underline;
}
.gradient-colors-row {
  align-items: center;
  display: flex;
  font-size: 0.875rem;
  justify-content: space-between;
  margin: 0.25rem 0.5rem 0.5rem;
  width: calc(100% - 1rem);
}

.gradient-color-controls {
  align-items: center;
  display: flex;
  gap: 0.75rem;
  margin-left: auto;
}

.gradient-color-preview {
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  cursor: pointer;
  height: 1.75rem;
  overflow: hidden;
  padding: 0;
  width: 3.5rem;
}

.gradient-color-preview span {
  display: block;
  height: 100%;
  width: 100%;
}

.gradient-color-preview--disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.gradient-transition-toggle {
  align-items: center;
  display: flex;
  font-size: 0.75rem;
  gap: 0.375rem;
  white-space: nowrap;
}

.gradient-table-controls {
  align-items: center;
  display: flex;
  font-size: 0.75rem;
  gap: 0.625rem;
  margin-left: auto;
}

.gradient-table-controls label {
  align-items: center;
  display: flex;
  gap: 0.25rem;
  white-space: nowrap;
}

.gradient-sub-row {
  margin-top: -0.25rem;
}
</style>
