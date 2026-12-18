import type { Page } from '@playwright/test';

import process from 'node:process';

import { expect, test } from '@playwright/test';

function required<T>(value: T | undefined) {
  if (value === undefined) throw new Error('控件缺少尺寸数据');
  return value;
}

async function mountControls(page: Page, extended = false) {
  const url = `${
    process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'
  }/tests/e2e/fixtures/ant-controls.html${extended ? '?extended' : ''}`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./ant-controls.ts"></script>',
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  // 只测量最终布局，避免读取输入框、菜单等控件的过渡帧。
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; }',
  });
  await expect(page.locator('#apply')).toBeVisible({ timeout: 60_000 });
}

async function configure(
  page: Page,
  size: number,
  compact = false,
  radius = '0.5',
  zoom = 1,
  dark = false,
) {
  await page.evaluate(
    ({ size, compact, radius, zoom, dark }) => {
      const host = window as Window & {
        updatePreferences: (values: object) => void;
      };
      host.updatePreferences({
        app: { compact },
        theme: { radius, mode: dark ? 'dark' : 'light' },
      });
      const root = document.documentElement;
      root.style.setProperty('font-size', `${size}px`, 'important');
      root.style.zoom = String(zoom);
    },
    { size, compact, radius, zoom, dark },
  );
  await expect(page.locator('#add')).toHaveCSS(
    'height',
    `${((compact ? 28 : 32) * size) / 16}px`,
  );
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const selectors = [
      '#add',
      '#apply',
      '#small',
      '#large',
      '#circle',
      '#add > svg + span',
      'input.ant-input',
      '.ant-input-number-input',
      '.test-select .ant-select-selector',
      '.ant-cascader .ant-select-selector',
      '.ant-picker',
      '.ant-checkbox-inner',
      '.ant-radio-inner',
      '.ant-switch',
      '.ant-tag',
      '.ant-badge-count',
      '.ant-pagination-item',
      '.ant-menu-item',
      '.ant-card-body',
      '.ant-collapse-header',
      '.ant-tabs-tab',
      '.ant-table-tbody td',
      '.ant-steps-item-icon',
    ];
    return Object.fromEntries(
      selectors.map((key) => {
        const el = document.querySelector<HTMLElement>(key);
        if (!el) throw new Error(`缺少控件 ${key}`);
        const s = getComputedStyle(el);
        return [
          key,
          {
            height: el.offsetHeight,
            width: el.offsetWidth,
            padding: Number.parseFloat(s.paddingLeft),
            top: Number.parseFloat(s.paddingTop),
            radius: Number.parseFloat(s.borderTopLeftRadius),
            margin: Number.parseFloat(s.marginLeft),
            border: Number.parseFloat(s.borderLeftWidth),
          },
        ];
      }),
    );
  });
}

test('大屏公共控件随字号调整留白和圆角，普通和紧凑模式各自按基准缩放', async ({
  page,
}) => {
  await mountControls(page);
  for (const compact of [false, true]) {
    await configure(page, 16, compact);
    const base = await measure(page);
    for (const [width, height, size] of [
      [1366, 768, 16],
      [1920, 1080, 20],
      [2560, 1440, 24],
      [3840, 2160, 32],
      [7680, 4320, 52],
    ] as const) {
      await page.setViewportSize({ width, height });
      await configure(page, size, compact);
      const current = await measure(page);
      const ratio = size / 16;
      for (const key of Object.keys(base)) {
        const a = required(base[key]);
        const b = required(current[key]);
        for (const property of [
          'padding',
          'top',
          'margin',
          'height',
        ] as const) {
          // Ant 从设计留白中扣除固定 1px 边线。比较含边线的总距离。
          let edge = 0;
          if (
            property === 'height' &&
            ['.ant-badge-count', '.ant-input-number-input'].includes(key)
          ) {
            edge = 2;
          } else if (
            (property === 'padding' || property === 'top') &&
            (key === '.ant-input-number-input' || a.border === 1)
          ) {
            edge = 1;
          }
          if (a[property] > 0)
            expect
              .soft(
                Math.abs(b[property] + edge - (a[property] + edge) * ratio),
                `${key} ${property} ${size}`,
              )
              .toBeLessThanOrEqual(2);
        }
        // 徽标固定为胶囊形，半径应等于实际高度的一半。
        if (key === '.ant-badge-count')
          expect(b.radius).toBeCloseTo(b.height / 2, 1);
        else if (a.radius > 0 && a.radius < 16)
          expect
            .soft(b.radius, `${key} radius`)
            .toBeCloseTo(a.radius * ratio, 1);
      }
      expect(required(current['input.ant-input']).height).toBe(
        required(current['#add']).height,
      );
      expect(required(current['#circle']).width).toBe(
        required(current['#circle']).height,
      );
      expect(required(current['#add']).border).toBe(1);
    }
  }
});

test('圆角偏好即时更新，整页倍率不重复计入设计尺寸', async ({ page }) => {
  await mountControls(page);
  for (const radius of ['0', '0.25', '0.5', '0.75', '1']) {
    await configure(page, 24, false, radius, 1.5, true);
    await expect(page.locator('#add')).toHaveCSS(
      'border-top-left-radius',
      `${Number(radius) * 24}px`,
    );
    await expect(page.locator('#add')).toHaveCSS('padding-left', '23px');
    await expect(page.locator('.test-select .ant-select-selector')).toHaveCSS(
      'border-top-left-radius',
      `${Number(radius) * 24}px`,
    );
    await expect
      .poll(() =>
        page
          .locator('#add')
          .evaluate((el) => el.getBoundingClientRect().height),
      )
      .toBe(72);
  }
});

test('弹层、选择面板和日历沿用页面实际字号', async ({ page }) => {
  page.setDefaultTimeout(5000);
  await mountControls(page);
  const metrics = async (selector: string) => {
    const item = page.locator(selector).filter({ visible: true }).last();
    await expect(item).toBeVisible();
    return item.evaluate((el) => {
      const s = getComputedStyle(el);
      return [
        s.paddingInlineStart,
        s.paddingBlockStart,
        s.borderTopLeftRadius,
        s.lineHeight,
        s.maxWidth,
        s.minWidth,
        s.height,
      ].map((v) => Number.parseFloat(v));
    });
  };
  const sample = async (size: number) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await configure(page, size);
    await page.getByText('打开弹窗', { exact: true }).click();
    const modal = await metrics('.ant-modal-content');
    await page.locator('.ant-modal-close').click();
    await expect(page.locator('.ant-modal')).not.toBeVisible();
    await page.getByText('打开抽屉', { exact: true }).click();
    const drawer = await metrics('.ant-drawer-body');
    await page.locator('.ant-drawer-close').click();
    await expect(page.locator('.ant-drawer-content')).not.toBeVisible();
    await page.locator('#help-tip').hover();
    const tip = await metrics('.ant-tooltip-inner');
    const tipBox = await metrics('.ant-tooltip');
    await page.getByText('确认框', { exact: true }).click();
    const confirm = await metrics('.ant-popover-inner');
    await page.locator('#add').click();
    await page.locator('.test-select .ant-select-selector').click();
    const option = await metrics('.ant-select-item-option');
    await page.keyboard.press('Escape');
    await page.locator('.ant-cascader .ant-select-selector').click();
    const cascader = await metrics('.ant-cascader-menu');
    await page.keyboard.press('Escape');
    await page.locator('.ant-picker').first().click();
    const date = await metrics('.ant-picker-cell-inner');
    const arrow = await metrics('.ant-picker-super-next-icon');
    await page.keyboard.press('Escape');
    await page.locator('.ant-picker').last().click();
    const time = await metrics('.ant-picker-time-panel-cell-inner');
    await page.keyboard.press('Escape');
    return {
      modal,
      drawer,
      tip,
      tipBox,
      confirm,
      option,
      cascader,
      date,
      arrow,
      time,
    };
  };
  const base = await sample(16);
  const large = await sample(32);

  for (const k of ['modal', 'drawer', 'tip', 'confirm', 'option'] as const) {
    for (const idx of [0, 1, 2]) {
      if (required(base[k][idx]) > 0)
        expect
          .soft(large[k][idx], `${k} ${idx}`)
          .toBeCloseTo(required(base[k][idx]) * 2, 0);
    }
  }
  expect.soft(large.tipBox[4]).toBe(500);
  expect.soft(large.cascader[5]).toBe(222);
  for (const k of ['cascader', 'date', 'arrow', 'time'] as const)
    expect.soft(large[k][6], k).toBeCloseTo(required(base[k][6]) * 2, 0);
});

test('59% REM 增长只作用于超过基准的部分，整页倍率与自定义上限独立', async ({
  page,
}) => {
  await mountControls(page);
  const setGrowth = (remGrowthPercent: number) =>
    page.evaluate((percent) => {
      (
        window as Window & { updatePreferences: (values: object) => void }
      ).updatePreferences({
        theme: { fontSize: 16, remMaxPx: 0, remGrowthPercent: percent },
      });
    }, remGrowthPercent);
  const root = page.locator('html');
  const mode = page.locator('.ant-select[aria-label="界面缩放模式"]');
  const pick = async (label: string) => {
    await mode.click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: label })
      .first()
      .click();
  };
  await setGrowth(59);
  for (const [width, height, font, automatic, limit] of [
    [1920, 988, 16, 100, 100],
    [2560, 1440, 19.1467, 110, 133],
    [3840, 2160, 25.44, 130, 200],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        root.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
      )
      .toBeCloseTo(font, 2);
    await expect
      .poll(() =>
        page
          .locator('#add')
          .evaluate((el) =>
            Number.parseFloat(getComputedStyle(el).borderRadius),
          ),
      )
      .toBeCloseTo(font / 2, 2);
    await mode.click();
    const dropdown = page.locator('.ant-select-dropdown:visible');
    await expect(dropdown).toContainText(`界面自动缩放（${automatic}%）`);
    await expect(dropdown).toContainText('界面自定义缩放（100%）');
    await dropdown
      .locator('.ant-select-item-option-content')
      .filter({ hasText: '界面自定义缩放' })
      .first()
      .click();
    await expect(page.getByLabel('自定义百分比')).toHaveAttribute(
      'max',
      String(limit),
    );
    await expect(root).toHaveCSS('font-size', '16px');
    await page.locator('#add').click();
    await pick('界面不缩放');
  }
  await setGrowth(0);
  await expect(root).toHaveCSS('font-size', '16px');
  await setGrowth(59);
  await expect(root).toHaveCSS('font-size', '25.44px');
  await pick('界面自动缩放');
  await expect(root).toHaveCSS('font-size', '16px');
  await expect.poll(() => root.evaluate((el) => el.style.zoom)).toBe('1.3');
});

test('四档桌面视口的扩展组件、表单命中区和独立通知', async ({ page }) => {
  await mountControls(page, true);
  await page.locator('#notices').click();
  await expect(page.locator('.ant-notification-notice')).toBeVisible();
  const controls: [string, string][] = [
    ['#tools', 'columnGap'],
    ['.ant-slider-rail', 'height'],
    ['.ant-slider-dot', 'width'],
    ['.ant-transfer-list', 'width'],
    ['.ant-transfer-list', 'height'],
    ['.ant-tree-switcher-icon', 'fontSize'],
    ['.ant-select-selection-item-remove', 'fontSize'],
    ['.ant-form-item .ant-checkbox-input', 'width'],
    ['.ant-picker-calendar-year-select', 'minWidth'],
    ['.ant-notification-notice', 'width'],
    ['.ant-notification-notice-message', 'fontSize'],
    ['.ant-message-custom-content', 'fontSize'],
    ['.ant-message-notice-content', 'paddingLeft'],
    ['section.w-full input.ant-input', 'height'],
    ['.ant-alert', 'paddingLeft'],
    ['.ant-pagination-item', 'height'],
    ['.ant-radio-inner', 'width'],
    ['.ant-switch', 'height'],
    ['.ant-tabs-tab', 'fontSize'],
    ['.ant-menu-item', 'height'],
  ];
  let baseline: number[] = [];
  for (const width of [1920, 2560, 3840, 7680]) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    const size = 16 + 12 * (width / 1920 - 1);
    await configure(page, size);
    const demo = page.getByRole('heading', { name: '运行时动态表单测试' });
    await expect(demo).toBeVisible();

    const values = await page.evaluate(
      (list) =>
        list.map(([selector, prop]) => {
          const el = document.querySelector(selector);
          if (!el) throw new Error(selector);
          return Number.parseFloat(Reflect.get(getComputedStyle(el), prop));
        }),
      controls,
    );
    if (width === 1920) baseline = values;
    values.forEach((v, i) =>
      expect
        .soft(
          Math.abs(v - (required(baseline[i]) * size) / 16),
          `${width} ${controls[i]} ${v}`,
        )
        .toBeLessThan(1.1),
    );
  }
});
