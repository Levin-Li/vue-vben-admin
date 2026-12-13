interface MenuLoadFailureAccessStore {
  setAccessMenus(menus: []): void;
  setAccessRoutes(routes: []): void;
  setIsAccessChecked(isAccessChecked: boolean): void;
}

/**
 * 服务端菜单不可用时保留当前登录会话，但绝不保留或回退展示任何菜单。
 * 当前跳转结束后允许下次导航重新获取，失败不能当成授权已完成。
 */
function keepSessionWithoutMenus(accessStore: MenuLoadFailureAccessStore) {
  accessStore.setAccessMenus([]);
  accessStore.setAccessRoutes([]);
  accessStore.setIsAccessChecked(false);
}

export { keepSessionWithoutMenus };

/** 首次授权目录暂时为空或加载中断时仅再读一次，始终使用同一登录身份。 */
export async function prepareSessionMenus<
  T extends { accessibleMenus: unknown[] },
>(
  load: () => Promise<T>,
  current: () => boolean,
  pause = () => new Promise<void>((resolve) => setTimeout(resolve, 350)),
): Promise<T | undefined> {
  if (!current()) return;
  try {
    const result = await load();
    if (!current()) return;
    if (result.accessibleMenus.length > 0) return result;
  } catch (error) {
    if (!current()) return;
    const failure = error as null | {
      response?: { status?: number };
      status?: number;
    };
    const status = failure?.response?.status ?? failure?.status;
    if (status && status >= 400 && status < 500) throw error;
  }
  await pause();
  if (!current()) return;
  const result = await load();
  return current() ? result : undefined;
}
