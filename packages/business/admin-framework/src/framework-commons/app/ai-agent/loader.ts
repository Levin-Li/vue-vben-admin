// 注册阶段只保存加载函数，失败时允许下次打开重试。
const loaders = new Map<string, () => Promise<void>>();
const preloaders = new Map<string, () => Promise<unknown>>();
export async function preloadAssistantModules() {
  await Promise.all([...preloaders.values()].map((preload) => preload()));
}

export function registerAssistantLoader(
  moduleId: string,
  load: () => Promise<void>,
  preload?: () => Promise<unknown>,
) {
  if (preload) preloaders.set(moduleId, preload);
  else preloaders.delete(moduleId);
  let loading: Promise<void> | undefined;
  loaders.set(
    moduleId,
    () =>
      (loading ??= load().catch((error) => {
        loading = undefined;
        throw error;
      })),
  );
}
export async function loadAssistantModules() {
  await Promise.all([...loaders.values()].map((load) => load()));
}
