import { expect, it } from 'vitest';
import {
  readFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanExperts } from '../packages/business/admin-framework/scripts/experts.mjs';

it('新角色无需登记，摘要无正文，拒绝重复、超限和越界文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'expert-test-'));
  try {
    const card =
      '---\nname: 运输调度员\ndescription: 车队排班\n---\n仅用于测试的正文';
    const a = join(dir, 'dispatch.md'),
      b = join(dir, 'second.md');
    writeFileSync(a, card);
    expect(scanExperts(dir)).toEqual([
      {
        id: 'dispatch',
        name: '运输调度员',
        description: '车队排班',
        keywords: [],
      },
    ]);
    writeFileSync(b, card);
    expect(() => scanExperts(dir)).toThrow();
    rmSync(b);
    symlinkSync(a, b);
    expect(() => scanExperts(dir)).toThrow();
    rmSync(b);
    for (const value of [
      card + 'a'.repeat(1600),
      card.replace('description', 'other'),
      '无文件头',
    ]) {
      writeFileSync(a, value);
      expect(() => scanExperts(dir)).toThrow();
    }
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

it('提交的专家摘要与目录一致', () => {
  const dir = join(
    process.cwd(),
    'packages/business/admin-framework/src/framework-commons/app/ai-agent/experts',
  );
  expect(JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8'))).toEqual(
    scanExperts(dir),
  );
});
