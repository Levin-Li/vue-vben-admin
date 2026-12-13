import type { Component } from 'vue';

import { shallowRef } from 'vue';

// 可选业务面板由宿主安装。公共个人中心不引入工作流业务包，也不保存用户数据。
export const profileArrangements = shallowRef<Component>();
export function registerProfileArrangements(panel: Component) {
  profileArrangements.value = panel;
}
