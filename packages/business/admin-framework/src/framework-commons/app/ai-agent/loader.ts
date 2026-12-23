// 注册阶段只保存加载函数，失败时允许下次打开重试。
const loaders = new Map<string, () => Promise<void>>();
export function registerAssistantLoader(
  moduleId: string,
  load: () => Promise<void>,
) {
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
