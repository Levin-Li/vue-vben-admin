import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const script = resolve(
  dirname(fileURLToPath(import.meta.url)),
  'generate-data-attr-shards.mjs',
);
const fixture = resolve(
  dirname(script),
  '../../../../apps/bootstrap-app/tests/e2e/fixtures/field-group-lazy-contract',
);

it('合并独立控制器契约并以只读检查发现分片漂移', () => {
  const directory = mkdtempSync(join(tmpdir(), 'data-attr-generator-'));
  try {
    for (const name of [
      'data-attr-contract.json',
      'data-attr-controllers.json',
      'data-attr-types.json',
    ])
      writeFileSync(join(directory, name), readFileSync(join(fixture, name)));
    const base = JSON.parse(
      readFileSync(join(directory, 'data-attr-contract.json'), 'utf8'),
    );
    const controllers = JSON.parse(
      readFileSync(join(directory, 'data-attr-controllers.json'), 'utf8'),
    );
    const types = JSON.parse(
      readFileSync(join(directory, 'data-attr-types.json'), 'utf8'),
    );
    const original = base.policies[0];
    const report = {
      ...original,
      id: 'report-fixture-id',
      pathPatterns: ['/fixture/report'],
    };
    writeFileSync(
      join(directory, 'report-data-attr-contract.json'),
      JSON.stringify({ version: 1, policies: [report] }),
    );
    writeFileSync(
      join(directory, 'report-data-attr-controllers.json'),
      JSON.stringify({ [report.id]: 'example.ReportController' }),
    );
    writeFileSync(
      join(directory, 'report-data-attr-types.json'),
      JSON.stringify({ [report.id]: types[original.id] }),
    );
    const run = (...args) =>
      execFileSync(
        process.execPath,
        [script, '--api-dir', directory, '--namespace', 'fixture', ...args],
        { stdio: 'pipe' },
      );
    run();
    run('--check');
    expect(
      readFileSync(join(directory, 'generated-data-attr-shards.ts'), 'utf8'),
    ).toContain(report.id);
    expect(Object.keys(controllers)).toHaveLength(base.policies.length);
    writeFileSync(join(directory, 'report-data-attr-types.json'), '{}');
    expect(() => run('--check')).toThrow();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
