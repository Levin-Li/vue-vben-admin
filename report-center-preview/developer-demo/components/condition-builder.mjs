import { clone, rule, group, findNode, removeNode, operators } from '../model.mjs';

// 原生组件只依赖字段目录与条件树；四种 SQL 场景均使用同一个实现。
export const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const h = escapeHTML;
const option = (value, label, selected) =>
  `<option value="${h(value)}" ${value === selected ? 'selected' : ''}>${h(label)}</option>`;

// 控件以中文表达比较含义，内部代码继续交给查询语言层处理。
const operatorLabels = {
  '=': '等于', '<>': '不等于', '>': '大于', '>=': '大于或等于',
  '<': '小于', '<=': '小于或等于', LIKE: '匹配文本', IN: '属于列表',
  'IS NULL': '为空', 'IS NOT NULL': '不为空',
};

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
    if (['rightKind', 'op', 'logic'].includes(control.dataset.prop)) this.render();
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

  // NOT 作为可见的一元父节点，实际数据仍复用原来的 not 标记。
  nodeMarkup(node, root = false) {
    const content = this.expressionMarkup(node, root);
    if (!node.not) return content;
    return `<section class="tree-node not-node" aria-label="非节点" data-not-node="${node.id}">
      <div class="node-header"><span class="logic-node not-label"><strong>非</strong></span>
        <span class="node-meaning">不满足</span>
        <button type="button" class="node-action" data-action="not" data-id="${node.id}" aria-label="取消取反">取消取反</button>
      </div>
      <ul class="tree-children"><li class="tree-child">${content}</li></ul>
    </section>`;
  }

  // 逻辑节点与条件叶子分开绘制，缩进和连接线由嵌套列表统一承担。
  expressionMarkup(node, root = false) {
    const negation = node.not ? '' : `<button type="button" class="node-action negate-action" data-action="not" data-id="${node.id}" aria-label="${node.type === 'group' ? '对逻辑组取反' : '对条件取反'}" title="添加非节点">取反</button>`;
    const remove = root ? '' : `<button type="button" class="icon-button remove" data-action="remove" data-id="${node.id}" aria-label="${node.type === 'group' ? '删除条件组' : '删除条件'}" title="删除">×</button>`;
    if (node.type === 'group') {
      return `<section class="tree-node ${node.logic === 'OR' ? 'or-node' : 'and-node'}" data-node="${node.id}" aria-label="${node.logic === 'OR' ? '或' : '与'}节点">
        <div class="node-header">
          <select class="logic-node" aria-label="逻辑节点类型" data-id="${node.id}" data-prop="logic">${option('AND', '与', node.logic)}${option('OR', '或', node.logic)}</select>
          <span class="node-meaning">${node.logic === 'AND' ? '全部满足' : '任一满足'}</span>
          <div class="node-actions">
            <button type="button" class="node-action" data-action="add-rule" data-id="${node.id}">＋ 条件</button>
            <button type="button" class="node-action" data-action="add-group" data-id="${node.id}">＋ 节点</button>
            ${negation}${remove}
          </div>
        </div>
        <ul class="tree-children">${node.children.map((child) => `<li class="tree-child">${this.nodeMarkup(child)}</li>`).join('')}
          ${node.children.length ? '' : '<li class="tree-child"><div class="empty-condition">添加条件或子节点</div></li>'}
        </ul>
      </section>`;
    }
    const unary = ['IS NULL', 'IS NOT NULL'].includes(node.op);
    const right = node.rightKind === 'field' ? this.fieldsSelect(node, 'right') :
      `<input aria-label="比较值" data-id="${node.id}" data-prop="right" value="${h(node.right)}" placeholder="${node.op === 'IN' ? '逗号分隔多个值' : '输入值'}" ${node.rightKind === 'number' ? 'inputmode="decimal"' : ''}>`;
    return `<div class="condition-row" data-node="${node.id}" aria-label="条件叶节点">
      <span class="leaf-dot" aria-hidden="true"></span>${this.fieldsSelect(node, 'left')}
      <select class="operator" aria-label="比较操作符" data-id="${node.id}" data-prop="op">${operators.map((op) => option(op, operatorLabels[op], node.op)).join('')}</select>
      ${unary ? '<span class="unary-placeholder"></span>' : `<select class="value-kind" aria-label="比较值类型" data-id="${node.id}" data-prop="rightKind">${option('field', '字段', node.rightKind)}${option('text', '文本', node.rightKind)}${option('number', '数字', node.rightKind)}</select>${right}`}
      <div class="leaf-actions">${negation}${remove}</div>
    </div>`;
  }

  render() { this.innerHTML = this.nodeMarkup(this.#value, true); }
}

customElements.define('condition-builder', ConditionBuilder);
