import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { poolDataAttrPolicies } from './pool-data-attr-types.mjs';

// 真实控制器归属由后端导出器生成；禁止从 URL 推测。
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const value = (flag) => {
  const index = process.argv.indexOf(flag);
  if (index === -1) return undefined;
  if (!process.argv[index + 1] || process.argv[index + 1].startsWith('--'))
    throw new Error(`缺少参数：${flag}`);
  return process.argv[index + 1];
};
const api = value('--api-dir')
  ? resolve(process.cwd(), value('--api-dir'))
  : join(root, 'src/modules/com_levin_oak_base/api');
const namespace = value('--namespace') || 'oak';
if (!/^[\w.-]+$/.test(namespace)) throw new Error('模块命名空间无效');
const contract = JSON.parse(
  readFileSync(join(api, 'data-attr-contract.json'), 'utf8'),
);
if (contract.version !== 1 || !Array.isArray(contract.policies))
  throw new Error('字段契约无效');
const ownership = Object.assign(
  Object.create(null),
  JSON.parse(readFileSync(join(api, 'data-attr-controllers.json'), 'utf8')),
);
const types = Object.assign(
  Object.create(null),
  JSON.parse(readFileSync(join(api, 'data-attr-types.json'), 'utf8')),
);
// 报表控制器单独导出；只有实际存在报表契约时才要求对应的权威元数据。
const reportPath = join(api, 'report-data-attr-contract.json');
if (existsSync(reportPath)) {
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  if (report.version !== 1 || !Array.isArray(report.policies))
    throw new Error('报表字段契约无效');
  const reportControllers = JSON.parse(
    readFileSync(join(api, 'report-data-attr-controllers.json'), 'utf8'),
  );
  const reportTypes = JSON.parse(
    readFileSync(join(api, 'report-data-attr-types.json'), 'utf8'),
  );
  contract.policies.push(...report.policies);
  Object.assign(ownership, reportControllers);
  Object.assign(types, reportTypes);
}
const output = join(api, 'data-attr-shards');
const typeOutput = join(api, 'data-attr-type-shards');
const check = process.argv.includes('--check');
const groups = new Map();
const ids = new Set();
for (const policy of contract.policies) {
  if (ids.has(policy.id) || !ownership[policy.id])
    throw new Error(`控制器归属缺失或重复：${policy.id}`);
  ids.add(policy.id);
  if (
    !types[policy.id] ||
    Object.keys(types[policy.id]).length !== Object.keys(policy.nodes).length ||
    Object.keys(policy.nodes).some((id) => !types[policy.id][id])
  )
    throw new Error(`字段类型归属缺失：${policy.id}`);
  const controller = ownership[policy.id];
  const list = groups.get(controller) || [];
  list.push(policy);
  groups.set(controller, list);
}
if (
  Object.keys(ownership).length !== ids.size ||
  Object.keys(types).length !== ids.size
)
  throw new Error('控制器或类型归属和完整契约不一致');
const files = new Map();
const typeFiles = new Map();
const { packed, byType } = poolDataAttrPolicies(contract.policies, types);
const index = contract.policies.map((policy) => ({
  id: policy.id,
  operation: policy.operation,
  methods: policy.methods,
  pathPatterns: policy.pathPatterns,
  restricted: policy.restricted,
  shard: `${namespace}:${ownership[policy.id]}`,
}));
const loaders = [];
function comparePairs([a], [b]) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
for (const [controller, policies] of [...groups].toSorted(comparePairs)) {
  const key = `${namespace}:${controller}`;
  const filename = `${createHash('sha256').update(controller).digest('hex').slice(0, 20)}.json`;
  const packedPolicies = policies.map((policy) => packed.get(policy.id));
  files.set(filename, JSON.stringify({ version: 1, policies: packedPolicies }));
  loaders.push(
    `  ${JSON.stringify(key)}: () => import('./data-attr-shards/${filename}').then((module) => materializeDataAttrTypeShard(module.default as unknown as DataAttrTypedContract, oakDataAttrTypes, oakDataAttrTypeChecksums)),`,
  );
}
const typeLoaders = [];
const typeChecksums = {};
for (const [typeId, data] of [...byType].toSorted(comparePairs)) {
  const filename = `${typeId}.json`;
  const content = JSON.stringify(data);
  typeFiles.set(filename, content);
  typeChecksums[typeId] = createHash('sha256').update(content).digest('hex');
  typeLoaders.push(
    `  ${JSON.stringify(typeId)}: () => import('./data-attr-type-shards/${filename}').then((module) => module.default as unknown as DataAttrTypeShard),`,
  );
}
const generated = `// 自动生成：node scripts/generate-data-attr-shards.mjs\nimport type { DataAttrStaticContract, DataAttrStaticIndex, DataAttrTypeShard, DataAttrTypedContract } from '@levin/admin-framework';\nimport { materializeDataAttrTypeShard } from '@levin/admin-framework';\n\nexport const oakDataAttrIndex: DataAttrStaticIndex = ${JSON.stringify({ version: 1, policies: index })};\nconst oakDataAttrTypeChecksums: Record<string, string> = ${JSON.stringify(typeChecksums)};\nconst oakDataAttrTypes: Record<string, () => Promise<DataAttrTypeShard>> = {\n${typeLoaders.join('\n')}\n};\nexport const oakDataAttrLoaders: Record<string, () => Promise<DataAttrStaticContract>> = {\n${loaders.join('\n')}\n};\n`;
const generatedPath = join(api, 'generated-data-attr-shards.ts');
for (const [directory, contents] of [
  [output, files],
  [typeOutput, typeFiles],
]) {
  if (!check) mkdirSync(directory, { recursive: true });
  for (const [name, content] of contents) {
    const path = join(directory, name);
    if (check) {
      if (readFileSync(path, 'utf8') !== content)
        throw new Error(`字段契约分片不一致：${name}`);
    } else writeFileSync(path, content);
  }
  const actual = readdirSync(directory).filter((name) =>
    name.endsWith('.json'),
  );
  if (actual.some((name) => !contents.has(name)))
    throw new Error('发现多余字段契约分片，需核对后清理');
}
if (check) {
  if (readFileSync(generatedPath, 'utf8') !== generated)
    throw new Error('字段契约分片索引不一致');
} else writeFileSync(generatedPath, generated);
process.stdout.write(
  `字段契约：${ids.size} 个接口，${files.size} 个控制器分片，${typeFiles.size} 个类型分片\n`,
);
