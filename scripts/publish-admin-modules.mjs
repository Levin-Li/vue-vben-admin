// 旧脚本仍限定两个管理模块，复用标准候选、校验、发布锁和失败恢复流程。
const modules = ['@levin/admin-framework', '@levin/oak-base-admin'];
const only = process.argv.slice(2).filter((arg) => arg.startsWith('--only='));
if (only.length === 0) {
  process.argv.push('--only=' + modules.join(','));
} else {
  for (const arg of only) {
    for (const name of arg.slice('--only='.length).split(',')) {
      if (!modules.includes(name)) throw new Error('未知管理模块：' + name);
    }
  }
}
await import('./publish-packages.mjs');
