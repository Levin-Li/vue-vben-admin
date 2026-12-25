// 粗粒度来源标记，不用于身份、权限或人工确认判断。
let validUntil = 0;
export function markAiOperation() {
  validUntil = Date.now() + 15_000;
}
export function isAiOperationMarked() {
  return Date.now() < validUntil;
}
