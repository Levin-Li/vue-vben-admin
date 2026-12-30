// 条件树只存结构化数据，不执行输入表达式或 SQL。
let sequence = 0;
const id = () => `node-${++sequence}`;
export const clone = (value) => structuredClone(value);
export const rule = (left = '', right = '', rightKind = 'field', op = '=') => ({
  id: id(), type: 'rule', not: false, left, op, rightKind, right,
});
export const group = (children = [], logic = 'AND') => ({
  id: id(), type: 'group', not: false, logic, children,
});
export const operators = ['=', '<>', '>', '>=', '<', '<=', 'LIKE', 'IN', 'IS NULL', 'IS NOT NULL'];

// 文本值统一转义；字段必须来自调用方传入的可信目录。
export function literal(value, kind) {
  if (kind === 'null') return 'NULL';
  if (kind === 'number') {
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(String(value).trim())) throw new Error('请输入有效数字');
    return String(value).trim();
  }
  if (kind === 'boolean') return value === 'true' ? 'TRUE' : 'FALSE';
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function operand(value, kind, fields) {
  if (kind !== 'field') return literal(value, kind);
  const field = fields.find((item) => item.value === value);
  if (!field) throw new Error('请选择有效字段');
  return field.expression || field.value;
}

// 递归保留括号与 NOT 的作用范围，空组不自动解释成恒真条件。
export function conditionExpression(node, fields) {
  let sql;
  if (node.type === 'group') {
    if (!node.children.length) throw new Error('条件组不能为空');
    if (!['AND', 'OR'].includes(node.logic)) throw new Error('无效的逻辑关系');
    sql = `(${node.children.map((child) => conditionExpression(child, fields)).join(` ${node.logic} `)})`;
  } else {
    if (!operators.includes(node.op)) throw new Error('无效的比较运算符');
    const left = operand(node.left, 'field', fields);
    if (['IS NULL', 'IS NOT NULL'].includes(node.op)) {
      sql = `${left} ${node.op}`;
    } else if (node.op === 'IN') {
      if (!['text', 'number'].includes(node.rightKind)) throw new Error('IN 请使用文本或数字列表');
      const values = String(node.right).split(',').map((item) => item.trim());
      if (values.some((item) => !item)) throw new Error('IN 列表不能为空');
      sql = `${left} IN (${values.map((value) => literal(value, node.rightKind)).join(', ')})`;
    } else {
      sql = `${left} ${node.op} ${operand(node.right, node.rightKind, fields)}`;
    }
  }
  return node.not ? `NOT (${sql})` : sql;
}

// 通用遍历用于定位编辑节点、引用保护与对象别名变更。
export function findNode(tree, nodeId) {
  if (tree.id === nodeId) return tree;
  for (const child of tree.children || []) {
    const found = findNode(child, nodeId);
    if (found) return found;
  }
  return null;
}

export function visit(tree, callback) {
  callback(tree);
  for (const child of tree.children || []) visit(child, callback);
}

export function removeNode(tree, nodeId) {
  if (tree.type !== 'group') return;
  tree.children = tree.children.filter((child) => child.id !== nodeId);
  for (const child of tree.children) removeNode(child, nodeId);
}

// CASE 是有序分支列表，各 WHEN 直接复用条件树。
export function caseExpression(definition, fields) {
  if (!definition.branches.length) throw new Error('CASE 至少需要一个 WHEN 分支');
  const branches = definition.branches.map((branch) =>
    `  WHEN ${conditionExpression(branch.when, fields)} THEN ${operand(branch.value, branch.kind, fields)}`);
  return ['CASE', ...branches, `  ELSE ${operand(definition.otherwise, definition.elseKind, fields)}`, 'END'].join('\n');
}
