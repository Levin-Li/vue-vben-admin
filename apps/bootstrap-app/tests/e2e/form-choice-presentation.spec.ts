import { test, expect } from '@playwright/test';

const url = 'http://127.0.0.1:5678/common-search?fixture=form-choice';

test('单行自然宽度、统一高度、按钮右下及单条数据无无效滚动', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const fields = page.locator('[data-query-item]');
  const widths = await fields.evaluateAll((es) =>
    es.map((e) => e.getBoundingClientRect().width),
  );
  expect(new Set(widths).size).toBeGreaterThan(1);
  const heights = await fields.evaluateAll((es) =>
    es.map((e) => e.getBoundingClientRect().height),
  );
  expect(heights.every((height) => Math.abs(height - 36) <= 1)).toBe(true);
  const actions = await page.locator('.vben-crud-search-actions').boundingBox();
  const panel = await page
    .locator('.vben-crud-search-form > div')
    .boundingBox();
  expect(
    Math.abs(actions!.x + actions!.width - panel!.x - panel!.width),
  ).toBeLessThan(5);
  const input = page.getByPlaceholder('输入名称或编号，支持完整关键字');
  const before = await input.boundingBox();
  await input.fill('一个很长很长的输入值'.repeat(10));
  expect((await input.boundingBox())!.width).toBe(before!.width);
  const scroll = await page.locator('.ant-table-body').evaluate((e) => ({
    c: e.clientHeight,
    s: e.scrollHeight,
    w: e.clientWidth,
    sw: e.scrollWidth,
  }));
  expect(scroll.s).toBeLessThanOrEqual(scroll.c);
  expect(scroll.sw).toBeLessThanOrEqual(scroll.w);
  await page.setViewportSize({ width: 480, height: 800 });
  await expect(
    page.getByRole('button', { name: '展开', exact: true }),
  ).toBeVisible();
  expect(
    await page.locator('body').evaluate((e) => e.scrollWidth),
  ).toBeLessThanOrEqual(481);
  expect(errors).toEqual([]);
});

test('全部自定义标题独立总开关；本地三种搜索与远程逻辑', async ({ page }) => {
  await page.goto(url);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const choice = page.locator('[data-query-item="choice"] .ant-select');
  await expect(choice).toContainText('请选择服务插件');
  await choice.click();
  await expect(
    page
      .locator('.ant-select-item-option-content')
      .filter({ hasText: /^任意服务插件$/ }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  const status = page.locator('[data-query-item="status"] .ant-select');
  await status.click();
  await expect(
    page
      .locator('.ant-select-item-option-content')
      .filter({ hasText: /^全部/ }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  const local = page.locator('[data-test="all-choices"] .ant-select').first();
  const input = local.locator('input');
  for (const word of ['户管', 'yonghu', 'YHGL']) {
    await input.fill(word);
    await expect(
      page.locator(
        '.ant-select-dropdown:visible .ant-select-item-option-content',
      ),
    ).toHaveText(['用户管理']);
  }
  await page.keyboard.press('Escape');
  const remote = page.locator('[data-query-item="remote"] input');
  await remote.fill('远程关键词');
  await expect
    .poll(() => page.evaluate(() => (window as any).remoteTerms))
    .toContain('远程关键词');
  await expect(
    page.locator(
      '.ant-select-dropdown:visible .ant-select-item-option-content',
    ),
  ).toHaveCount(3);
});

test('所有类型下拉自适应至50rem，实际截断才显示完整提示', async ({ page }) => {
  await page.goto(url);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  for (const index of [0, 1, 3]) {
    const control = page
      .locator('[data-test="all-choices"] .ant-select')
      .nth(index);
    await control.click();
    const listId = await control.locator('input').getAttribute('aria-controls');
    const popup =
      index === 3
        ? page.locator('.ant-tree-select-dropdown:visible')
        : page
            .locator('.ant-select-dropdown')
            .filter({ has: page.locator('#' + listId) });
    await expect(popup).toBeVisible();
    await expect
      .poll(() => popup.evaluate((e) => e.getBoundingClientRect().width))
      .toBeLessThanOrEqual(800);
    const label = popup
      .locator('.ant-select-item-option-content, .ant-select-tree-title')
      .filter({ hasText: '百度智能云' })
      .first();
    await label.hover();
    await expect(page.locator('.levin-choice-tooltip')).toBeVisible();
    await expect(page.locator('.levin-choice-tooltip')).toContainText(
      '完整业务说明',
    );
    await popup
      .locator('.ant-select-item-option-content, .ant-select-tree-title')
      .filter({ hasText: /^短名称$/ })
      .first()
      .hover();
    await expect(page.locator('.levin-choice-tooltip')).toBeHidden();
    await page.keyboard.press('Escape');
  }
  const cascader = page.locator('[data-test="all-choices"] .ant-cascader');
  await cascader.locator('input').fill('yhgl');
  await expect(page.locator('.ant-cascader-menu-item-content')).toContainText(
    '用户管理',
  );
});

test('等宽与自然多行、空态底线和滚动条不随悬停立即显示', async ({ page }) => {
  await page.setViewportSize({ width: 950, height: 1000 });
  for (const mode of ['equal', 'natural']) {
    await page.goto(url + '&expanded&layout=' + mode + '&empty');
    await expect(page.locator('.ant-table-placeholder')).toBeVisible();
    const expand = page.getByRole('button', { name: '展开', exact: true });
    if (await expand.isVisible()) await expand.click();
    await expect(
      page.locator('[data-query-item="name"] input'),
    ).toHaveAttribute('placeholder', '输入名称或编号，支持完整关键字');

    const widths = await page
      .locator('[data-query-item]')
      .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().width));
    expect(Math.max(...widths) - Math.min(...widths) <= 1).toBe(
      mode === 'equal',
    );
    const border = await page
      .locator('.ant-table-placeholder td')
      .evaluate((e) => getComputedStyle(e).borderBottomWidth);
    expect(border).toBe('0px');
    await page.mouse.move(0, 0);
    const body = page.locator('.ant-table-body');
    const table = page.locator('.vben-crud-table');
    await expect(table).not.toHaveClass(/crud-table-scroll-active/);
    await body.hover();
    await expect(table).not.toHaveClass(/crud-table-scroll-active/);
    await page.mouse.move(0, 0);
    expect(
      await body.evaluate((e) => getComputedStyle(e).scrollbarColor),
    ).toBe('auto');
  }
});

test('表格横纵滚动条按方向显示，横向悬停 800ms 后出现', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto(url + '&rows=40');
  await expect(page.locator('.ant-table-row').first()).toBeVisible();
  const table = page.locator('.vben-crud-table');
  const body = page.locator('.ant-table-body');
  const geometry = await body.evaluate((e) => ({
    clientHeight: e.clientHeight,
    clientWidth: e.clientWidth,
    scrollHeight: e.scrollHeight,
    scrollWidth: e.scrollWidth,
  }));
  expect(geometry.scrollWidth).toBeGreaterThan(geometry.clientWidth);
  expect(geometry.scrollHeight).toBeGreaterThan(geometry.clientHeight);
  await page.mouse.move(0, 0);
  await body.hover();
  await page.waitForTimeout(400);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-[xy]/);
  await body.hover();
  await page.waitForTimeout(400);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-[xy]/);
  await expect(table).toHaveClass(/crud-table-scroll-active-x/, { timeout: 2000 });
  await expect(table).not.toHaveClass(/crud-table-scroll-active-y/);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await expect(table).toHaveClass(/crud-table-scroll-active-x/);
  await body.hover();
  await page.waitForTimeout(500);
  await expect(table).toHaveClass(/crud-table-scroll-active-x/);
  await page.mouse.move(0, 0);
  await expect(table).toHaveClass(/crud-table-scroll-active-x/);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-x/, { timeout: 2000 });

  await body.evaluate((e) => {
    e.scrollLeft = Math.min(40, e.scrollWidth - e.clientWidth);
  });
  await expect(table).toHaveClass(/crud-table-scroll-active-x/);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-y/);
  await page.waitForTimeout(900);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-[xy]/);

  await body.evaluate((e) => {
    e.scrollTop = Math.min(40, e.scrollHeight - e.clientHeight);
  });
  await expect(table).toHaveClass(/crud-table-scroll-active-y/);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-x/);
  await page.waitForTimeout(900);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-[xy]/);

  await body.evaluate((e) =>
    e.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaX: 10,
      }),
    ),
  );
  await expect(table).toHaveClass(/crud-table-scroll-active-x/);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-y/);
  await page.waitForTimeout(900);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-[xy]/);

  await body.evaluate((e) =>
    e.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 10,
      }),
    ),
  );
  await expect(table).toHaveClass(/crud-table-scroll-active-y/);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-x/);
  await page.waitForTimeout(900);
  await expect(table).not.toHaveClass(/crud-table-scroll-active-[xy]/);
  expect(
    await body.evaluate((e) => getComputedStyle(e).scrollbarColor),
  ).toBe('auto');
  expect(errors).toEqual([]);
});

test('新增编辑独立占位符，缩放后所有单行高度一致', async ({ page }) => {
  for (const root of [16, 20, 24, 32, 56, 64]) {
    await page.goto(url + '&root=' + root);
    await expect(page.locator('.ant-table-row')).toHaveCount(1);
    await page.getByRole('button', { name: /^新\s*增$/ }).click();
    await expect(page.getByPlaceholder('新增名称提示')).toBeVisible();
    const input = page.getByPlaceholder('新增名称提示');
    await page.waitForFunction(
      () =>
        !document.querySelector(
          '.ant-zoom-enter-active, .ant-zoom-appear-active',
        ),
    );
    const width = (await input.boundingBox())!.width;
    await input.fill('随意输入较长内容'.repeat(5));
    expect((await input.boundingBox())!.width).toBe(width);
    const heights = await page
      .locator('.ant-modal:visible')
      .locator(
        '.ant-input:not(textarea), .ant-select-selector, .ant-picker, .ant-input-number',
      )
      .evaluateAll((es) =>
        es.map((e) => e.getBoundingClientRect().height).filter((h) => h > 0),
      );
    expect(heights.every((h) => Math.abs(h - 2.25 * root) <= 2)).toBe(true);
    const rows = await page.locator('.ant-modal:visible .ant-form-item-control-input').evaluateAll(es => es.map(e => e.getBoundingClientRect().height).filter(height => height > 0));
    expect(rows.every(height => Math.abs(height - 2.25 * root) <= 2)).toBe(true);
  }
});

test('界面倍率变化后浮层不超视口且长项仍可悬停', async ({ page }) => {
  for (const zoom of [1, 1.25, 1.5, 2, 3.5, 4]) {
    await page.goto(url + '&zoom=' + zoom);
    await expect(page.locator('.ant-table-row')).toHaveCount(1);
    const control = page
      .locator('[data-test="all-choices"] .ant-select')
      .first();
    await control.click();
    const id = await control.locator('input').getAttribute('aria-controls');
    const popup = page
      .locator('.ant-select-dropdown')
      .filter({ has: page.locator('#' + id) });
    await expect(popup).toBeVisible();
    await expect
      .poll(async () => (await popup.boundingBox())!.width)
      .toBeLessThanOrEqual(1710);
    await expect
      .poll(async () => {
        const box = (await popup.boundingBox())!;
        return box.x + box.width;
      })
      .toBeLessThanOrEqual(1711);
    await popup
      .locator('.ant-select-item-option-content')
      .filter({ hasText: '百度智能云' })
      .hover();
    await expect(page.locator('.levin-choice-tooltip')).toBeVisible();
  }
});

test('合并范围读取字段配置中的独立起止占位符', async ({ page }) => {
  await page.setViewportSize({ width: 950, height: 1000 });
  await page.goto(url + '&range');
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const expand = page.getByRole('button', { name: '展开', exact: true });
  if (await expand.isVisible()) await expand.click();
  const range = page.locator('.vben-crud-search-section .ant-picker-range');
  await expect(range.locator('input').first()).toHaveAttribute(
    'placeholder',
    '选择起始日期',
  );
  await expect(range.locator('input').last()).toHaveAttribute(
    'placeholder',
    '选择截止日期',
  );
});

test('用户手册可在文档中心检索并完整展示十六个章节', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:5678/common-search?page=help-center');
  await page.getByPlaceholder('搜索标题、模块或资源名').fill('页面展示设置');
  await page.getByText('页面展示设置用户手册', { exact: true }).click();
  await expect(
    page.getByRole('heading', { name: /这项功能解决什么问题/ }),
  ).toBeVisible();
  const sections = await page
    .getByRole('heading', { level: 2 })
    .allTextContents();
  expect(sections.filter(title => /^\d+\./.test(title))).toHaveLength(16);
  await expect(page.getByRole('heading', { name: 'AI 助手快速执行规则', exact: true })).toBeAttached();
  await expect(
    page.getByRole('heading', { name: /用 AI 助手配置/ }),
  ).toBeAttached();
  await expect(page.locator('body')).toContainText(
    '字段自定义全部标题始终优先查询总开关',
  );
  expect(errors).toEqual([]);
});

test('动态占位符随值变化，查询和新增已展示宽度保持稳定', async ({ page }) => {
  await page.goto(url + '&dynamic-placeholder');
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const expand = page.getByRole('button', { name: '展开', exact: true });
  if (await expand.isVisible()) await expand.click();
  const input = page.locator('[data-query-item="name"] input');
  const before = (await input.boundingBox())!.width;
  await input.fill('动态变化');
  await expect(input).toHaveAttribute('placeholder', /动态提示变长/);
  expect((await input.boundingBox())!.width).toBe(before);
  await input.fill('');
  await page.getByRole('button', { name: /^新\s*增$/ }).click();
  await page.waitForFunction(() => !document.querySelector('.ant-zoom-enter-active, .ant-zoom-appear-active'));
  const formInput = page.locator('.ant-modal:visible [data-crud-form-field="name"] input');
  const formWidth = (await formInput.boundingBox())!.width;
  await formInput.fill('动态变化');
  await expect(formInput).toHaveAttribute('placeholder', /动态提示变长/);
  expect((await formInput.boundingBox())!.width).toBe(formWidth);
});

test('表头查询实测多行后当次打开立即回退，重新打开重新检测', async ({
  page,
}) => {
  const inlineUrl =
    'http://127.0.0.1:5678/common-search?page=area&single=true';
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto(inlineUrl);
  await expect(page.locator('.crud-inline-fields')).toBeVisible();
  await page
    .locator('[data-query-item="containsNameOrIdList"] input')
    .fill('保留的查询值 001');
  const storageBefore = await page.evaluate(() => Object.keys(localStorage));
  const forcedWrapStyle = `
    .crud-inline-fields { flex-wrap: wrap !important; align-items: flex-start !important; }
    .crud-inline-fields > .ant-form-item:first-child { flex: 0 0 100% !important; width: 100% !important; max-width: 100% !important; }
    .crud-inline-fields > .ant-form-item:first-child .ant-form-item-control { width: 100% !important; }
    .crud-inline-fields > .ant-form-item { height: 80px !important; }
    .crud-inline-fields > .ant-form-item .ant-form-item-control { padding-top: 20px; }
  `;
  await page.addStyleTag({ content: forcedWrapStyle });
  await expect(page.locator('.crud-inline-fields')).toHaveCount(0);
  await expect(page.locator('.crud-inline-query')).toHaveCount(0);
  await expect(
    page.locator('.vben-crud-page > .vben-crud-search-section'),
  ).toBeVisible();
  await expect(page.locator('.crud-query-toggle')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(
    page.locator('[data-query-item="containsNameOrIdList"]'),
  ).toContainText('保留的查询值');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(
    storageBefore,
  );
  await page.setViewportSize({ width: 2400, height: 1000 });
  await page.waitForTimeout(500);
  await expect(page.locator('.crud-inline-fields')).toHaveCount(0);

  await page.addInitScript((styleText: string) => {
    (window as any).__inlineQuerySeen = false;
    const install = () => {
      const style = document.createElement('style');
      style.id = 'inline-query-force-wrap';
      style.textContent = styleText;
      (document.head || document.documentElement).appendChild(style);
      new MutationObserver(() => {
        if (document.querySelector('.crud-inline-fields'))
          (window as any).__inlineQuerySeen = true;
      }).observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    };
    if (document.documentElement) install();
    else document.addEventListener('DOMContentLoaded', install);
  }, forcedWrapStyle);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => (window as any).__inlineQuerySeen))
    .toBe(true);
  await expect(page.locator('.crud-inline-fields')).toHaveCount(0);
  await expect(
    page.locator('.vben-crud-page > .vben-crud-search-section'),
  ).toBeVisible();
  await expect(page.locator('.crud-query-toggle')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(errors).toEqual([]);
});

test('隐藏标题的已填查询字段悬停显示原标题，空值或标题可见时不提示', async ({
  page,
}) => {
  await page.goto(url);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const input = page.locator('[data-query-item="name"] input');
  await input.hover();
  await page.waitForTimeout(350);
  await expect(page.locator('.ant-tooltip:visible')).toHaveCount(0);
  await input.fill('查询内容');
  await page.mouse.move(0, 0);
  await input.hover();
  await expect(page.locator('.ant-tooltip:visible')).toHaveCount(1);
  await expect(page.locator('.ant-tooltip:visible')).toContainText('名称');
  await input.fill('');
  await page.mouse.move(0, 0);
  await expect(page.locator('.ant-tooltip:visible')).toHaveCount(0);

  await page.goto(`${url}&queryTitles`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const titledField = page.locator('[data-query-item="name"]');
  await expect(titledField.locator('.ant-form-item-label')).toContainText(
    '名称',
  );
  const titledInput = titledField.locator('input');
  await titledInput.fill('查询内容');
  await titledInput.hover();
  await page.waitForTimeout(350);
  await expect(page.locator('.ant-tooltip:visible')).toHaveCount(0);
});

test('查询和新增编辑文本输入默认去首尾空格，空文本按 null 提交，文本域保留原值', async ({
  page,
}) => {
  await page.goto(`${url}&textarea`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const queryName = page.locator('[data-query-item="name"] input');
  await queryName.fill('  查询内容  ');
  await queryName.blur();
  await expect(queryName).toHaveValue('查询内容');
  await page.getByRole('button', { name: /查\s*询/ }).first().click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__lastListArgs?.[0]?.name),
    )
    .toBe('查询内容');

  await page.getByRole('button', { name: '新增' }).click();
  const createModal = page.locator('.ant-modal:visible');
  const createName = createModal.getByPlaceholder('新增名称提示');
  const notes = createModal.getByPlaceholder('请输入备注');
  await createName.fill('  张三  ');
  await createName.blur();
  await expect(createName).toHaveValue('张三');
  await notes.fill('  第一行\n第二行  ');
  await notes.blur();
  await expect(notes).toHaveValue('  第一行\n第二行  ');
  await createName.fill('');
  await createModal.getByRole('button', { name: /保\s*存/ }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__lastCreatePayload?.name),
    )
    .toBeNull();
  expect(
    await page.evaluate(() => (window as any).__lastCreatePayload?.notes),
  ).toBe('  第一行\n第二行  ');

  await page.goto(`${url}&textarea`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  await page.getByRole('button', { name: '编辑' }).first().click();
  const editModal = page.locator('.ant-modal:visible');
  const editName = editModal.getByPlaceholder('编辑名称提示');
  await editName.fill('');
  await editModal.getByRole('button', { name: /保\s*存/ }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__lastUpdateArgs?.[0]?.name),
    )
    .toBeNull();

  await page.goto(`${url}&textarea&emptyNull=off`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  await page.getByRole('button', { name: '新增' }).click();
  const emptyModal = page.locator('.ant-modal:visible');
  await emptyModal.getByRole('button', { name: /保\s*存/ }).click();
  await expect
    .poll(() =>
      page.evaluate(() => JSON.stringify((window as any).__lastCreatePayload)),
    )
    .toContain('"enabled":false');
  expect(
    await page.evaluate(() => {
      const payload = JSON.parse(
        JSON.stringify((window as any).__lastCreatePayload),
      );
      return 'name' in payload;
    }),
  ).toBe(false);

  await page.goto(`${url}&trim=off`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const untrimmed = page.locator('[data-query-item="name"] input');
  await untrimmed.fill('  保留  ');
  await untrimmed.blur();
  await expect(untrimmed).toHaveValue('  保留  ');
});

test('页面展示设置提供文本输入策略开关', async ({ page }) => {
  await page.goto(url);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  await page.getByRole('button', { name: '页面展示设置' }).click();
  await expect(
    page.locator('[aria-label="查询文本自动去首尾空格"]'),
  ).toBeVisible();
  await page
    .locator('.ant-drawer:visible [role="tab"]')
    .filter({ hasText: '新增表单' })
    .click();
  await expect(
    page.locator('[aria-label="表单文本自动去首尾空格"]'),
  ).toBeVisible();
  await expect(
    page.locator('.ant-drawer:visible').getByText('空文本按 null 提交'),
  ).not.toHaveCount(0);
  await page
    .locator('.ant-drawer:visible [role="tab"]')
    .filter({ hasText: '编辑表单' })
    .click();
  await expect(
    page.locator('[aria-label="表单文本自动去首尾空格"]'),
  ).toBeVisible();
});

test('等宽查询和新增表单的日期时间控件保留完整值最小宽度', async ({
  page,
}) => {
  await page.goto(`${url}&range&expanded`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  const toggle = page.locator('.crud-query-toggle');
  if (await toggle.count()) await toggle.first().click();
  const range = page.locator('[data-query-item="gteTime__lteTime"]');
  await expect(range).toBeVisible();
  expect(Number(await range.getAttribute('data-query-base-width'))).toBe(388);
  expect((await range.boundingBox())!.width).toBeGreaterThanOrEqual(388);

  await page.goto(`${url}&datetime`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  await page.getByRole('button', { name: '新增' }).click();
  const modal = page.locator('.ant-modal:visible');
  const datetime = modal.locator('[data-crud-form-field="occurredAt"]');
  await expect(datetime).toBeVisible();
  await page.waitForTimeout(500);
  expect((await datetime.boundingBox())!.width).toBeGreaterThanOrEqual(194);
  await expect(modal.getByPlaceholder('请输入发生时间')).toBeVisible();

  await page.goto(`${url}&datetime`);
  await expect(page.locator('.ant-table-row')).toHaveCount(1);
  await page.getByRole('button', { name: '编辑' }).first().click();
  const editDatetime = page
    .locator('.ant-modal:visible')
    .locator('[data-crud-form-field="occurredAt"]');
  await expect(editDatetime).toBeVisible();
  await page.waitForTimeout(500);
  expect((await editDatetime.boundingBox())!.width).toBeGreaterThanOrEqual(194);
});
