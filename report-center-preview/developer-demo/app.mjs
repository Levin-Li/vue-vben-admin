import { rule, group, conditionExpression, caseExpression, visit, operand } from './model.mjs';
import { escapeHTML as h } from './components/condition-builder.mjs';
import { sourceName, joinKeyword, mappedFields } from './query-language.mjs';

// 固定模拟目录：实体与物理表放在同一条目中，页面不连接真实数据库。
const catalog = [
  { key: 'user', label: '用户', entity: 'User', table: 'sys_user', alias: 'u', fields: [['id', '用户 ID'], ['name', '姓名'], ['org_id', '组织 ID', 'orgId'], ['tenant_id', '租户 ID', 'tenantId'], ['status', '状态'], ['age', '年龄']] },
  { key: 'org', label: '组织', entity: 'Org', table: 'sys_org', alias: 'o', fields: [['id', '组织 ID'], ['name', '组织名称'], ['parent_id', '上级组织 ID', 'parentId'], ['tenant_id', '租户 ID', 'tenantId'], ['status', '状态']] },
  { key: 'order', label: '订单', entity: 'SalesOrder', table: 'biz_order', alias: 'p', fields: [['id', '订单 ID'], ['user_id', '用户 ID', 'userId'], ['org_id', '组织 ID', 'orgId'], ['tenant_id', '租户 ID', 'tenantId'], ['amount', '金额'], ['status', '订单状态']] },
  { key: 'log', label: '登录记录', entity: null, table: 'sys_login_log', alias: 'l', fields: [['id', '记录 ID'], ['user_id', '用户 ID'], ['tenant_id', '租户 ID'], ['ip', 'IP 地址'], ['success', '是否成功']] },
];
const $ = (selector) => document.querySelector(selector);
const table = (key) => catalog.find((item) => item.key === key);
const option = (value, label, current) => `<option value="${h(value)}" ${value === current ? 'selected' : ''}>${h(label)}</option>`;
const sourceOption = (item, current) => option(item.key, `${item.label} · ${item.entity || '数据表'} / ${item.table}`, current);
let activeTab = 'join';
let selected = 'join-1';
let state;
let queryText = '';
let toastTimer;

// 示例开场只有一个 LEFT JOIN 和一条条件；其他区域保留可编辑草稿。
function initialState() {
  return {
    language: 'sql',
    main: { key: 'user', alias: 'u' },
    joins: [{ id: 'join-1', key: 'org', alias: 'o', kind: 'LEFT JOIN', on: group([rule('u.org_id', 'o.id')]) }],
    whereEnabled: false,
    where: group([rule('u.status', 'ACTIVE', 'text')]),
    havingEnabled: false,
    groupBy: 'o.name',
    having: group([rule('COUNT(u.id)', '10', 'number', '>=')]),
    caseEnabled: false,
    calculation: {
      alias: 'user_level',
      branches: [
        { id: 'branch-1', when: group([rule('u.age', '18', 'number', '>=')]), kind: 'text', value: '成年' },
        { id: 'branch-2', when: group([rule('u.age', '12', 'number', '>=')]), kind: 'text', value: '青少年' },
      ],
      elseKind: 'text', otherwise: '儿童',
    },
  };
}

function allObjects() { return [state.main, ...state.joins]; }
function fieldsFor(objects = allObjects()) {
  return mappedFields(objects, catalog, state.language);
}
function summaryFields() {
  return [
    ...fieldsFor().filter((field) => field.value === state.groupBy),
    { value: `COUNT(${state.main.alias}.id)`, label: `COUNT(${state.main.alias}.id) · 记录数` },
    ...fieldsFor().filter((field) => field.value.endsWith('.amount')).map((field) => ({ value: `SUM(${field.value})`, label: `SUM(${field.value}) · 金额合计` })),
  ];
}
function caseFields() { return state.havingEnabled ? summaryFields() : fieldsFor(); }
function trees() { return [...state.joins.map((join) => join.on), state.where, state.having, ...state.calculation.branches.map((branch) => branch.when)]; }

// 关联删除和别名修改检查引用，避免无声遗留失效字段。
function referencesAlias(alias, excludedTree) {
  let found = false;
  for (const tree of trees()) {
    if (tree === excludedTree) continue;
    visit(tree, (node) => {
      if (node.type === 'rule' && (hasAlias(node.left, alias) || (node.rightKind === 'field' && hasAlias(node.right, alias)))) found = true;
    });
  }
  if (hasAlias(state.groupBy, alias)) found = true;
  const calc = state.calculation;
  if (calc.elseKind === 'field' && hasAlias(calc.otherwise, alias)) found = true;
  if (calc.branches.some((branch) => branch.kind === 'field' && hasAlias(branch.value, alias))) found = true;
  return found;
}
function hasAlias(value, alias) { return String(value).startsWith(`${alias}.`) || String(value).includes(`(${alias}.`); }
function replaceAlias(value, oldAlias, newAlias) {
  return String(value).replaceAll(`(${oldAlias}.`, `(${newAlias}.`).replace(new RegExp(`^${oldAlias}\\.`), `${newAlias}.`);
}
function renameObject(object, newAlias) {
  const alias = newAlias.trim();
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(alias) || allObjects().some((item) => item !== object && item.alias === alias)) {
    toast('别名需为唯一的英文标识'); renderEditor(); return;
  }
  const old = object.alias;
  for (const tree of trees()) visit(tree, (node) => {
    if (node.type !== 'rule') return;
    node.left = replaceAlias(node.left, old, alias);
    if (node.rightKind === 'field') node.right = replaceAlias(node.right, old, alias);
  });
  state.groupBy = replaceAlias(state.groupBy, old, alias);
  for (const branch of state.calculation.branches) if (branch.kind === 'field') branch.value = replaceAlias(branch.value, old, alias);
  if (state.calculation.elseKind === 'field') state.calculation.otherwise = replaceAlias(state.calculation.otherwise, old, alias);
  object.alias = alias;
  render();
}

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3200);
}

// 对象列表与当前编辑场景分开，切换条件场景不会改变查询数据源。
function renderObjects() {
  $('#object-count').textContent = `${allObjects().length}`;
  $('#object-list').innerHTML = allObjects().map((object, index) => {
    const source = table(object.key);
    const key = index === 0 ? 'main' : object.id;
    return `<button class="object-item ${selected === key && activeTab === 'join' ? 'selected' : ''}" data-object="${key}">
      <span class="table-icon">▦</span><span><span class="object-name">${h(source.label)} <small>${h(object.alias)}</small></span><span class="object-table">${h(source.table)}</span></span><span class="object-tag">${index === 0 ? '主表' : '关联'}</span></button>`;
  }).join('');
}

function builderMarkup(key) { return `<div class="builder-scroll"><condition-builder data-context="${h(key)}"></condition-builder></div>`; }
function configureBuilder(key, value, fields, update) {
  const element = document.querySelector(`condition-builder[data-context="${key}"]`);
  element.config = { value, fields };
  element.addEventListener('condition-change', (event) => {
    update(event.detail.value);
    updatePreview();
  });
}

function renderJoin() {
  const isMain = selected === 'main';
  const object = isMain ? state.main : state.joins.find((join) => join.id === selected);
  if (!object) { selected = 'main'; renderJoin(); return; }
  const source = table(object.key);
  $('#editor-content').innerHTML = `<div class="section-heading"><h3>${isMain ? '主表' : '关联对象'}</h3>${isMain ? '' : '<button class="text-button" id="remove-object">删除关联</button>'}</div>
    <div class="object-form">
      <label>实体 / 表<select id="source-select" aria-label="实体或表">${catalog.map((item) => sourceOption(item, object.key)).join('')}</select></label>
      <label>别名<input id="alias-input" aria-label="对象别名" value="${h(object.alias)}"></label>
      ${isMain ? '' : `<label>连接方式<select id="join-kind" aria-label="连接方式">${['LEFT JOIN', 'INNER JOIN', 'RIGHT JOIN', 'FULL JOIN'].map((kind) => option(kind, kind, object.kind)).join('')}</select></label>`}
    </div>
    ${isMain ? `<div class="section-label">可用字段</div><div class="field-list">${fieldsFor([object]).map((field) => `<span class="field-chip" title="${h(field.label)}">${h(field.expression)}</span>`).join('')}</div>` : '<div class="section-heading"><h3>连接条件 <span class="context-label">ON</span></h3></div>' + builderMarkup('on')}`;

  $('#alias-input').addEventListener('change', (event) => renameObject(object, event.target.value));
  $('#source-select').addEventListener('change', (event) => {
    const key = event.target.value;
    if (isMain) {
      const language = state.language;
      state = initialState();
      state.language = language;
      state.main = { key, alias: table(key).alias };
      state.joins = [];
      state.where = group([rule(`${state.main.alias}.id`, '1', 'number', '>')]);
      state.having = group([rule(`COUNT(${state.main.alias}.id)`, '10', 'number', '>=')]);
      state.groupBy = `${state.main.alias}.id`;
      state.calculation.branches = [{ id: 'branch-new', when: group([rule(`${state.main.alias}.id`, '1', 'number', '>')]), kind: 'text', value: '符合条件' }];
      selected = 'main';
      toast('已切换主表，关联和条件已重置');
    } else {
      if (referencesAlias(object.alias, object.on)) { toast('该对象被其他配置引用，请先移除引用'); renderEditor(); return; }
      object.key = key;
      object.on = group([rule(`${state.main.alias}.id`, `${object.alias}.id`)]);
    }
    render();
  });
  if (!isMain) {
    $('#join-kind').addEventListener('change', (event) => { object.kind = event.target.value; updatePreview(); });
    $('#remove-object').addEventListener('click', () => {
      if (referencesAlias(object.alias, object.on)) { toast('该对象被其他条件、结果或分组引用，请先移除引用'); return; }
      state.joins = state.joins.filter((join) => join !== object);
      selected = 'main'; render();
    });
    const index = state.joins.indexOf(object);
    configureBuilder('on', object.on, fieldsFor([state.main, ...state.joins.slice(0, index + 1)]), (value) => { object.on = value; });
  }
}

// WHERE 与 HAVING 的区别只在字段目录，条件组件完全相同。
function renderFilter(context) {
  const isHaving = context === 'having';
  const enabled = `${context}Enabled`;
  $('#editor-content').innerHTML = `<div class="section-heading"><h3>${isHaving ? '汇总筛选' : '记录筛选'}</h3><label class="switch-label"><input type="checkbox" id="enable-clause" ${state[enabled] ? 'checked' : ''}>启用 ${isHaving ? 'HAVING' : 'WHERE'}</label></div>
    ${isHaving ? `<div class="group-settings"><label>分组字段 GROUP BY<select id="group-by" aria-label="分组字段">${fieldsFor().map((field) => option(field.value, field.label, state.groupBy)).join('')}</select></label><label>统计指标<input value="COUNT(${h(state.main.alias)}.id)" readonly aria-label="统计指标"></label></div>` : ''}
    ${builderMarkup(context)}`;
  $('#enable-clause').addEventListener('change', (event) => { state[enabled] = event.target.checked; updatePreview(); });
  if (isHaving) $('#group-by').addEventListener('change', (event) => { state.groupBy = event.target.value; renderEditor(); updatePreview(); });
  configureBuilder(context, state[context], isHaving ? summaryFields() : fieldsFor(), (value) => { state[context] = value; });
}

function resultControl(kind, value, key) {
  return `<select data-result-kind="${key}" aria-label="${key === 'else' ? 'ELSE' : 'THEN'} 结果类型">${['text', 'number', 'field', 'null'].map((type) => option(type, ({ text: '文本', number: '数字', field: '字段', null: 'NULL' })[type], kind)).join('')}</select>
    ${kind === 'null' ? '' : kind === 'field' ? `<select class="result-field" data-result-value="${key}" aria-label="结果字段">${option('', '选择字段', value)}${caseFields().map((field) => option(field.value, field.label, value)).join('')}</select>` : `<input data-result-value="${key}" aria-label="${key === 'else' ? 'ELSE 默认值' : 'THEN 结果'}" value="${h(value)}" placeholder="输入结果">`}`;
}

// CASE 分支按顺序命中，排序修改真实数据顺序，不只移动界面元素。
function renderCase() {
  const calc = state.calculation;
  $('#editor-content').innerHTML = `<div class="section-heading"><h3>条件计算</h3><label class="switch-label"><input type="checkbox" id="enable-case" ${state.caseEnabled ? 'checked' : ''}>启用 CASE</label></div>
    <div class="case-name"><label for="case-alias">输出字段</label><input id="case-alias" value="${h(calc.alias)}" aria-label="输出字段名"><span class="muted-note">按顺序匹配</span></div>
    ${calc.branches.map((branch, index) => `<section class="case-branch" data-branch="${branch.id}">
      <div class="branch-heading"><span class="sql-key">WHEN</span><span class="branch-number">${index + 1}</span><div class="branch-actions">
        <button class="icon-button" data-move="${index}" data-direction="-1" ${index === 0 ? 'disabled' : ''} aria-label="上移分支">↑</button>
        <button class="icon-button" data-move="${index}" data-direction="1" ${index === calc.branches.length - 1 ? 'disabled' : ''} aria-label="下移分支">↓</button>
        <button class="icon-button" data-remove-branch="${index}" ${calc.branches.length === 1 ? 'disabled' : ''} aria-label="删除分支">×</button></div></div>
      ${builderMarkup(branch.id)}<div class="then-row"><span class="sql-key">THEN</span>${resultControl(branch.kind, branch.value, branch.id)}</div></section>`).join('')}
    <button class="button" id="add-branch">＋ 添加 WHEN 分支</button>
    <div class="else-row"><span class="sql-key">ELSE</span>${resultControl(calc.elseKind, calc.otherwise, 'else')}</div>`;
  calc.branches.forEach((branch) => configureBuilder(branch.id, branch.when, caseFields(), (value) => { branch.when = value; }));
  $('#enable-case').addEventListener('change', (event) => { state.caseEnabled = event.target.checked; updatePreview(); });
  $('#case-alias').addEventListener('change', (event) => { calc.alias = event.target.value; updatePreview(); });
  $('#add-branch').addEventListener('click', () => {
    calc.branches.push({ id: `branch-${crypto.randomUUID()}`, when: group([rule(caseFields()[0]?.value || '', '', 'text')]), kind: 'text', value: '' });
    renderEditor(); updatePreview();
  });
  document.querySelectorAll('[data-move]').forEach((button) => button.addEventListener('click', () => {
    const index = Number(button.dataset.move);
    const next = index + Number(button.dataset.direction);
    [calc.branches[index], calc.branches[next]] = [calc.branches[next], calc.branches[index]];
    renderEditor(); updatePreview();
  }));
  document.querySelectorAll('[data-remove-branch]').forEach((button) => button.addEventListener('click', () => {
    calc.branches.splice(Number(button.dataset.removeBranch), 1); renderEditor(); updatePreview();
  }));
  document.querySelectorAll('[data-result-kind]').forEach((control) => control.addEventListener('change', () => {
    const key = control.dataset.resultKind;
    const branch = calc.branches.find((item) => item.id === key);
    if (key === 'else') { calc.elseKind = control.value; calc.otherwise = ''; }
    else { branch.kind = control.value; branch.value = ''; }
    renderEditor(); updatePreview();
  }));
  document.querySelectorAll('[data-result-value]').forEach((control) => control.addEventListener(control.tagName === 'INPUT' ? 'input' : 'change', () => {
    const key = control.dataset.resultValue;
    if (key === 'else') calc.otherwise = control.value;
    else calc.branches.find((item) => item.id === key).value = control.value;
    updatePreview();
  }));
}

function renderEditor() {
  const headings = { join: ['数据关联', 'FROM / JOIN'], where: ['记录筛选', 'WHERE'], having: ['汇总筛选', 'GROUP BY / HAVING'], case: ['条件计算', 'CASE / WHEN / THEN'] };
  $('#editor-title').textContent = headings[activeTab][0];
  $('#context-label').textContent = headings[activeTab][1];
  document.querySelectorAll('[data-tab]').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === activeTab));
  if (activeTab === 'join') renderJoin();
  else if (activeTab === 'case') renderCase();
  else renderFilter(activeTab);
}

// SQL 只读生成：输入不交给数据库执行，错误明确标注在预览里。
function updatePreview() {
  const errors = [];
  function checked(label, callback) {
    try { return callback(); }
    catch (error) { errors.push(`${label}：${error.message}`); return `/* ${label} 未完成 */`; }
  }
  const fields = fieldsFor();
  const projections = state.havingEnabled ? [checked('GROUP BY', () => operand(state.groupBy, 'field', fields)), `COUNT(${state.main.alias}.id) AS record_count`] : [state.language === 'jpql' ? state.main.alias : `${state.main.alias}.*`];
  if (state.caseEnabled) {
    const expression = checked('CASE', () => {
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(state.calculation.alias)) throw new Error('输出字段名需为英文标识');
      return `${caseExpression(state.calculation, caseFields())} AS ${state.calculation.alias}`;
    });
    projections.push(expression);
  }
  const lines = ['SELECT', `  ${projections.join(',\n  ')}`, `FROM ${checked('FROM', () => sourceName(table(state.main.key), state.language))} ${state.main.alias}`];
  state.joins.forEach((join, index) => {
    const condition = checked(`ON ${join.alias}`, () => conditionExpression(join.on, fieldsFor([state.main, ...state.joins.slice(0, index + 1)])));
    const kind = checked(`JOIN ${join.alias}`, () => joinKeyword(join.kind, state.language));
    const name = checked(`对象 ${join.alias}`, () => sourceName(table(join.key), state.language));
    lines.push(`${kind} ${name} ${join.alias}`, `  ON ${condition}`);
  });
  if (state.whereEnabled) lines.push(`WHERE ${checked('WHERE', () => conditionExpression(state.where, fields))}`);
  if (state.havingEnabled) {
    lines.push(`GROUP BY ${checked('GROUP BY', () => operand(state.groupBy, 'field', fields))}`);
    lines.push(`HAVING ${checked('HAVING', () => conditionExpression(state.having, summaryFields()))}`);
  }
  queryText = `${lines.join('\n')}${state.language === 'sql' ? ';' : ''}`;
  // 使用词法分段后转义，文本中的 SQL 关键字不被错误高亮。
  const tokens = queryText.match(/'(?:''|[^'])*'|\b(?:SELECT|FROM|LEFT|RIGHT|INNER|FULL|JOIN|ON|WHERE|GROUP|BY|HAVING|CASE|WHEN|THEN|ELSE|END|AS|AND|OR|NOT|NULL|COUNT|SUM|IN|LIKE|IS)\b|[\s\S]/g) || [];
  $('#sql-output').innerHTML = tokens.map((token) => token.startsWith("'") ? `<span class="sql-string">${h(token)}</span>` : /^[A-Z]+$/.test(token) && token.length > 1 ? `<span class="sql-keyword">${h(token)}</span>` : h(token)).join('');
  $('#validation').textContent = errors.join('；');
  $('#copy-sql').disabled = errors.length > 0;
}

function render() { $('#query-language').value = state.language; renderObjects(); renderEditor(); updatePreview(); }

// 全局操作保持本地状态；不将 Demo 草稿写入任何业务配置。
document.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => { activeTab = tab.dataset.tab; render(); }));
$('#object-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-object]');
  if (!button) return;
  selected = button.dataset.object; activeTab = 'join'; render();
});
$('#add-object').addEventListener('click', () => {
  $('#dialog-options').innerHTML = catalog.map((item) => `<button class="dialog-object" data-add-source="${item.key}"><span>${h(item.label)} <small>${h(item.entity || '数据表')}</small></span><small>${h(item.table)}</small></button>`).join('');
  $('#object-dialog').showModal();
});
$('#dialog-options').addEventListener('click', (event) => {
  const button = event.target.closest('[data-add-source]');
  if (!button) return;
  const source = table(button.dataset.addSource);
  let alias = source.alias;
  let index = 2;
  while (allObjects().some((object) => object.alias === alias)) alias = `${source.alias}${index++}`;
  const join = { id: `join-${crypto.randomUUID()}`, key: source.key, alias, kind: 'LEFT JOIN', on: group([rule(`${state.main.alias}.id`, `${alias}.id`)]) };
  state.joins.push(join); selected = join.id; activeTab = 'join';
  $('#object-dialog').close(); render();
});
$('#reset').addEventListener('click', () => { state = initialState(); selected = 'join-1'; activeTab = 'join'; render(); toast('已恢复示例'); });
$('#query-language').addEventListener('change', (event) => { state.language = event.target.value; render(); });
$('#copy-sql').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(queryText); toast(`${state.language.toUpperCase()} 已复制`); }
  catch { toast('复制不可用，请选中右侧语句复制'); }
});
state = initialState();
render();
