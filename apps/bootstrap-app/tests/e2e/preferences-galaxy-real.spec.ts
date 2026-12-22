import { expect, test } from '@playwright/test';

import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('Galaxy 与原主题往返及刷新不改变侧栏选中层', async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginViaCurrentPasswordChallenge(page, { timeout: 75_000 });
  await page.goto('/clob/V1/I18nRes', { waitUntil: 'domcontentloaded' });

  const root = page.locator('html');
  const indicator = page
    .locator('aside .menu-sliding-indicator:visible')
    .first();
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  async function choose(name: string) {
    await expect(page.locator('main .vben-crud-list-section')).toBeVisible();
    if (await button('稍后处理').isVisible()) await button('稍后处理').click();
    const open = button('偏好设置');
    if (!(await open.isVisible())) await button('更多顶栏操作').click();
    await open.click();
    const item = button(name);
    await expect(item).toBeVisible();
    if ((await item.getAttribute('aria-pressed')) !== 'true')
      await item.click();
    await expect(item).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(item).toBeHidden();
  }

  // 比较浏览器最终计算结果，覆盖按需加载的 CSS 先于或晚于布局的两种情况。
  async function readStyle() {
    return indicator.evaluate((el) => {
      const style = getComputedStyle(el);
      const reset = document.querySelector('main .ant-btn-default');
      if (!reset) throw new Error('未找到普通按钮');
      const control = getComputedStyle(reset);
      return [
        style.backgroundImage,
        style.boxShadow,
        control.backgroundColor,
        control.borderColor,
      ];
    });
  }

  await choose('默认');
  await expect(indicator).toBeVisible();
  const original = await readStyle();
  // 先选极光，避免先加载其他 Galaxy 主题掩盖首次取色的时序问题。
  for (const name of ['极光科技', '玻璃拟态', '轻拟物']) {
    await choose(name);
    await expect(indicator).toHaveCSS(
      'background-image',
      /linear-gradient\(115deg/,
    );
    // 取色前等待控件自身的颜色过渡结束。
    await page
      .locator('main .ant-btn-default')
      .first()
      .evaluate(async (el) => {
        await Promise.allSettled(
          el.getAnimations().map((animation) => animation.finished),
        );
      });
    const selected = await readStyle();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('main .vben-crud-list-section')).toBeVisible();
    await expect.poll(readStyle).toEqual(selected);
    await choose('默认');
    await expect(root).not.toHaveAttribute('data-galaxy');
    await expect.poll(readStyle).toEqual(original);
    await choose(name);
    await expect.poll(readStyle).toEqual(selected);
  }
  await choose('默认');
});

test('Galaxy 二级菜单透明紧凑，悬停和离开不覆盖当前选中层', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 75_000 });
  await page.goto('/clob/V1/ClientApp', { waitUntil: 'domcontentloaded' });
  const sidebar = page.locator('aside.layout-sidebar').first();
  const row = (name: string) =>
    sidebar
      .locator('.vben-sub-menu-content, .vben-menu-item')
      .filter({ hasText: name })
      .first();
  const group = row('用户&权限');
  const opened = row('应用&接入');
  const inbox = row('收件箱');
  const selected = row('客户端应用');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await expect(selected).toBeVisible();
  if (await button('稍后处理').isVisible()) await button('稍后处理').click();

  const clear = 'rgba(0, 0, 0, 0)';
  const indicator = sidebar.locator('.menu-sliding-indicator').first();
  const selectedStyle = () =>
    indicator.evaluate((el) => {
      const css = getComputedStyle(el);
      return [css.backgroundImage, css.boxShadow];
    });
  const baseline = await group.evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.marginBottom] as const;
  });
  for (const theme of ['极光科技', '玻璃拟态', '轻拟物']) {
    if (!(await button('偏好设置').isVisible()))
      await button('更多顶栏操作').click();
    await button('偏好设置').click();
    await button(theme).click();
    await page.keyboard.press('Escape');
    await expect(button(theme)).toBeHidden();
    await expect(indicator).toHaveCSS(
      'background-image',
      /linear-gradient\(115deg/,
    );
    const active = await selectedStyle();
    for (const item of [group, opened, inbox]) {
      await expect(item).toHaveCSS('background-color', clear);
      await expect(item).toHaveCSS('border-top-width', '0px');
      await expect(item).toHaveCSS('margin-bottom', /^[234]px$/);
    }
    for (const item of [group, inbox]) {
      await item.hover();
      if (theme === '轻拟物') {
        await expect(item).toHaveCSS('box-shadow', /inset/);
        await expect(item).toHaveCSS('background-color', clear);
      } else {
        const opacity = theme === '极光科技' ? /, 0\.16\)$/ : /, 0\.09\)$/;
        await expect(item).toHaveCSS('background-color', opacity);
      }
      await expect(selected).toHaveClass(/is-active/);
      expect(await selectedStyle()).toEqual(active);
      await page.mouse.move(0, 0);
      await expect(item).toHaveCSS('background-color', clear);
      await expect(item).toHaveCSS('box-shadow', 'none');
    }
  }
  // 返回原主题，普通菜单背景和间距不应保留 Galaxy 样式。
  if (!(await button('偏好设置').isVisible()))
    await button('更多顶栏操作').click();
  await button('偏好设置').click();
  await button('默认').click();
  await page.keyboard.press('Escape');
  await expect(group).toHaveCSS('background-color', baseline[0]);
  await expect(group).toHaveCSS('margin-bottom', baseline[1]);
});
