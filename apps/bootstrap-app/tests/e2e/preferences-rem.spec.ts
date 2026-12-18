import process from 'node:process';

import { expect, test } from '@playwright/test';

test('四档布局长度回显、菜单字号联动及旧值兼容', async ({ page }) => {
  const url = `${
    process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'
  }/tests/e2e/fixtures/preferences-rem.html`;
  page.setDefaultTimeout(8000);
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./preferences-rem.ts"></script>',
    }),
  );
  await page.goto(url, { timeout: 45_000, waitUntil: 'domcontentloaded' });
  const fields = page.locator('#prefs input[role=spinbutton]');
  await expect(fields.first()).toBeVisible({ timeout: 20_000 });
  const cap = page.locator('#growth input[type=number]').last();
  const scale = page.locator('#scale input');
  const edit = async (i: number, v: string) => {
    await fields.nth(i).fill(v);
    await fields.nth(i).press('Tab');
  };
  const panel = page.locator('#prefs');
  const widthRef = panel.locator('.pref-length-row .pref-pixel-value').first();
  const gapRef = panel.locator('.pref-length-row .pref-pixel-value').nth(1);
  const cells = panel.locator('.pref-length-cell');
  const marginRef = cells.first().locator('.pref-pixel-value');
  const capRef = page.locator('#growth .pref-pixel-value');
  const setWidth = (value: string) =>
    panel.evaluate((el, v) => {
      el.style.width = v;
    }, value);
  const row = page.locator('aside .vben-menu-item').first();
  const icon = row.locator('.vben-menu__icon').first();
  const normal = page.locator('.vben-normal-menu__item').first();
  for (const [width, root] of [
    [1920, 16],
    [2560, 20],
    [3840, 28],
    [7680, 52],
  ] as const) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await page.evaluate(
      (v) =>
        document.documentElement.style.setProperty(
          'font-size',
          `${v}px`,
          'important',
        ),
      root,
    );
    await expect(fields.first()).toHaveValue('16.25');
    await expect(page.getByText('菜单项间隔', { exact: true })).toBeVisible();
    for (const [id, v] of [
      ['header', '3.75'],
      ['tabs', '3'],
      ['footer', '2.5'],
      ['content', '0.5'],
    ] as const)
      await expect(
        page.locator(`#${id} input[role=spinbutton]`).first(),
      ).toHaveValue(v);
    await expect(
      page.locator('#tabs input[role=spinbutton]').nth(1),
    ).toHaveValue('15');
    await expect(page.locator('#prefs')).toHaveJSProperty(
      'scrollWidth',
      25 * root,
    );
    await expect(page.locator('aside')).toHaveCSS('width', `${16.25 * root}px`);
    await expect(fields.nth(1)).toHaveValue('0.5');
    await expect(fields.nth(2)).toHaveValue('0.0625');
    await expect(fields.nth(3)).toHaveValue('0.375');
    await expect(fields.nth(7)).toHaveValue('0.375');
    await expect(fields.nth(11)).toHaveValue('1');
    await expect(cap).toHaveValue('1.5');
    await expect(widthRef).toBeVisible();
    await expect(widthRef).toHaveText(`≈${16.25 * root}px`);
    await expect(gapRef).toHaveText(`≈${root / 2}px`);
    await expect(capRef).toHaveText('≈24px');
    await expect(marginRef).toHaveText(`≈${0.375 * root}px`);
    await expect(cells.nth(4).locator('.pref-pixel-value')).toHaveText(
      `≈${0.375 * root}px`,
    );
    await expect(cells.nth(8).locator('.pref-pixel-value')).toHaveCount(0);
    for (const [id, rem] of [
      ['header', 3.75],
      ['tabs', 3],
      ['footer', 2.5],
      ['content', 0.5],
      ['radius', 0.5],
    ] as const)
      await expect(page.locator(`#${id} .pref-pixel-value`).first()).toHaveText(
        `≈${rem * root}px`,
      );
    await page.mouse.move(width - 1, 1);
    const positions = await fields.evaluateAll((inputs) =>
      inputs.slice(0, 3).map((el) => el.getBoundingClientRect().left),
    );
    expect(new Set(positions).size).toBe(1);
    await setWidth('17rem');
    await expect(widthRef).toBeHidden();
    await fields.first().hover();
    await expect(widthRef).toBeVisible();
    await expect(widthRef).toHaveCSS('position', 'absolute');
    await expect(marginRef).toBeHidden();
    await fields.nth(3).focus();
    await expect(marginRef).toBeVisible();
    await setWidth('25rem');
    await expect(marginRef).toHaveCSS('position', 'static');
    for (const font of [0.875, 1.225, 1.5]) {
      await scale.fill(String(font));
      await scale.press('Tab');
      const unit = (root * font) / 0.875;
      for (const [el, prop, want] of [
        [row, 'fontSize', root * font],
        [row, 'height', unit * 2.625],
        [icon, 'width', unit],
        [icon, 'marginRight', unit / 2],
        [normal, 'paddingTop', unit * 0.5625],
        [normal.locator('.vben-normal-menu__icon'), 'width', unit * 1.25],
        [normal.locator('.vben-normal-menu__icon'), 'height', unit * 1.25],
        [row, 'marginBottom', root / 2],
      ] as const) {
        await expect
          .poll(
            () =>
              el.evaluate(
                (e, k) =>
                  Number.parseFloat(Reflect.get(getComputedStyle(e), k)),
                prop,
              ),
            { message: `${width} ${prop}` },
          )
          .toBeCloseTo(want, 0);
      }
    }
    await page.locator('#toggle').click();
    await expect(row).toHaveCSS('margin-bottom', `${root / 2}px`);
    await page.locator('#toggle').click();
  }
  await fields.nth(1).press('ArrowUp');
  await expect(fields.nth(1)).toHaveValue('0.5625');
  await fields.nth(1).press('ArrowDown');
  await expect(fields.nth(1)).toHaveValue('0.5');
  await edit(0, '17.5');
  await edit(1, '0.625');
  await edit(3, '0.75');
  await edit(7, '0.5');
  await edit(11, '2');
  await expect(gapRef).toHaveText('≈32.5px');
  await expect(marginRef).toHaveText('≈39px');
  await cap.fill('1.25');
  await expect(capRef).toHaveText('≈20px');
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem('pref-demo') || '{}'),
      ),
    )
    .toMatchObject({
      width: 280,
      gap: 10,
      margin: 12,
      radius: 8,
      border: 2,
      cap: 20,
    });
  await page.reload();
  await expect(fields.first()).toHaveValue('17.5');
  await expect(cap).toHaveValue('1.25');
  await cap.fill('');
  await expect(cap).toHaveValue('');
  await expect(capRef).toHaveCount(0);
});
