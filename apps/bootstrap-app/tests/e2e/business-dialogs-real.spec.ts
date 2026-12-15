import { useViewportLimit } from './support/viewport-limit';
import process from 'node:process';
import { resolve } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';
import { captureGeometry } from './support/rem-geometry';

import { setBaseFont } from './support/base-font';

const dialogFont = Number(process.env.DIALOG_FONT || 16);
async function setScale(page: Page, scale: number, font = 16) {
  await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
  await expect(page.locator('html')).toHaveCSS('font-size', font + 'px');
  await expect(page.locator('html')).toHaveCSS('zoom', String(scale));
  await page.waitForTimeout(650);
}
async function visit(page: Page, route: string) {
  await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
  const main = page.locator('#__vben_main_content');
  await expect(main.locator('table:visible').first()).toBeVisible({
    timeout: 30000,
  });
  await expect(main.locator('.ant-spin-spinning:visible')).toHaveCount(0);
  if (['Role', 'WorkflowDefinition', 'Org', 'User'].includes(route)) {
    await expect(main.locator('.ant-table-row:visible').first()).toBeVisible();
    if (route === 'Org' || route === 'User')
      await expect(
        main.locator('.ant-pagination:visible').first(),
      ).toBeVisible();
  }
  await page.waitForTimeout(600);
  return main;
}
async function drag(page: Page, handle: Locator, dx: number, dy: number) {
  const r = (await handle.boundingBox())!;
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(120);
}

async function testPicture(page: Page, width: number, height: number) {
  const encoded = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      const pixels = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          pixels.data[i] = Math.round((x * 240) / w);
          pixels.data[i + 1] = Math.round((y * 240) / h);
          pixels.data[i + 2] = 96;
          pixels.data[i + 3] = 255;
        }
      ctx.putImageData(pixels, 0, 0);
      return c.toDataURL('image/png').split(',')[1]!;
    },
    [width, height],
  );
  return {
    name: 'rem-geometry.png',
    mimeType: 'image/png',
    buffer: Buffer.from(encoded, 'base64'),
  };
}

test.beforeEach(async ({ baseURL }) => {
  if (
    !baseURL ||
    !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)
  )
    throw new Error('仅允许本地联调');
});
async function cropCase(
  page: Page,
  mode: 'confirm' | 'cancel' | 'close' | 'density',
) {
  test.setTimeout(200000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 80000 });
  await useViewportLimit(page);
  await setScale(page, 1.8);
  const main = await visit(page, 'User');
  await expect(main.locator('.ant-table-row').first()).toBeVisible();
  page.on('pageerror', (e) =>
    console.log('PAGE ERROR', e.message.slice(0, 120)),
  );
  await main
    .getByRole('button', { name: /^新\s*增$/ })
    .first()
    .click();
  const form = page
    .locator('.ant-modal:visible')
    .filter({ hasText: '头像' })
    .first();
  const input = form.locator('input[type=file]').first();
  await expect(input).toBeAttached({ timeout: 10000 });
  const captured: Buffer[] = [];
  // 在浏览器端拦截整个上传。只核对测试图片，不发送给文件服务。
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (
      !req.headers()['content-type']?.includes('multipart/form-data') &&
      !/\/upload(?:SingleFile|Files|LocalTemporary|LocalPermanent)/i.test(
        new URL(req.url()).pathname,
      )
    )
      return route.fallback();
    const body = req.postDataBuffer() || Buffer.alloc(0);
    const start = body.indexOf(Buffer.from('\r\n\r\n')) + 4;
    const end = body.indexOf(Buffer.from('\r\n--'), start);
    captured.push(body.subarray(start, end > start ? end : undefined));
    await route.fulfill({
      status: 200,
      json: {
        code: 0,
        success: true,
        data: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
      },
    });
  });
  const crop = page
    .locator('.ant-modal:visible')
    .filter({ has: page.locator('.cropper-container') });
  for (const [scale, w, h, action] of [
    [1, 1000, 800, 'ok'],
    [1.25, 800, 1200, 'ok'],
    [1.5, 1200, 600, 'ok'],
    [1.8, 1000, 800, 'ok'],
    [2, 300, 240, 'ok'],
    [3.5, 1000, 800, 'ok'],
    [4, 1000, 800, 'ok'],
    [1.8, 1000, 800, 'cancel'],
  ] as const) {
    if ((mode === 'cancel' || mode === 'close') && action !== 'cancel')
      continue;
    if (mode === 'confirm' && action !== 'ok') continue;
    if (mode === 'density' && !(scale === 1.8 && action === 'ok')) continue;
    await setScale(page, scale);
    const file = await testPicture(page, w, h);
    const index = captured.length;
    console.log('selecting', scale, action);
    await input.setInputFiles(file);
    const view = crop.locator('.cropper-view');
    await expect(view).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(500);
    const original = (await view.boundingBox())!;
    const bounds = (await crop.boundingBox())!;
    const image = (await crop.locator('.cropper-image').boundingBox())!;
    const ok = crop.getByRole('button', { name: '裁剪并上传' });
    const btn = (await ok.boundingBox())!;
    if (mode === 'confirm') {
      expect
        .soft(btn.height, '确认按钮高度应随界面倍率同步放大')
        .toBeCloseTo(32 * scale, 0);
      if (w === 1000 && h === 800)
        expect
          .soft(image.width / bounds.width, '相同图片预览在弹窗内的相对宽度')
          .toBeCloseTo(500 / 548, 1);
    }
    console.log(
      'CROP',
      JSON.stringify({
        scale,
        w,
        h,
        action,
        dialog: bounds.width,
        image: image.width,
        view: original.width,
        button: btn.height,
      }),
    );
    expect
      .soft(
        bounds.y >= -1 &&
          bounds.y + bounds.height <= 1080 * scale + 1 &&
          bounds.x >= -1 &&
          bounds.x + bounds.width <= 1920 * scale + 1,
      )
      .toBe(true);
    expect.soft(btn.y + btn.height).toBeLessThanOrEqual(1080 * scale + 1);
    await drag(page, crop.locator('.cropper-point-se'), -36, -28);
    const resized = (await view.boundingBox())!;
    expect.soft(resized.width).toBeCloseTo(original.width - 36, 0);
    expect.soft(resized.height).toBeCloseTo(original.height - 28, 0);
    await drag(page, crop.locator('.cropper-move-area'), 16, 10);
    const selected = (await view.boundingBox())!;
    expect.soft(selected.x - resized.x).toBeCloseTo(16, 0);
    expect.soft(selected.y - resized.y).toBeCloseTo(10, 0);
    const dir = process.env.REM_EVIDENCE;
    if (dir)
      await crop.screenshot({
        path: resolve(dir, 'crop-modal-' + mode + '-' + scale + '.png'),
        animations: 'disabled',
        scale: 'css',
      });
    await captureGeometry(page, 'crop-' + mode + '-' + scale, false);
    if (mode === 'close') {
      // 改变视口但不提交，检查小窗口下裁剪手柄是否仍在可视区。
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(650);
      const sizes = await crop.evaluate((el) => {
        const body = el.querySelector('.ant-modal-body')!;
        const handle = el
          .querySelector('.cropper-point-se')!
          .getBoundingClientRect();
        return {
          width: body.clientWidth,
          content: body.scrollWidth,
          right: Math.round(handle.right),
          overflow: Math.round(handle.right - innerWidth),
        };
      });
      console.log('NARROW', JSON.stringify(sizes));
      expect
        .soft(sizes.overflow, '右下角拖动手柄应在视口内')
        .toBeLessThanOrEqual(1);
      await setScale(page, scale);
    }
    if (action === 'cancel') {
      if (mode === 'close') await crop.locator('.ant-modal-close').click();
      else
        await crop
          .getByRole('button', { name: /^取\s*消$|^Cancel$/ })
          .click({ timeout: 4500 });
      await expect(view).toBeHidden();
      await page.waitForTimeout(1000);
      console.log(
        'CANCEL',
        JSON.stringify({
          requests: captured.length - index,
          original: captured[index]?.equals(file.buffer),
        }),
      );
      expect(captured.length, '关闭裁剪窗口不应上传原图').toBe(index);
      continue;
    }
    await ok.click();
    await expect(view).toBeHidden();
    await expect.poll(() => captured.length, { timeout: 6000 }).toBe(index + 1);
    const result = await page.evaluate(async (code) => {
      const blob = await (await fetch('data:image/jpeg;base64,' + code)).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return {
        width: bitmap.width,
        height: bitmap.height,
        dpr: devicePixelRatio,
        samples: [0.1, 0.5, 0.9].map((frac) =>
          [
            ...ctx.getImageData(
              Math.floor(bitmap.width * frac),
              Math.floor(bitmap.height * frac),
              1,
              1,
            ).data,
          ].slice(0, 2),
        ),
      };
    }, captured[index]!.toString('base64'));
    const expectedW = Math.floor((selected.width * w) / image.width),
      expectedH = Math.floor((selected.height * h) / image.height);
    console.log(
      'OUTPUT',
      JSON.stringify({ scale, expectedW, expectedH, ...result }),
    );
    expect.soft(Math.abs(result.width - expectedW)).toBeLessThanOrEqual(1);
    expect.soft(Math.abs(result.height - expectedH)).toBeLessThanOrEqual(1);
    for (const [i, frac] of [0.1, 0.5, 0.9].entries()) {
      expect
        .soft(
          Math.abs(
            result.samples[i]![0]! -
              (240 * (selected.x - image.x + frac * selected.width)) /
                image.width,
          ),
        )
        .toBeLessThan(5);
      expect
        .soft(
          Math.abs(
            result.samples[i]![1]! -
              (240 * (selected.y - image.y + frac * selected.height)) /
                image.height,
          ),
        )
        .toBeLessThan(5);
    }
  }
}

test('真实用户新增页裁剪：拖动和裁剪范围', async ({ page }) =>
  cropCase(page, 'confirm'));
test('关闭裁剪时不得上传原图', async ({ page }) => cropCase(page, 'close'));
test('取消裁剪时不得上传原图', async ({ page }) => cropCase(page, 'cancel'));
test.describe('高像素密度', () => {
  test.use({ deviceScaleFactor: 2 });
  test('原图像素与高密度显示不应混淆', async ({ page }) =>
    cropCase(page, 'density'));
});

test('放大后业务弹窗可见、可滚动并能安全关闭', async ({ page }) => {
  test.setTimeout(600000);
  let measurements = 0;
  const failures: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.name));
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().includes('/V1/api/'))
      errors.push(
        new URL(res.url()).pathname.split('/').slice(-2).join('/') +
          ' ' +
          res.status(),
      );
  });
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await useViewportLimit(page);
  if (dialogFont !== 16) {
    await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.ant-pagination:visible').first()).toBeVisible();
    await setBaseFont(page, dialogFont);
  }
  const cases: Record<string, string[]> = {
    User: ['导出', '新增', '分配角色', '审批安排'],
    Role: ['导入', '新增', '资源权限分配'],
    Brand: ['新增'],
    ServicePlugin: ['供应商'],
    Org: ['新增', '编辑'],
    Dict: ['新增', '新增字典项'],
    WorkflowDefinition: ['新建流程', '打开设计'],
    ScheduledTask: ['新增', '调度表达式'],
    Setting: ['新增', '查看值'],
    Menu: ['新增菜单'],
  };
  const layers = page.locator('.ant-modal:visible,.ant-drawer-content:visible');
  for (const [route, actions] of Object.entries(cases)) {
    if (
      process.env.DIALOG_ROUTES &&
      !process.env.DIALOG_ROUTES.split(',').includes(route)
    )
      continue;
    if (
      process.env.DIALOG_ACTIONS &&
      !actions.some((a) => process.env.DIALOG_ACTIONS!.split(',').includes(a))
    )
      continue;
    await setScale(page, 1.8, dialogFont);
    let main = await visit(page, route);
    for (const action of actions) {
      if (
        process.env.DIALOG_ACTIONS &&
        !process.env.DIALOG_ACTIONS.split(',').includes(action)
      )
        continue;
      await setScale(page, 1.8, dialogFont);
      const key = route + '-' + action;
      const nested = ['新增字典项', '调度表达式'].includes(action);
      const click = async (where: Locator, label: string) => {
        const re = new RegExp('^' + [...label].join('\\s*') + '(?:\\d+)?$');
        const trigger =
          label === '资源权限分配'
            ? where.getByText('资源权限分配', { exact: true }).first()
            : where.getByRole('button', { name: re }).first();
        await trigger.click({ timeout: 25000 });
      };
      try {
        if (await layers.count()) main = await visit(page, route);
        await click(main, nested ? '新增' : action);
        await expect(layers.first()).toBeVisible({ timeout: 30000 });
        if (nested) {
          await page.waitForTimeout(500);
          const outer = layers.first();
          for (const label of ['快捷填写', '简要表单', '分步填写']) {
            const option = outer
              .locator('label')
              .filter({ hasText: label })
              .locator('input[type=checkbox]');
            if ((await option.count()) && (await option.first().isChecked()))
              await outer
                .locator('label')
                .filter({ hasText: label })
                .first()
                .click();
          }
          await page.waitForTimeout(400);
          console.log(
            'NESTED',
            action,
            await outer.locator('button:visible').evaluateAll((es) =>
              es
                .map((e) => e.textContent?.trim())
                .filter(Boolean)
                .slice(0, 15)
                .join('|'),
            ),
          );
          if (action === '调度表达式')
            await layers
              .first()
              .locator('.crud-cron-editor-field input')
              .first()
              .click({ timeout: 4500 });
          else await click(layers.first(), action);
          await expect(layers).toHaveCount(2, { timeout: 4500 });
        }
        const dialog =
          action === '调度表达式'
            ? layers.filter({ has: page.locator('.cron-editor') })
            : action === '新增字典项'
              ? layers.filter({
                  has: page.locator('[data-form-name="新增或编辑字典项"]'),
                })
              : layers.last();
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('.ant-spin-spinning:visible')).toHaveCount(
          0,
        );
        if (route === 'Setting' && action === '查看值') {
          await expect(dialog.locator('.setting-edit-value-form > :nth-child(2)').first()).toBeVisible({timeout:18000});
          await page.waitForTimeout(800);
        }
        for (const scale of process.env.ANT_SCALE === 'matrix'
          ? [1, 1.8, 3.5, 4]
          : [1.8, 2, 1, 1.25, 1.5, 3.5, 4]) {
          await setScale(page, scale, dialogFont);
          const stats = await dialog.evaluate((e) => {
            const outer = e.getBoundingClientRect();
            const rect = (
              e.querySelector('.ant-modal-content') ?? e
            ).getBoundingClientRect();
            const body = e.querySelector<HTMLElement>(
              '.ant-modal-body,.ant-drawer-body',
            );
            const footer = e.querySelector<HTMLElement>(
              '.ant-modal-footer,.ant-drawer-footer',
            );
            const buttons = [
              ...(footer?.querySelectorAll('button') || []),
            ].filter((b) => b.offsetWidth);
            const clipped = buttons.filter((b) => {
              const box = b.getBoundingClientRect();
              return (
                box.y < 0 ||
                box.bottom > innerHeight + 1 ||
                box.left < 0 ||
                box.right > innerWidth + 1
              );
            }).length;
            const outside = Math.round(
              Math.max(
                0,
                -rect.left,
                -rect.top,
                rect.right - innerWidth,
                rect.bottom - innerHeight,
              ),
            );
            return {
              wrapperBottom: Math.round(outer.bottom - innerHeight),
              horizontal: body ? body.scrollWidth - body.clientWidth : 0,
              font: parseFloat(getComputedStyle(e).fontSize),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              outside,
              clipped,
              buttons: buttons.length,
              scroll: body ? body.scrollHeight - body.clientHeight : 0,
              overflow: body ? getComputedStyle(body).overflowY : '',
            };
          });
          measurements++;
          console.log('DIALOG', key, scale, JSON.stringify(stats));
          if (stats.horizontal > 1 && ['审批安排', '新建流程'].includes(action))
            failures.push(key + ' ' + scale + ' horizontal overflow');
          if (action === '资源权限分配' && stats.wrapperBottom > 1)
            failures.push(key + ' ' + scale + ' wrapper overflow');
          if (stats.clipped || stats.outside > 1)
            failures.push(key + ' ' + scale + ' boundary');
          if (stats.scroll > 2 && ['auto', 'scroll'].includes(stats.overflow)) {
            const moved = await dialog
              .locator('.ant-modal-body,.ant-drawer-body')
              .first()
              .evaluate((e) => {
                e.scrollTop = e.scrollHeight;
                const end = e.scrollTop;
                e.scrollTop = 0;
                return end;
              });
            if (!moved) failures.push(key + ' ' + scale + ' scroll');
          }
          if (scale === 1.8) await captureGeometry(page, key);
        }
        await dialog
          .locator('.ant-modal-close,.ant-drawer-close')
          .first()
          .click({ timeout: 4500 });
        const discard = page.getByRole('button', { name: '放弃修改并关闭' });
        if (
          (await discard.isVisible()) ||
          (await discard.waitFor({ state: 'visible', timeout: 500 }).then(
            () => true,
            () => false,
          ))
        ) {
          console.log('DISCARD', key);
          await discard.click();
        }
        await expect(layers).toHaveCount(nested ? 1 : 0, { timeout: 4500 });
        if (nested)
          await layers
            .first()
            .locator('.ant-modal-close')
            .click({ timeout: 4500 });
        await setScale(page, 1.8, dialogFont);
      } catch (e) {
        console.log(
          'BLOCK',
          key,
          String(e).split('\n').slice(0, 3).join(' ').slice(0, 185),
        );
        failures.push(key + ' 未完成');
        await page.keyboard.press('Escape');
      }
    }
  }
  console.log('SUMMARY', JSON.stringify({ failures, errors }));
  expect(measurements).toBeGreaterThan(0);
  expect({ failures, errors }).toEqual({ failures: [], errors: [] });
});
