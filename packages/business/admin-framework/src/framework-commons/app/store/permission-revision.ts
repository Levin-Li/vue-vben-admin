/** 版本只提示重新读取当前身份，不能从响应头推断任何许可。 */
export function permissionRevision(refresh: () => Promise<void>) {
  let state: undefined | {
    token: string;
    catalog: number;
    user: number;
    dirty: boolean;
    pending?: Promise<void>;
  };

  function observe(token: string, raw: string) {
    if (!token || !/^\d+\.\d+$/.test(raw)) return;
    const [catalog = 0, user = 0] = raw.split('.').map(Number);
    if (!Number.isSafeInteger(catalog) || !Number.isSafeInteger(user)) return;
    if (state?.token !== token) {
      state = {token, catalog, user, dirty: false};
      return;
    }
    const current = state;
    if (catalog > current.catalog || user > current.user) {
      current.catalog = Math.max(current.catalog, catalog);
      current.user = Math.max(current.user, user);
      current.dirty = true;
    }
    if (!current.dirty || current.pending) return current.pending;
    current.pending = Promise.resolve().then(async () => {
      while (state === current && current.dirty) {
        current.dirty = false;
        try {
          await refresh();
        } catch (error) {
          current.dirty = true;
          throw error;
        }
      }
    }).finally(() => { current.pending = undefined; });
    return current.pending;
  }

  // 连续操作只等待当前身份已触发的刷新，不重放请求，也不自行重试失败的刷新。
  async function whenReady(token: string) {
    const current = state;
    if (!current) return;
    if (current.token !== token) throw new Error('登录身份已变化，请重新登录');
    while (current.pending) await current.pending;
    if (state !== current) throw new Error('登录身份已变化，请重新登录');
    if (current.dirty) throw new Error('权限刷新未完成，请稍后重试');
  }

  return {
    observe,
    whenReady,
    clear() {
      state = undefined;
    },
  };
}
