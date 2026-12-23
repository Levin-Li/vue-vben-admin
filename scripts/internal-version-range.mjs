export function parseVersion(version, name) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version || ''));
  if (
    !match ||
    match
      .slice(1)
      .some(
        (part) =>
          !Number.isSafeInteger(Number(part)) || String(Number(part)) !== part,
      )
  )
    throw new Error(`${name} 缺少稳定的 x.y.z 版本`);
  return match.slice(1).map(Number);
}

export function compareVersions(left, right, name) {
  const leftParts = parseVersion(left, name);
  const rightParts = parseVersion(right, name);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] - rightParts[index];
    }
  }
  return 0;
}

// 仅支持完整的稳定版本和补丁兼容范围，拒绝含糊的最低版本。
export function acceptsVersion(range, version, name) {
  const target = parseVersion(version, name);
  if (range === version) return true;
  if (typeof range !== 'string' || !range.startsWith('~')) return false;
  const minimum = range.slice(1);
  const [major, minor, patch] = parseVersion(minimum, name);
  return (
    major === target[0] &&
    minor === target[1] &&
    target[2] >= patch
  );
}

// 同一兼容线保留消费者声明的最低版本，不随每次构建滚动抬高。
export function syncedDependency(section, declared, target, name) {
  parseVersion(target, name);
  if (section === 'devDependencies') return 'workspace:*';
  const prefix = section === 'peerDependencies' ? '' : 'workspace:';
  const range = declared.startsWith('workspace:')
    ? declared.slice(10)
    : declared;
  if (range === '*') {
    if (declared !== 'workspace:*') throw new Error(name + ' 不允许通配版本');
    return prefix + '~' + target;
  }
  const minimum = range.replace(/^~/, '');
  if (compareVersions(target, minimum, name) < 0) {
    throw new Error(name + ' 目标版本 ' + target + ' 低于最低版本 ' + minimum);
  }
  return (
    prefix +
    '~' +
    (acceptsVersion('~' + minimum, target, name) ? minimum : target)
  );
}
