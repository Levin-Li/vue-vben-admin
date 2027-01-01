// 在隔离浏览器使用独立的虚构用户偏好，逐档进入设计器。关闭不保存，不参与版本计数。
import { startFixture } from './twelve-fixture.mjs';
import assert from 'node:assert/strict';
const { page, browser, ids } = await startFixture('reports');
try {
  assert(ids[3]);
  for (const scale of [1, 1.25, 1.5, 2, 3.5, 4, 4.25]) {
    await page.setViewportSize({
      width: Math.round(scale * 1920),
      height: Math.round(scale * 1080),
    });
    await page.evaluate((value) => {
      localStorage.setItem(
        'admin-interface-scale:isolated-report',
        JSON.stringify({ mode: 'custom', custom: String(value) }),
      );
    }, scale);
    await page.reload({ timeout: 60000 });
    await page.getByText('打开测试报表', { exact: true }).waitFor();
    await page.waitForFunction(
      (expected) =>
        Math.abs(
          Number.parseFloat(document.documentElement.style.zoom || '1') -
            expected,
        ) < 0.001,
      scale,
      { timeout: 5000 },
    );
    await page.evaluate((id) => window.openFixtureDesigner(id), ids[3]);
    await page.getByRole('button', { name: '业务分析', exact: true }).click();
    const scenario = page.getByLabel('分析场景', { exact: true });
    await scenario.selectOption({ label: '财务利润' });
    await page
      .getByLabel('分析来源', { exact: true })
      .selectOption({ label: '用户' });
    assert.equal(await scenario.inputValue(), '财务利润');
    const confirm = page.getByRole('button', {
      name: '添加到报表',
      exact: true,
    });
    assert(await confirm.isDisabled());
    // 避开进场动画的中间帧，只检查可操作的最终位置。
    await scenario.evaluate(async (el) => {
      await Promise.all(
        (el.closest('.ant-modal-wrap') ?? el)
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming()?.iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      );
    });
    const box = await scenario.boundingBox();
    console.log(scale, box, page.viewportSize());
    assert(box && box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    await page
      .getByRole('button', { name: /^取\s*消$/ })
      .last()
      .click();
    await scenario.waitFor({ state: 'hidden' });
    const release = page.waitForResponse((r) =>
      r.url().endsWith('/editLease/release'),
    );
    await page.getByRole('button', { name: '返回', exact: true }).click();
    assert((await release).ok());
    console.log('缩放、场景、字段、关闭、租约释放通过', scale);
  }
} finally {
  await page.evaluate(() => window.returnToReports?.()).catch(() => {});
  await browser.close();
}
