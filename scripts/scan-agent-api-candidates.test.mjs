import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { it } from 'vitest';

import {
  scanAgentApiCandidates,
  syncAgentCatalog,
} from './scan-agent-api-candidates.mjs';

it('扫描业务服务的声明方法并保持候选不可执行', async () => {
  const result = await scanAgentApiCandidates();
  assert.ok(
    result.files.some((file) => file.endsWith('/api/customer-service.ts')),
  );
  assert.ok(
    result.files.some(
      (file) =>
        file.includes('/admin-framework/') && file.endsWith('-service.ts'),
    ),
  );
  assert.ok(
    result.candidates.some(
      (entry) =>
        entry.owner === 'CustomerService' &&
        entry.method === 'list' &&
        entry.title === '客户' &&
        entry.controllerClass ===
          'com.levin.oak.base.controller.BizCustomerController' &&
        entry.permissionMetadata,
    ),
  );
  assert.ok(
    result.candidates.some(
      (entry) => entry.owner === 'CustomerService' && entry.method === 'update',
    ),
  );
  assert.ok(result.candidates.every((entry) => entry.executable === false));
  assert.ok(
    result.candidates.some(
      (entry) =>
        entry.owner === 'invitationRegisterService' &&
        entry.method === 'redeem',
    ),
  );
  assert.ok(
    result.candidates.some(
      (entry) =>
        entry.owner === 'OakWorkflowRuntimeService' &&
        entry.inheritedFrom === 'WorkflowRuntimeService',
    ),
  );
  assert.ok(
    !result.candidates.some(
      (entry) =>
        entry.owner === 'CustomerService' &&
        entry.method === 'buildRequestPath',
    ),
  );
  assert.deepEqual(result, await scanAgentApiCandidates());
});

it('继承、覆盖、计算名称与动态对象均不会静默遗漏', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'agent-api-scan-'));
  try {
    const api = path.join(dir, 'api');
    await mkdir(api);
    await writeFile(
      path.join(api, 'base-service.ts'),
      `
      export class Base { list() {} protected hidden() {} action = () => 1; }
      export const objectService = { go() {}, ...runtime };
    `,
    );
    await writeFile(
      path.join(api, 'child-service.ts'),
      `
      export class Child extends Base { list() {} [dynamicName]() {} }
    `,
    );
    await writeFile(
      path.join(api, 'js-service.js'),
      'export function readItem(id) { return id; }',
    );
    await writeFile(
      path.join(api, 'generated-data-attr-shards.ts'),
      'export const oakDataAttrLoaders = { fake: () => 1 };',
    );
    await writeFile(
      path.join(api, 'register-lazy-data-attr-contract.ts'),
      'export function registerLazyOakDataAttrContract() {}',
    );
    const result = await scanAgentApiCandidates({
      repoRoot: dir,
      businessRoot: dir,
    });
    const child = result.candidates.filter((entry) => entry.owner === 'Child');
    assert.equal(child.filter((entry) => entry.method === 'list').length, 1);
    assert.ok(
      child.some(
        (entry) => entry.method === 'action' && entry.inheritedFrom === 'Base',
      ),
    );
    assert.ok(child.some((entry) => entry.dynamic));
    assert.ok(!child.some((entry) => entry.method === 'hidden'));
    assert.ok(
      result.unresolved.some((entry) => entry.owner === 'objectService'),
    );
    assert.ok(result.candidates.some((entry) => entry.method === 'readItem'));
    assert.ok(
      !result.files.some((file) =>
        file.endsWith('generated-data-attr-shards.ts'),
      ),
    );
    assert.ok(
      !result.candidates.some(
        (entry) => entry.method === 'registerLazyOakDataAttrContract',
      ),
    );
    assert.ok(result.candidates.every((entry) => entry.executable === false));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('构建自动同步新增、改名、参数和权限调整及删除，重复扫描不重写', async () => {
  const repoRoot = await mkdtemp(
    path.join(os.tmpdir(), 'agent-catalog-build-'),
  );
  const api = path.join(
    repoRoot,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base/api',
  );
  const source = path.join(api, 'orders-service.ts');
  const bindings = path.join(api, 'generated-agent-services.ts');
  try {
    await mkdir(api, { recursive: true });
    const declaration =
      "@Service({controllerClass:'example.Orders',title:'订单'}) export class Orders { @ResAuthorize({action:'查询列表'}) list(id:string){} } export const orders=new Orders();";
    await writeFile(source, declaration);
    const initial = await syncAgentCatalog({ repoRoot });
    assert.equal(initial.updated, 2);
    assert.match(await readFile(bindings, 'utf8'), /orders as service0/);
    const repeat = await syncAgentCatalog({ repoRoot });
    assert.equal(repeat.updated, 0);
    await writeFile(
      source,
      declaration
        .replace('list(id:string)', 'retrieve(code:number)')
        .replace('查询列表', '查看详情'),
    );
    await assert.rejects(syncAgentCatalog({ repoRoot, check: true }), /过期/);
    const next = await syncAgentCatalog({ repoRoot });
    assert.equal(next.updated, 1);
    const [candidate] = next.result.candidates;
    assert.equal(candidate.method, 'retrieve');
    assert.equal(candidate.action, '查看详情');
    assert.equal(candidate.parameters[0].type, 'number');
    assert.equal(candidate.executable, false);
    await writeFile(
      source,
      declaration.replace("@ResAuthorize({action:'查询列表'})", ''),
    );
    await syncAgentCatalog({ repoRoot });
    assert.doesNotMatch(await readFile(bindings, 'utf8'), /orders as/);
    await rm(source);
    const removed = await syncAgentCatalog({ repoRoot });
    assert.deepEqual(removed.result.candidates, []);
    const last = await syncAgentCatalog({ repoRoot, check: true });
    assert.equal(last.updated, 0);
  } finally {
    await rm(repoRoot, { recursive: true, force: true });
  }
});
