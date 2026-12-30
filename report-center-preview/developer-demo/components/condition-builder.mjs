import { clone, rule, group, findNode, removeNode, operators } from '../model.mjs';

// 原生组件只依赖字段目录与条件树；四种 SQL 场景均使用同一个实现。
export const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const h = escapeHTML;
const option = (value, label, selected) =>
  `<option value="${h(value)}" ${value === selected ? 'selected' : ''}>${h(label)}</option>`;

export class ConditionBuilder extends HTMLElement {
  #value = group();
  #fields = [];

  connectedCallback() {
    this.classList.add('condition-builder');
    this.addEventListener('click', this.onClick);
    this.addEventListener('change', this.onChange);
    this.addEventListener('input', this.onInput);
    this.render();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.onClick);
    this.removeEventListener('change', this.onChange);
    this.removeEventListener('input', this.onInput);
  }

  set config({ value, fields }) {
    this.#value = clone(value);
    this.#fields = fields;
    this.render();
  }

  get value() { return clone(this.#value); }

  // 将值变化通知宿主，由宿主决定 SQL 预览及保存策略。
  notify() {
    this.dispatchEvent(new CustomEvent('condition-change', {
      detail: { value: this.value }, bubbles: true,
    }));
  }

  onClick = (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !this.contains(button)) return;
    const { action, id } = button.dataset;
    const node = findNode(this.#value, id);
    if (!node) return;
    if (action === 'not') node.not = !node.not;
    if (action === 'logic') node.logic = button.dataset.value;
    if (action === 'add-rule') node.children.push(rule(this.#fields[0]?.value || '', '', 'text'));
    if (action === 'add-group') node.children.push(group([rule(this.#fields[0]?.value || '', '', 'text')]));
    if (action === 'remove') removeNode(this.#value, id);
    this.render();
    this.notify();
  };

  onChange = (event) => {
    const control = event.target.closest('[data-prop]');
    if (!control) return;
    const node = findNode(this.#value, control.dataset.id);
    if (!node) return;
    node[control.dataset.prop] = control.value;
    if (control.dataset.prop === 'rightKind') {
      node.right = control.value === 'field' ? this.#fields[0]?.value || '' : '';
    }
    // 文本输入保持节点及焦点，结构变化才重新绘制。
    if (['rightKind', 'op'].includes(control.dataset.prop)) this.render();
    this.notify();
  };

  // 文本编辑即时更新预览，不重建输入节点或打断输入法。
  onInput = (event) => {
    const control = event.target;
    if (control.tagName !== 'INPUT' || control.dataset.prop !== 'right') return;
    const node = findNode(this.#value, control.dataset.id);
    if (!node) return;
    node.right = control.value;
    this.notify();
  };

  fieldsSelect(node, prop) {
    return `<select aria-label="${prop === 'left' ? '左侧字段' : '右侧字段'}" data-id="${node.id}" data-prop="${prop}">
      ${option('', '选择字段', node[prop])}
      ${this.#fields.map((field) => option(field.value, field.label, node[prop])).join('')}
    </select>`;
  }

  // 行级否定和组级否定分别展示，视觉缩进对应真实括号。
  nodeMarkup(node, root = false) {
    const negation = `<button type="button" class="not-button ${node.not ? 'is-not' : ''}" data-action="not" data-id="${node.id}" aria-label="${node.type === 'group' ? '否定此条件组' : '否定此条件'}" aria-pressed="${node.not}" title="非 NOT">NOT</button>`;
    const remove = root ? '' : `<button type="button" class="icon-button remove" data-action="remove" data-id="${node.id}" aria-label="${node.type === 'group' ? '删除条件组' : '删除条件'}" title="删除">×</button>`;
    if (node.type === 'group') {
      return `<section class="condition-group ${node.not ? 'negated' : ''}" data-node="${node.id}">
        <div class="group-toolbar">
          <span class="paren">(</span>
          <div class="logic-switch" role="group" aria-label="条件关系">
            <button type="button" data-action="logic" data-value="AND" data-id="${node.id}" class="${node.logic === 'AND' ? 'active' : ''}" aria-pressed="${node.logic === 'AND'}">与 AND</button>
            <button type="button" data-action="logic" data-value="OR" data-id="${node.id}" class="${node.logic === 'OR' ? 'active' : ''}" aria-pressed="${node.logic === 'OR'}">或 OR</button>
          </div>${negation}<span class="toolbar-space"></span>${remove}
        </div>
        <div class="group-children">${node.children.map((child) => this.nodeMarkup(child)).join('')}
          ${node.children.length ? '' : '<div class="empty-condition">尚无条件</div>'}
        </div>
        <div class="group-footer"><span class="paren">)</span>
          <button type="button" class="text-button" data-action="add-rule" data-id="${node.id}">＋ 条件</button>
          <button type="button" class="text-button" data-action="add-group" data-id="${node.id}">＋ 条件组</button>
        </div>
      </section>`;
    }
    const unary = ['IS NULL', 'IS NOT NULL'].includes(node.op);
    const right = node.rightKind === 'field' ? this.fieldsSelect(node, 'right') :
      `<input aria-label="比较值" data-id="${node.id}" data-prop="right" value="${h(node.right)}" placeholder="${node.op === 'IN' ? '逗号分隔多个值' : '输入值'}" ${node.rightKind === 'number' ? 'inputmode="decimal"' : ''}>`;
    return `<div class="condition-row" data-node="${node.id}">
      ${negation}${this.fieldsSelect(node, 'left')}
      <select class="operator" aria-label="比较运算符" data-id="${node.id}" data-prop="op">${operators.map((op) => option(op, op, node.op)).join('')}</select>
      ${unary ? '<span class="unary-placeholder"></span>' : `<select class="value-kind" aria-label="比较值类型" data-id="${node.id}" data-prop="rightKind">${option('field', '字段', node.rightKind)}${option('text', '文本', node.rightKind)}${option('number', '数字', node.rightKind)}</select>${right}`}
      ${remove}
    </div>`;
  }

  render() { this.innerHTML = this.nodeMarkup(this.#value, true); }
}

customElements.define('condition-builder', ConditionBuilder);
