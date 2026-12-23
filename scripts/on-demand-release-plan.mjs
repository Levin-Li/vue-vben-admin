import { isDeepStrictEqual } from 'node:util';

import {
  compareVersions,
  parseVersion,
  syncedDependency,
} from './internal-version-range.mjs';

const dependencySections = [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
];

function internalDependencies(packageInfo, knownNames) {
  const manifest = packageInfo.packageJson || {};
  return dependencySections.flatMap((section) =>
    Object.keys(manifest[section] || {}).filter((name) => knownNames.has(name)),
  );
}

// 只排除自身版本和生成时间，依赖下限、导出等实际变化仍需发布。
export function isGeneratedMetadataOnly(path, previous, current) {
  if (path.endsWith('/package.json')) {
    const before = JSON.parse(previous);
    const after = JSON.parse(current);
    delete before.version;
    delete after.version;
    return isDeepStrictEqual(before, after);
  }
  if (!path.endsWith('/package-version.mjs')) return false;
  const normalize = (value) =>
    value.replace(/^ *(?:buildTime|version): '[^']*', *$/gm, '').trim();
  return normalize(previous) === normalize(current);
}

function isDeliveryPath(path) {
  const normalized = path.replaceAll('\\', '/');
  if (
    /(?:^|\/)(?:__tests__|tests|dist|node_modules|project-reference)(?:\/|$)/.test(
      normalized,
    )
  ) {
    return false;
  }
  return !/(?:^|\/)[^/]+\.(?:test|spec)\.[^/]+$/.test(normalized);
}

export function collectChangedPackages(packages, changedPaths) {
  const selected = new Set();

  // 只把可发布包内的交付文件归属到最近的包目录；测试和构建产物不触发升版。
  for (const changedPath of changedPaths) {
    const normalized = changedPath.replaceAll('\\', '/');
    if (!isDeliveryPath(normalized)) continue;
    const owner = packages
      .filter(({ path }) => normalized.startsWith(`${path}/`))
      .toSorted((left, right) => right.path.length - left.path.length)[0];
    if (owner) selected.add(owner.name);
  }

  return packages
    .filter(({ name }) => selected.has(name))
    .map(({ name }) => name);
}

export function selectReleasePackages(packages, seedNames, current, baseline) {
  const known = new Set(packages.map(({ name }) => name));
  const selected = new Set(seedNames);
  for (const name of selected) {
    if (!known.has(name)) throw new Error('未知可发布包：' + name);
  }

  // Set 会继续遍历新增候选。每次只向下检查一条直接依赖边。
  for (const upstream of selected) {
    const target = preparePackageVersions(current, baseline, [upstream])
      .packages[upstream];
    for (const consumer of packages) {
      for (const section of dependencySections) {
        const declared = consumer.packageJson[section]?.[upstream];
        if (
          declared !== undefined &&
          syncedDependency(section, declared, target, upstream) !== declared
        ) {
          selected.add(consumer.name);
        }
      }
    }
  }
  return packages
    .filter(({ name }) => selected.has(name))
    .map(({ name }) => name);
}

export function topologicalLayers(packages, selectedNames) {
  const selected = new Set(selectedNames);
  const knownNames = new Set(packages.map(({ name }) => name));
  const pending = new Set(selectedNames);
  const layers = [];

  // 每一层只包含内部上游已完成的节点，层内节点可以并行执行。
  while (pending.size > 0) {
    const ready = packages
      .filter(({ name }) => pending.has(name))
      .filter((packageInfo) =>
        internalDependencies(packageInfo, knownNames).every(
          (name) => !selected.has(name) || !pending.has(name),
        ),
      )
      .map(({ name }) => name);
    if (ready.length === 0) {
      throw new Error(`发布包内部依赖存在循环：${[...pending].join(', ')}`);
    }
    layers.push(ready);
    for (const name of ready) pending.delete(name);
  }

  return layers;
}

export function preparePackageVersions(
  currentConfig,
  baselineConfig,
  selectedNames,
) {
  const next = {
    ...currentConfig,
    packages: { ...currentConfig.packages },
  };

  // 已准备但尚未发布的候选版本保持不变，避免失败重试时再次递增。
  for (const name of selectedNames) {
    const current = next.packages[name];
    const baseline =
      baselineConfig.packages?.[name] || baselineConfig.releaseVersion;
    if (compareVersions(current, baseline, name) < 0) {
      throw new Error(`${name} 当前版本低于上次基线：${current} < ${baseline}`);
    }
    if (current === baseline) {
      const [major, minor, patch] = parseVersion(current, name);
      next.packages[name] = `${major}.${minor}.${patch + 1}`;
    }
  }

  return next;
}
