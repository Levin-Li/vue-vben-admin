// 同一标签中重新挂载的设计器共享释放进度，不把租约或登录凭据写入浏览器存储。
const releasing = new Map<string, Set<Promise<void>>>();

export function releaseDesign(report: string, request: () => Promise<boolean>, warn: () => void) {
  const group = releasing.get(report) ?? new Set<Promise<void>>();
  releasing.set(report, group);
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), 3000);
  });
  const result = Promise.race([request(), timeout])
    .catch(() => false)
    .then(ok => { if (!ok) warn(); })
    .finally(() => {
      clearTimeout(timer);
      group.delete(result);
      if (!group.size) releasing.delete(report);
    });
  group.add(result);
  return result;
}

export async function waitForRelease(report: string) {
  const group = releasing.get(report);
  if (group) await Promise.all(group);
}
