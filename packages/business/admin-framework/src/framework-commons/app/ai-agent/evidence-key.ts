// 仅用于本轮判重，不进入日志或对话，不用于权限、版本或对象校验。
export function fingerprint(value: string) {
  let left = 0,
    right = 1;
  for (let i = 0; i < value.length; i++) {
    left = Math.imul(left ^ value.charCodeAt(i), 16777619);
    right = (Math.imul(right, 31) + value.charCodeAt(i)) | 0;
  }
  return [value.length, left, right].join('/');
}
