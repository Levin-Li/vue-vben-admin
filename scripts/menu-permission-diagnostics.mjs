// 只关联当前版本已导出的精确接口。字段组是审查候选，不参与授权合并。
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function indexPolicies(dir) {
  const file = join(dir, 'api/data-attr-contract.json');
  const index = new Map(),
    byController = new Map();
  for (const name of [
    'data-attr-contract.json',
    'report-data-attr-contract.json',
  ]) {
    const file = join(dir, 'api', name);
    const controllerFile = file.replace('-contract.json', '-controllers.json');
    const controllers = existsSync(controllerFile)
      ? JSON.parse(readFileSync(controllerFile, 'utf8'))
      : {};
    if (existsSync(file))
      for (const policy of JSON.parse(readFileSync(file, 'utf8')).policies) {
        for (const path of policy.pathPatterns) {
          const prefix = '/com.levin.oak.base/V1/api';
          if (!path.startsWith(prefix + '/') || !policy.operation) continue;
          const ref = path.slice(prefix.length);
          const owner = controllers[policy.id];
          if (owner) {
            const key = owner + '#' + policy.operation;
            if (!byController.has(key)) byController.set(key, new Set());
            byController.get(key).add(ref);
          }
          const list = index.get(ref) ?? [];
          list.push(policy);
          index.set(ref, list);
        }
      }
  }
  const resolve = (ref, verb) => {
    const candidates = (index.get(ref) || []).filter(
      (p) => !verb || !p.methods.length || p.methods.includes(verb),
    );
    const ops = new Set(candidates.map((p) => p.operation));
    if (ops.size !== 1) return;
    return {
      operation: candidates[0].operation,
      fieldGroups: [
        ...new Set(
          candidates.flatMap((p) =>
            p.groups.filter((g) => g.authorizable).map((g) => g.id),
          ),
        ),
      ].sort(),
    };
  };
  resolve.uniqueEndpoint = (controller, operation) => {
    const candidates = byController.get(controller + '#' + operation);
    if (candidates?.size !== 1) return;
    const [endpoint] = candidates;
    if (resolve(endpoint)?.operation === operation) return endpoint;
  };
  return resolve;
}

export function category(text) {
  if (/条件显示|租户联动/.test(text)) return '条件控件';
  if (/未定位到唯一触发操作|需确认归属或动作|不自动归入|受控调用/.test(text))
    return '操作归属待确认';
  if (/动态回调|动态绑定/.test(text)) return '回调待解析';
  if (/动态服务|动态方法|动态选项地址/.test(text)) return '动态接口';
  if (text.includes('后端契约')) return '缺少唯一后端契约';
  if (text.includes('未确定需要额外授权')) return '页面入口待核对';
  return '服务声明待核对';
}
export function summarize(audit) {
  const summaries = {};
  for (const [
    page,
    { review, conditional = [], modelOperations = [] },
  ] of Object.entries(audit)) {
    if (!review.length && !conditional.length && !modelOperations.length)
      continue;
    const counts = {};
    for (const text of review) {
      const type = category(text);
      counts[type] = (counts[type] || 0) + 1;
    }
    if (conditional.length) counts['按条件读取'] = conditional.length;
    if (modelOperations.length)
      counts['运行时模型操作'] = modelOperations.length;
    summaries[page] = counts;
  }
  return summaries;
}
