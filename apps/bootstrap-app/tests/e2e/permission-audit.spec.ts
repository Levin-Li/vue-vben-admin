import { test, expect } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';
import inventory from '../../../../scripts/admin-page-inventory.json' with { type: 'json' };
import audit from '../../../../scripts/menu-permission-report.json' with { type: 'json' };

const targets = new Set(
  (process.env.CRUD_AUDIT_RESOURCES || '').split(',').filter(Boolean),
);
const pages = inventory.routes.filter(
  (r) => r.classification === 'shared-crud',
);
const enabled = process.env.CRUD_PERMISSION_AUDIT === '1';
if (
  enabled &&
  (!targets.size ||
    [...targets].some((r) => !pages.some((p) => p.resource === r)))
)
  throw Error('请指定清单中的标准资源');
for (const entry of pages.filter(
  (p) => !targets.size || targets.has(p.resource),
)) {
  test(
    '普通员工页面依赖 ' + entry.resource,
    async ({ page, baseURL }, info) => {
      test.skip(!enabled, '按需运行，仅在隔离本机环境使用指定测试账号');
      if (
        baseURL !== 'http://127.0.0.1:5788' ||
        !process.env.PLAYWRIGHT_CRUD_ACCOUNT ||
        !process.env.PLAYWRIGHT_CRUD_PASSWORD
      )
        throw Error('请配置隔离验收站点和专用普通员工账号');
      await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
      const key =
        'modules/com_levin_oak_base/' + entry.view.replace(/^\.\//, '');
      const declared = audit[key as keyof typeof audit];
      expect(declared).toBeDefined();
      const known = new Set(Object.values(declared.dependencies).flat());
      const rows = new Map<
        string,
        { action: string; endpoint: string; status: number; declared: boolean }
      >();
      const untested: string[] = [];
      const actions = new WeakMap<object, string>();
      let action = '打开页面';
      page.on('request', (q) => actions.set(q, action));
      page.on('response', (r) => {
        const url = new URL(r.url());
        if (url.origin !== baseURL || !url.pathname.includes('/V1/api/'))
          return;
        // 只保留静态资源及操作，不记录参数、动态路径、正文或身份。
        const [service, method] = url.pathname.split('/V1/api/')[1]!.split('/');
        if (
          !service ||
          !method ||
          !/^\w+$/.test(service) ||
          !/^[A-Za-z][A-Za-z0-9_]*$/.test(method)
        )
          return;
        const endpoint = '/' + service + '/' + method;
        const step = actions.get(r.request()) || '其他';
        rows.set([step, endpoint, r.status()].join('|'), {
          action: step,
          endpoint,
          status: r.status(),
          declared: known.has(endpoint),
        });
      });
      const main = page.locator('#__vben_main_content');
      const visit = async () => {
        await page.goto('/clob/V1/' + entry.resource, {
          waitUntil: 'domcontentloaded',
        });
        await expect(main.locator('.vben-crud-table').first()).toBeVisible();
        await expect(main.locator('.ant-spin-spinning')).toHaveCount(0);
        if (process.env.CRUD_AUDIT_REQUIRE_ROWS === '1')
          await expect(
            main.locator('tr.ant-table-row:visible').first(),
          ).toBeVisible();
      };
      await visit();
      const exporting = main.getByRole('button', { name: '导出', exact: true });
      if (process.env.CRUD_AUDIT_EXPORT === 'allow')
        await expect(exporting).toBeVisible();
      if (process.env.CRUD_AUDIT_EXPORT === 'deny')
        await expect(exporting).toHaveCount(0);
      for (const [name, label] of [
        ['新增', /^新\s*增$/],
        ['编辑', /^编\s*辑$/],
        ['详情', /^详\s*情$/],
      ] as const) {
        const button = main.getByRole('button', { name: label }).first();
        if (!(await button.isVisible()) || !(await button.isEnabled())) {
          untested.push(name);
          continue;
        }
        action = name;
        await button.click();
        const dialog = page.locator('.ant-modal:visible').last();
        await expect(dialog).toBeVisible({ timeout: 9000 });
        await expect(
          dialog.locator('.ant-spin-spinning,.ant-select-loading'),
        ).toHaveCount(0);
        await expect(
          dialog.getByText(/选项加载失败|无权访问|未授予属性组权限/),
        ).toHaveCount(0);
        const selector = dialog
          .locator(
            '.ant-select:not(.ant-select-disabled) .ant-select-selector:visible',
          )
          .first();
        if (await selector.isVisible()) {
          action = name + '首个下拉';
          await selector.click();
          await expect(dialog.locator('.ant-select-loading')).toHaveCount(0);
        } else untested.push(name + '下拉');
        action = '返回列表';
        await visit();
      }
      const observed = [...rows.values()];
      await info.attach('已执行动作与依赖', {
        body: JSON.stringify({
          resource: entry.resource,
          observed,
          untested,
          unresolved: declared.review.length,
        }),
        contentType: 'application/json',
      });
      console.log(
        entry.resource,
        '已执行请求类别',
        observed.length,
        '未覆盖',
        untested.join(','),
      );
      expect(observed.filter((item) => item.status >= 400)).toEqual([]);
    },
  );
}
