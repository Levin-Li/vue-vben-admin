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

  return {observe, clear() { state = undefined; }};
}
