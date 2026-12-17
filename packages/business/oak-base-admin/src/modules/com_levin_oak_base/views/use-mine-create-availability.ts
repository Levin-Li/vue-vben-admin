import { onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

/** 只有当前身份的成功响应才能开放入口，切换身份或离开页面时清除旧结果。 */
export function useMineCreateAvailability(
  permitted: () => boolean,
  query: () => Promise<boolean>,
) {
  const userStore = useUserStore();
  const available = ref(false);
  let generation = 0;
  let active = true;

  async function refresh() {
    const request = ++generation;
    available.value = false;
    // 本人建档要求登录主体本身具有租户和组织，不能使用平台用户在页面选择的租户替代。
    const user = userStore.userInfo;
    if (!active || !permitted() || !user?.tenantId || !user.orgId) return;
    try {
      const result = await query();
      if (active && request === generation) available.value = result === true;
    } catch {
      // 无法确认时保持隐藏，不能将查询失败当作不存在。
    }
  }

  watch(
    () => [
      userStore.userInfo?.id,
      userStore.userInfo?.orgId,
      userStore.userInfo?.tenantId,
      permitted(),
    ],
    refresh,
    { immediate: true },
  );
  onActivated(() => {
    active = true;
    void refresh();
  });
  onDeactivated(() => {
    active = false;
    generation++;
    available.value = false;
  });
  onBeforeUnmount(() => {
    active = false;
    generation++;
  });
  return { available, refresh };
}
