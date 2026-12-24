import { parse } from 'vue/compiler-sfc';

// 仅增强宿主白名单内的受信任 Vue 源码，不解析运行时 HTML 或业务数据。
export function inspectButtons(source, filename = 'view.vue') {
  const { descriptor, errors } = parse(source, { filename });
  if (errors.length) throw new Error(filename + ': ' + errors[0]);
  const controls = [],
    invalid = [],
    unsupported = [];
  function walk(node) {
    if (node.type !== 1) {
      for (const child of node.children ?? []) walk(child);
      return;
    }
    const prop = (n, arg) =>
      node.props.find(
        (p) =>
          p.type === 7 &&
          p.name === n &&
          (!arg || (p.arg?.isStatic && p.arg.content === arg)),
      );
    const click = prop('on', 'click');
    const marker = !!prop('business-action');
    const button = ['Button', 'AButton', 'a-button', 'button'].includes(
      node.tag,
    );
    const interactive = [
      'Input',
      'AInput',
      'a-input',
      'Input.TextArea',
      'InputNumber',
      'AInputNumber',
      'a-input-number',
      'input',
      'textarea',
      'select',
      'Select',
      'ASelect',
      'a-select',
      'Switch',
      'ASwitch',
      'a-switch',
      'Checkbox',
      'ACheckbox',
      'a-checkbox',
    ];
    const field = interactive.includes(node.tag) && !!prop('model');
    const forbidden = node.props.some(
      (p) =>
        p.type === 6 &&
        ['type', 'html-type', 'htmlType'].includes(p.name) &&
        ['submit', 'password', 'file', 'hidden'].includes(p.value?.content),
    );
    if (marker) invalid.push(node.loc.start.line);
    if (!marker && !forbidden && ((button && click?.exp) || field)) {
      const handler = click?.exp?.content?.trim() || '';
      const mode = field
        ? 'field'
        : /^[a-zA-Z_$][\w$]*\s*=\s*(true|false|item)$/.test(handler)
          ? 'local'
          : 'button';
      controls.push({
        line: node.loc.start.line,
        offset: node.loc.start.offset + 1 + node.tag.length,
        mode,
        marker,
      });
    } else if (
      (click || prop('model')) &&
      !['Modal', 'Tabs', 'Drawer', 'Input.Password'].includes(node.tag)
    )
      unsupported.push({ line: node.loc.start.line, tag: node.tag });
    for (const child of node.children ?? []) walk(child);
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast);
  return { descriptor, controls, invalid, unsupported };
}
export function connectButtons(source, filename) {
  const { controls } = inspectButtons(source, filename);
  for (const { offset, mode } of controls.reverse()) {
    source =
      source.slice(0, offset) +
      ' v-business-action:' +
      mode +
      source.slice(offset);
  }
  return source;
}
export function businessActions(include) {
  return {
    name: 'levin-business-actions',
    enforce: 'pre',
    transform(source, id) {
      if (
        !id.endsWith('.vue') ||
        !include(id) ||
        !/@click|v-on:click|v-model/.test(source)
      )
        return;
      const code = connectButtons(source, id);
      if (code !== source) return { code, map: null };
    },
  };
}
