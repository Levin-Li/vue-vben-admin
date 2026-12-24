// 用分离的同类型控件检查浏览器实际接受的格式，失败不碰当前表单。
export function browserValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  if (
    !['date', 'datetime-local', 'time', 'month', 'number'].includes(input.type)
  )
    return value;
  const probe = input.ownerDocument.createElement('input');
  probe.type = input.type;
  probe.value = value;
  if (value === probe.value) return value;
  if (
    input.type === 'datetime-local' &&
    probe.value &&
    value === probe.value + ':00'
  )
    return probe.value;
  return undefined;
}
