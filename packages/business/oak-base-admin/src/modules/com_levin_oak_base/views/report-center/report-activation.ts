import { dateKey } from './report-date-comparison';
import type { ReportFormula as Formula } from '../../api/report-definition-management-service';
import type { ExpressionVariable } from './report-query-expression';
import { compare } from './report-formats';

export const ruleLabels: Record<string, string> = {
  NOT_NULL: '有值',
  IS_NULL: '无值',
  EQ: '等于',
  NE: '不等于',
  GT: '大于',
  GE: '大于等于',
  LT: '小于',
  LE: '小于等于',
  BETWEEN: '介于…之间',
  NOT_BETWEEN: '不介于…之间',
  CONTAINS: '包含',
  PREFIX: '开头为',
  SUFFIX: '结尾为',
  ONE_OF: '属于',
  NOT_IN: '不属于',
};
export function operatorsFor(type: string) {
  const options = ['NOT_NULL', 'IS_NULL'];
  if (type.endsWith('_RANGE')) return options;
  if (type.startsWith('LIST:')) return [...options, 'CONTAINS'];
  options.push('EQ', 'NE', 'ONE_OF', 'NOT_IN');
  if (['DECIMAL', 'INTEGER', 'NUMBER', 'DATE', 'DATETIME'].includes(type))
    options.push('GT', 'GE', 'LT', 'LE', 'BETWEEN', 'NOT_BETWEEN');
  if (['STRING', 'TEXT', 'ENUM', 'TIME_GRAIN'].includes(type))
    options.push('CONTAINS', 'PREFIX', 'SUFFIX');
  return options;
}
export function ruleSummary(
  node: Formula,
  variables: ExpressionVariable[],
): string {
  const args = node.args ?? [];
  if (node.op === 'NOT')
    return '取反（' + ruleSummary(args[0]!, variables) + '）';
  if (['AND', 'OR'].includes(node.op))
    return (
      '（' +
      args
        .map((item) => ruleSummary(item, variables))
        .join(node.op === 'AND' ? ' 且 ' : ' 或 ') +
      '）'
    );
  const variable = args[0];
  const item = variables.find(
    (v) => v.id === variable?.name && !!v.page === (variable?.op === 'PARAM'),
  );
  return (
    (variable?.op === 'PARAM'
      ? item?.local
        ? '图表参数'
        : '页面筛选参数'
      : '用户环境') +
    ' · ' +
    (item?.title ?? '变量不可用') +
    (variable?.value?.endsWith(':START') ? ' · 范围开始' : variable?.value?.endsWith(':END') ? ' · 范围结束' : '') +
    ' ' +
    ruleLabels[node.op] +
    ' ' +
    args
      .slice(1)
      .map((a) => a.value)
      .join(node.op.endsWith('BETWEEN') ? ' 至 ' : '、')
  );
}
export function ruleSize(node?: Formula): number {
  if (!node) return 0;
  return ['AND', 'OR', 'NOT'].includes(node.op)
    ? (node.args ?? []).reduce((n, x) => n + ruleSize(x), 0)
    : 1;
}
// 本地试算和模拟输入只用于反馈，不能提交为真实判断结果。
export function evaluateRule(
  node: Formula,
  variables: ExpressionVariable[],
  samples: Record<string, string> = {},
): boolean {
  const args = node.args ?? [],
    op = node.op;
  const test = (item: Formula) => evaluateRule(item, variables, samples);
  if (op === 'AND') return args.length > 0 && args.every(test);
  if (op === 'OR') return args.some(test);
  if (op === 'NOT') return !test(args[0]!);
  const variable = args[0],
    v = variables.find(
      (x) => x.id === variable?.name && !!x.page === (variable?.op === 'PARAM'),
    );
  if (
    !variable ||
    !['PARAM', 'ENV'].includes(variable.op) ||
    args.slice(1).some((a) => a.op !== 'TEXT' || typeof a.value !== 'string')
  )
    throw Error('生效规则只允许参数、用户环境和常量');
  if (!v) throw Error('生效条件变量已失效');
  const range = v.type.endsWith('_RANGE');
  const endpoint = variable.value?.split(':')[1];
  if (variable.value?.includes(':') && (!range || !v.page ||
      (variable.value !== v.type+':START' && variable.value !== v.type+':END')))
    throw Error('请选择有效的范围端点');
  const type = v.type.replace('_RANGE', '');
  if (!operatorsFor(endpoint ? type : v.type).includes(op))
    throw Error('生效条件变量或操作已失效');
  const key = variable.op + ':' + v.id;
  const fallback =
    (
      {
        INTEGER: '1',
        DECIMAL: '1',
        NUMBER: '1',
        DATE: '2026-01-01',
        DATETIME: '2026-01-01T00:00',
        BOOLEAN: 'true',
      } as Record<string, string>
    )[type] ?? (type.startsWith('LIST:') ? '示例1,示例2' : '示例1');
  const raw = samples[key] ?? (range ? fallback + '/' + fallback : fallback);
  const pair = raw.split('/');
  if (range && raw.trim()) {
    if (pair.length !== 2 || pair.some(bound => (type === 'DATE') !== (bound.length === 10)))
      throw Error('请按开始/结束填写模拟范围');
    if (dateKey(pair[0]!) > dateKey(pair[1]!)) throw Error('范围开始不能大于结束');
  }
  const value = endpoint && raw.trim() ? pair[endpoint === 'START' ? 0 : 1]! : raw;
  if (op === 'IS_NULL') return !value.trim();
  if (op === 'NOT_NULL') return !!value.trim();
  if (!value.trim()) return false;
  const constants = args.slice(1).map((a) => a.value ?? '');
  const literal = constants[0] ?? '';
  const date = type === 'DATE' || type === 'DATETIME';
  if (date) {
    if (type === 'DATE' && constants.some(c => c.length !== 10)) throw Error('请填写日期');
    constants.forEach(c => dateKey(c));
  }
  if (op.endsWith('BETWEEN')) {
    if (constants.length !== 2) throw Error('请填写范围开始和结束');
    if (date ? dateKey(literal) > dateKey(constants[1]!, true) : compare(literal, constants[1]!, 'NUMBER') > 0)
      throw Error('范围开始不能大于结束');
  }
  const cmp = (b: string) => {
    if (date) {
      const actual = dateKey(value);
      return actual < dateKey(b) ? -1 : actual > dateKey(b, true) ? 1 : 0;
    }
    if (['INTEGER', 'DECIMAL', 'NUMBER'].includes(type)) {
      const result = compare(value, b, 'NUMBER');
      if (Number.isNaN(result)) throw Error('请检查生效条件的数值或日期');
      return result;
    }
    return value === b ? 0 : 1;
  };
  switch (op) {
    case 'EQ':
      return cmp(literal) === 0;
    case 'NE':
      return cmp(literal) !== 0;
    case 'GE':
      return cmp(literal) >= 0;
    case 'GT':
      return cmp(literal) > 0;
    case 'LT':
      return cmp(literal) < 0;
    case 'LE':
      return cmp(literal) <= 0;
    case 'BETWEEN':
    case 'NOT_BETWEEN':
      return (
        (cmp(literal) >= 0 && cmp(constants[1]!) <= 0) === (op === 'BETWEEN')
      );
    case 'ONE_OF':
    case 'NOT_IN':
      return constants.some((c) => cmp(c) === 0) === (op === 'ONE_OF');
    case 'CONTAINS':
      return type.startsWith('LIST:')
        ? value.split(',').includes(literal)
        : value.includes(literal);
    case 'PREFIX':
      return value.startsWith(literal);
    case 'SUFFIX':
      return value.endsWith(literal);
    default:
      throw Error('生效规则无效');
  }
}
export function simulatedExpression(
  node: Formula,
  variables: ExpressionVariable[],
): Formula | undefined {
  if (node.enabledWhen && !evaluateRule(node.enabledWhen, variables)) return;
  if (!node.args) return node;
  const args: Formula[] = [];
  if (node.op === 'CASE') {
    for (let i = 0; i < node.args.length - 1; i += 2) {
      const when = simulatedExpression(node.args[i]!, variables);
      if (when)
        args.push(when, simulatedExpression(node.args[i + 1]!, variables)!);
    }
    const otherwise = simulatedExpression(node.args.at(-1)!, variables)!;
    if (!args.length) return otherwise;
    args.push(otherwise);
  } else {
    for (const child of node.args) {
      const active = simulatedExpression(child, variables);
      if (active) args.push(active);
      else if (!['AND', 'OR', 'NOT'].includes(node.op))
        throw Error('表达式缺少操作数');
    }
    if (!args.length && ['AND', 'OR', 'NOT'].includes(node.op)) return;
  }
  return { ...node, args };
}
