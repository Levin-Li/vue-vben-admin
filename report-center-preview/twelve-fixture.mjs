// 仅访问指定本机测试端口。一次性凭据保存在隔离服务的私有生成目录，禁止打印。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
export const modelCases = JSON.parse(
  fs.readFileSync(
    fileURLToPath(new URL('./twelve-model-fixtures.json', import.meta.url)),
  ),
);
export async function startFixture(scope) {
  const dir = path.resolve(process.env.DATA);
  const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const bridge = fs
    .readFileSync(path.join(dir, 'twelve-bridge'), 'utf8')
    .trim();
  assert.match(bridge, /^\/tmp\/report-browser-report-twelve-\w+$/);
  const { port } = JSON.parse(fs.readFileSync(bridge + '.json', 'utf8'));
  assert(Number.isSafeInteger(port) && port > 0 && port <= 65535);
  const workspace = bridge.replace('report-browser-', '');
  const stats = fs.lstatSync(workspace);
  assert(
    stats.isDirectory() &&
      !stats.isSymbolicLink() &&
      stats.uid === process.getuid() &&
      !(stats.mode & 0o077),
  );
  const sessionFile = path.join(workspace, 'session.json');
  if (!fs.existsSync(sessionFile)) {
    const response = await fetch(
      'http://127.0.0.1:' + port + '/fixture/session',
      { redirect: 'error' },
    );
    assert(response.ok);
    fs.writeFileSync(sessionFile, JSON.stringify(await response.json()), {
      flag: 'wx',
      mode: 0o600,
    });
  }
  const session = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
  const app = 'http://127.0.0.1:52846';
  const root =
    '/@fs/' +
    path.resolve(
      'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
    );
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1550, height: 1000 },
    });
    page.on('pageerror', (e) =>
      console.log('浏览器错误', e.message.slice(0, 180)),
    );
    page.on('response', (r) => {
      if (r.status() >= 400)
        console.log('HTTP', r.status(), new URL(r.url()).pathname.slice(-72));
    });
    await page.addInitScript(
      ({ session, app }) => {
        if (location.origin === app)
          sessionStorage.setItem(
            'report-isolated-demo-session-v1',
            JSON.stringify({ ...session, allowReload: true }),
          );
      },
      { session, app },
    );
    await page.goto(app + '/isolated-crud.html', { timeout: 90000 });
    await page.waitForFunction(
      () => document.body.innerText.includes('打开测试报表'),
      {},
      { timeout: 45000 },
    );
    const result = await page.evaluate(
      async ({ root, org }) => {
        const { reportSkills } = await import(root + '/agent-report-skills.ts');
        const ctx = await import(
          root +
            '/../../../../admin-framework/src/framework-commons/app/global-org-context-state.ts'
        );
        ctx.setGlobalUserOrgContextEnabled(true);
        ctx.setCurrentGlobalOrgId(org);
        const skills = reportSkills(async () => {});
        window.action = (id) => skills.find((s) => s.id.endsWith('.' + id));
        const info = await window
          .action('catalog')
          .execute({ section: 'external' });
        return [skills.map((s) => [s.id, s.available()]), info.count];
      },
      { root, org: session.fixtureOrgId },
    );
    console.log('目录', result);
    // 只对测试模型输入做可逆目录别名转换，字段和值不作业务改写。
    const metadata = await page.evaluate(async () => {
      const info = await window
        .action('catalog')
        .execute({ section: 'external' });
      const src = info.data.find((d) => d.name === '隔离外部源');
      if (!src) throw Error('未找到指定的隔离源');
      const response = await window
        .action('catalog')
        .execute({ section: 'external', connection: src.id });
      if (!response.data.some((t) => t.title === 'base_pay_order'))
        throw Error('请检查专项测试表');
      return { dataSourceId: src.id };
    });
    const db = await page.evaluate(
      async ({ root, id }) => {
        const { ReportDefinitionManagementService } = await import(
          root + '/api/report-definition-management-service.ts'
        );
        return new ReportDefinitionManagementService(
          true,
        ).designDataSourceMetadata(id);
      },
      { root, id: metadata.dataSourceId },
    );
    const table = db.tables.find((x) => x.name === 'base_pay_order');
    const aliases = new Map(table.fields.map((f) => [f.name, f.id]));
    const idsFile = path.join(
      dir,
      scope + '-' + path.basename(workspace) + '.json',
    );
    const ids = fs.existsSync(idsFile)
      ? JSON.parse(fs.readFileSync(idsFile))
      : {};
    const save = () => fs.writeFileSync(idsFile, JSON.stringify(ids));
    await page.evaluate(async (root) => {
      const { ReportDefinitionManagementService } = await import(
        root + '/api/report-definition-management-service.ts'
      );
      const { ReportPreviewService } = await import(
        root + '/api/report-preview-service.ts'
      );
      window.svc = new ReportDefinitionManagementService(true);
      window.view = new ReportPreviewService(true);
      window.version = (d) => ({
        reportId: d.reportId,
        expectedLock: d.optimisticLock,
        expectedDefinitionVersion: d.definitionVersion,
      });
    }, root);
    page.setDefaultTimeout(9000);

    return {
      page,
      browser,
      root,
      dir,
      session,
      port,
      metadata,
      table,
      aliases,
      ids,
      save,
    };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
