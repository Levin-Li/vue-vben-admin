// 仅保存编译期指令挂载的真实节点，DOM 属性和文本不能注册动作。
const active = new Map<HTMLElement, { path: string; version: number }>();
let version = 0;
export function bindActivation(el: HTMLElement, path?: string) {
  if (!path) active.delete(el);
  else active.set(el, { path, version: ++version });
}
export function activationVersion(el: HTMLElement) {
  return active.get(el)?.version;
}
export function activationsIn(root: HTMLElement, path: string) {
  return Array.from(active, ([el, entry]) =>
    entry.path === path && root.contains(el) ? el : undefined,
  ).filter((el): el is HTMLElement => !!el);
}
