import { test, expect } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('登录后从助手发起真实 CRUD 页面任务', async ({ page, baseURL }) => {
  test.skip(
    process.env.AI_CRUD_REAL !== '1' ||
      !baseURL?.startsWith('http://127.0.0.1:'),
    '仅用于本机显式验收',
  );
  const run = 'AIT' + Date.now();
  if (!/^AIT\d{10,14}$/.test(run)) throw new Error('请使用专属测试前缀');
  console.log('本轮标识', run);
  const writes: string[] = [];
  let calls: Record<string, unknown>[] = [];
  let model = false;
  page.on('pageerror', (e) =>
    console.log('异常', e.name, e.message.slice(0, 110)),
  );
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (
      path.includes('/V1/api/') &&
      /\/(create|update|delete|list)$/.test(path)
    ) {
      console.log(path, r.status());
      if (!path.endsWith('/list')) writes.push(path);
    }
  });
  await page.exposeFunction('nextPageCommand', () => {
    const args = calls.shift();
    return args
      ? JSON.stringify({
          type: 'skill_call',
          skill: ['save', 'batchEdit', 'delete', 'batchDelete'].includes(
            String(args.action),
          )
            ? 'page.commit'
            : 'page.assist',
          arguments: args,
        })
      : '验收步骤结束';
  });
  // 仅替换验收浏览器内的模型传输。无外发，无模拟业务接口，无静态登录令牌。
  await page.route(
    /\/com_levin_oak_base\/module-common\.ts(\?.*)?$/,
    async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      const patched = body.replace(
        /registerAdminAgentModelTransport\(oakBrowserAgentTransport\)/,
        `registerAdminAgentModelTransport({listProviders:async()=>[{providerCode:'fixture',providerName:'本地验收',defaultModelAlias:'test',modelAliases:[{alias:'test',providerModelId:'test'}]}],chat:async()=>window.nextPageCommand()})`,
      );
      model = patched !== body;
      await route.fulfill({ response, body: patched });
    },
  );
  const click = (name: string, p = page) =>
    p.getByRole('button', { name, exact: true }).click();
  const send = async (
    text: string,
    steps: Record<string, unknown>[],
    p = page,
  ) => {
    calls = [...steps];
    const panel = p.locator('.agent-panel');
    const prev = await panel.locator('.agent-message.from-agent').count();
    await panel.locator('textarea').last().fill(text);
    await panel.locator('form.agent-compose button[type=submit]').click();
    const last = panel.locator('.agent-message:not(.from-user)').last();
    await expect
      .poll(
        async () =>
          (await panel.locator('.agent-message.from-agent').count()) > prev ||
          (await page.getByText('仅确认本次任务').isVisible()),
        { timeout: 25000 },
      )
      .toBeTruthy();
    if (await page.getByText('仅确认本次任务').isVisible()) return;
    await expect(panel.locator('.agent-stop')).toHaveCount(0, {
      timeout: 20000,
    });
    const result = await last.innerText();
    console.log(text, result.slice(0, 150));
    expect(calls.length).toBe(0);
    expect(result).toContain('验收步骤结束');
  };
  const confirm = async (names: string[], del = false) => {
    const dialog = page.locator('.ant-modal-confirm').last();
    for (const name of names) await expect(dialog).toContainText(name);
    const before = writes.length;
    const messages = page.locator('.agent-message.from-agent');
    const count = await messages.count();
    await expect(dialog).toContainText('只授权本次清单');
    await click('仅确认本次任务');
    if (del) {
      await expect(
        page.getByRole('button', { name: '确认删除' }),
      ).toBeVisible();
      expect(writes.length).toBe(before);
      await click('确认删除');
    }
    await expect
      .poll(() => writes.length, { timeout: 15000 })
      .toBe(before + names.length);
    await expect(messages).toHaveCount(count + 1, { timeout: 20000 });
    await expect(page.locator('.agent-stop')).toHaveCount(0);
    await expect(
      page.locator('.agent-message:not(.from-user)').last(),
    ).toContainText('本次任务已完成 ' + names.length + ' 条', {
      timeout: 12000,
    });
    await expect(
      page
        .locator('#__vben_main_content')
        .getByRole('textbox', { name: '名称或 ID' }),
    ).toBeVisible({ timeout: 12000 });
  };
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  expect(model).toBeTruthy();
  await page
    .getByRole('button', { name: '稍后处理' })
    .click({ timeout: 6000 })
    .catch(() => {});
  await click('展开AI助手');
  await page.getByText('允许 AI 操作页面', { exact: true }).click();
  await send('打开角色管理，查询角色', [
    { action: 'open', target: '角色管理' },
    { action: 'query' },
  ]);
  await expect(page).toHaveURL(/\/Role$/);
  await click('嵌入左侧');
  await send('打开数据字典，查询字典名称' + run, [
    { action: 'open', target: '数据字典' },
    { action: 'query', values: JSON.stringify({ containsName: run }) },
  ]);
  await expect(page).toHaveURL(/\/Dict$/);
  const opened = page.waitForEvent('popup');
  await click('独立窗口');
  const popup = await opened;
  await send('刷新当前页面', [{ action: 'refresh' }], popup);
  await popup.close();
  await click('嵌入左侧');
  const names = [run + 'A', run + 'B'];
  if (process.env.AI_CRUD_WRITE !== '1') {
    expect(writes).toHaveLength(0);
    return;
  }
  const query = () =>
    send('查询字典名称' + run, [
      { action: 'query', values: JSON.stringify({ containsName: run }) },
    ]);
  const table = page.locator(
    '#__vben_main_content .ant-table-tbody tr.ant-table-row:visible',
  );
  await expect(table).toHaveCount(0);
  for (const name of names) {
    await send('新增自定义字典' + name + '，保存', [
      {
        action: 'create',
        values: JSON.stringify({
          name,
          code: name,
          type: '自定义',
          category: run,
        }),
      },
      { action: 'save' },
    ]);
    await confirm([name]);
  }
  await query();
  await expect(table).toHaveCount(2);
  for (const name of names)
    await expect(table.filter({ hasText: name })).toHaveCount(1);
  await send('删除第一条记录', [{ action: 'delete', row: 1 }]);
  const beforeCancel = writes.length;
  await page
    .locator('.ant-modal-confirm')
    .last()
    .getByRole('button', { name: /取\s*消/ })
    .click();
  await expect(
    page.locator('.agent-message:not(.from-user)').last(),
  ).toContainText('已取消');
  expect(writes.length).toBe(beforeCancel);
  await send('选中第一行和第二行', [{ action: 'selectMultiple', rows: '1,2' }]);
  await send('批量修改已选字典的类别并保存', [
    { action: 'batchEdit', values: JSON.stringify({ category: run + 'X' }) },
  ]);
  await confirm(names);
  await query();
  await expect(table.filter({ hasText: run + 'X' })).toHaveCount(2);
  await send('选中第一行和第二行', [{ action: 'selectMultiple', rows: '1,2' }]);
  await send('批量删除选中字典', [{ action: 'batchDelete' }]);
  await confirm(names, true);
  await query();
  await expect(table).toHaveCount(0);
});
