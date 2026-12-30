import { babelParse, MagicString, parse } from 'vue/compiler-sfc';
import { transformOptionSources } from './option-sources.mjs';

// 仅增强宿主白名单内的受信任 Vue 源码，不解析运行时 HTML 或业务数据。
export function inspectButtons(source, filename = 'view.vue') {
  const { descriptor, errors } = parse(source, { filename });
  if (errors.length) throw new Error(filename + ': ' + errors[0]);
  const eventStops = [];
  const imports = new Map();
  if (descriptor.scriptSetup?.content.includes('ant-design-vue')) {
    const setup = descriptor.scriptSetup;
    if (['ts', 'tsx', 'js', 'jsx', undefined].includes(setup.lang)) {
      const ast = babelParse(setup.content, {
        sourceType: 'module',
        plugins: [
          ...(setup.lang?.startsWith('ts') ? ['typescript'] : []),
          ...(setup.lang?.endsWith('x') ? ['jsx'] : []),
          'decorators-legacy',
        ],
      });
      for (const node of ast.program.body) {
        if (
          node.type !== 'ImportDeclaration' ||
          node.importKind === 'type' ||
          node.source.value !== 'ant-design-vue'
        )
          continue;
        for (const spec of node.specifiers)
          if (spec.type === 'ImportSpecifier' && spec.importKind !== 'type')
            imports.set(spec.local.name, spec.imported.name);
      }
    }
  }
  const controls = [],
    invalid = [],
    unsupported = [];
  function walk(node, parent) {
    if (node.type !== 1) {
      for (const child of node.children ?? []) walk(child, node);
      return;
    }
    // 静态隔离区域没有可用操作。动态绑定仍由运行时逐次检查。
    if (node.props.some((p) => p.type === 6 && p.name === 'data-agent-exclude'))
      return;
    const prop = (n, arg) =>
      node.props.find(
        (p) =>
          p.type === 7 &&
          p.name === n &&
          (!arg || (p.arg?.isStatic && p.arg.content === arg)),
      );
    const click = prop('on', 'click');
    const marker = !!prop('business-action');
    // Ant Switch emits (checked, event). Vue 的 .stop 默认对首个参数执行。
    if (
      imports.get(node.tag) === 'Switch' &&
      click &&
      !click.exp &&
      ['@click.stop', 'v-on:click.stop'].includes(click.loc.source)
    ) {
      eventStops.push([click.loc.start.offset, click.loc.end.offset]);
    }
    const tag = imports.get(node.tag) ?? node.tag;
    const button = ['Button', 'AButton', 'a-button', 'button'].includes(tag);
    const interactive = [
      'Input',
      'AInput',
      'Textarea',
      'ATextarea',
      'a-textarea',
      'a-input',
      'Input.TextArea',
      'Input.Search',
      'AInputSearch',
      'a-input-search',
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
    const controlledSelect =
      ['Select', 'ASelect', 'a-select'].includes(tag) &&
      prop('bind', 'value') &&
      prop('on', 'change');
    const field =
      interactive.includes(tag) && !!(prop('model') || controlledSelect);
    const choice =
      !field &&
      ['Select', 'ASelect', 'a-select'].includes(tag) &&
      !!prop('bind', 'options') &&
      !!prop('on', 'change')?.exp;
    const forbidden = node.props.some(
      (p) =>
        p.type === 6 &&
        ['type', 'html-type', 'htmlType'].includes(p.name) &&
        ['submit', 'password', 'file', 'hidden'].includes(p.value?.content),
    );
    // 静态说明走只读元数据通路，绝不调用 DOM 点击。只识别受信任模板，不执行绑定表达式。
    const tooltip =
      parent && ['Tooltip', 'ATooltip', 'a-tooltip'].includes(parent.tag)
        ? parent.props.find((p) => p.type === 6 && p.name === 'title')?.value
            ?.content
        : undefined;
    const info =
      !!tooltip &&
      tooltip.length <= 100 &&
      node.tag === 'button' &&
      node.props.every(
        (p) => p.type === 6 && ['type', 'aria-label', 'class'].includes(p.name),
      ) &&
      parent.props.every((p) => p.type === 6 && p.name === 'title') &&
      node.props.some(
        (p) => p.name === 'type' && p.value?.content === 'button',
      ) &&
      node.props.some((p) => p.name === 'aria-label' && p.value?.content) &&
      node.children.every((c) => c.type === 2);
    // 跨包装层保留字段归属。只关联表单项静态文本，不给未知子组件添加操作。
    const container = [
      'FormItem',
      'AFormItem',
      'a-form-item',
      'Form.Item',
    ].includes(node.tag);
    const attr = (key) =>
      node.props.find((p) => p.type === 6 && p.name === key);
    if (container && !marker && !forbidden && !click) {
      const label = attr('label')?.value?.content;
      const name = attr('name')?.value?.content;
      const help = attr('help')?.value?.content;
      const required = attr('required');
      if (label || name || help || required)
        controls.push({
          mode: 'context',
          marker,
          line: node.loc.start.line,
          offset: node.loc.start.offset + 1 + node.tag.length,
          metadata: {
            fieldLabel: label?.slice(0, 100),
            fieldKey: name?.slice(0, 100),
            help: help?.slice(0, 120),
            required:
              required && (!required.value || required.value.content === 'true')
                ? true
                : undefined,
          },
        });
    }
    // 仅关联由宿主模板绑定了真实处理器的节点。修饰符、委托的动态 HTML 和坐标画布不产生动作。
    const activation =
      ['article', 'section', 'li', 'div', 'span', 'rect'].includes(node.tag) &&
      !!click?.exp?.content?.trim() &&
      !prop('html') &&
      !prop('bind', 'innerHTML') &&
      (attr('title') ||
        attr('aria-label') ||
        prop('bind', 'title') ||
        prop('bind', 'aria-label') ||
        node.children.some(
          (child) => child.type === 1 && /^[a-z]/.test(child.tag),
        ));
    if (marker) invalid.push(node.loc.start.line);
    if (
      !marker &&
      !forbidden &&
      ((button && click?.exp) || field || choice || info || activation)
    ) {
      const handler = click?.exp?.content?.trim() || '';
      const mode = activation
        ? 'activate'
        : info
          ? 'hint'
          : choice
            ? 'choice'
            : field
              ? 'field'
              : /^(?:[a-zA-Z_$][\w$]*\[[a-zA-Z_$][\w$]*\.id\]\s*=\s*[a-zA-Z_$][\w$]*\.value|[a-zA-Z_$][\w$]*\s*=\s*![a-zA-Z_$][\w$]*)$/.test(
                    handler,
                  ) &&
                  (prop('bind', 'aria-pressed') ||
                    prop('bind', 'aria-expanded'))
                ? 'local'
                : /^[a-zA-Z_$][\w$]*\s*=\s*(true|false|item)$/.test(handler)
                  ? 'local'
                  : 'button';
      const hint = tooltip;
      // 只取直接所属表单项的静态文案，绑定表达式与处理器均不复制。
      const formItem =
        (field || choice) &&
        ['FormItem', 'AFormItem', 'a-form-item', 'Form.Item'].includes(
          parent?.tag,
        );
      const attribute = (name) =>
        formItem && parent.props.find((p) => p.type === 6 && p.name === name);
      const fieldLabel = attribute('label')?.value?.content;
      const help = attribute('help')?.value?.content;
      const required = attribute('required');
      // 仅取普通成员路径的末段供敏感字段检查，不执行表达式或收集模型值。
      const model = prop('model')?.exp?.content?.trim();
      const fieldKey =
        field &&
        model &&
        /^[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*$/.test(model)
          ? model.split('.').at(-1)
          : undefined;
      const metadata =
        fieldKey || (formItem && (fieldLabel || help || required))
          ? {
              fieldKey,
              fieldLabel: fieldLabel?.slice(0, 100),
              help: help?.slice(0, 120),
              required:
                required &&
                (!required.value || required.value.content === 'true')
                  ? true
                  : undefined,
            }
          : undefined;
      controls.push({
        metadata,
        hint,
        line: node.loc.start.line,
        offset: node.loc.start.offset + 1 + node.tag.length,
        mode,
        marker,
      });
    } else if (
      (click || prop('model')) &&
      !['Modal', 'Tabs', 'Drawer', 'Input.Password'].includes(node.tag)
    )
      unsupported.push({
        line: node.loc.start.line,
        tag: node.tag,
        kind: prop('model') ? 'binding' : click?.exp ? 'listener' : 'modifier',
        models: node.props
          .filter((p) => p.type === 7 && p.name === 'model')
          .map((p) =>
            p.arg?.isStatic ? p.arg.content : p.arg ? 'dynamic' : 'modelValue',
          ),
        events: node.props
          .filter(
            (p) => p.type === 7 && p.name === 'on' && p.arg?.isStatic && p.exp,
          )
          .map((p) => p.arg.content),
      });
    for (const child of node.children ?? []) walk(child, node);
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast);
  return { descriptor, controls, invalid, unsupported, eventStops };
}
export function connectButtons(source, filename) {
  const { controls, eventStops } = inspectButtons(source, filename);
  const output = new MagicString(source);
  for (const [start, end] of eventStops)
    output.overwrite(
      start,
      end,
      '@click="(_checked, event) => event?.stopPropagation()"',
    );
  for (const { offset, mode, hint, metadata } of controls) {
    output.appendLeft(
      offset,
      ' v-business-action:' +
        mode +
        (metadata || (hint && hint.length <= 100)
          ? '="' +
            JSON.stringify(metadata ?? hint)
              .replaceAll('&', '&amp;')
              .replaceAll('"', '&quot;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;') +
            '"'
          : ''),
    );
  }
  return output.toString();
}
export function businessActions(include) {
  return {
    name: 'levin-business-actions',
    enforce: 'pre',
    transform(source, id) {
      if (!include(id)) return;
      const options = transformOptionSources(source, id);
      if (
        !id.endsWith('.vue') ||
        !/<(?:FormItem|AFormItem|a-form-item|Form\.Item)\b|@click|v-on:click|v-model|@change|v-on:change|<Tooltip|<ATooltip|<a-tooltip/.test(
          source,
        )
      )
        return options;
      const code = connectButtons(options?.code ?? source, id);
      if (code !== source) return { code, map: null };
    },
  };
}
