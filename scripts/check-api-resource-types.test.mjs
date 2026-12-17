import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('实体常量按真实实体名称解析，错误资源和未知实体被拒绝', () => {
  const root = resolve(import.meta.dirname, '../../..');
  const temp = mkdtempSync(join(tmpdir(), 'report-api-contract-'));
  const files = [
    'frontend/admin/scripts/check-api-resource-types.mjs',
    'frontend/admin/packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-shared-dataset-service.ts',
    'admin-api/src/main/java/com/levin/oak/base/controller/BizReportSharedDatasetController.java',
    'entities/src/main/java/com/levin/oak/base/entities/ReportDataset.java',
  ];
  try {
    for (const file of files) {
      const target = join(temp, file); mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(root, file), target);
    }
    const run = () => spawnSync(process.execPath, [join(temp, files[0])], { encoding: 'utf8' });
    assert.equal(run().status, 0);
    const service = join(temp, files[1]); const serviceText = readFileSync(service, 'utf8');
    writeFileSync(service, serviceText.replaceAll('平台数据-报表数据集', '平台数据-错误数据集'));
    assert.notEqual(run().status, 0);
    writeFileSync(service, serviceText);
    const controller = join(temp, files[2]);
    writeFileSync(controller, readFileSync(controller, 'utf8').replaceAll('E_ReportDataset.BIZ_NAME', 'E_UnknownEntity.BIZ_NAME'));
    assert.notEqual(run().status, 0);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
