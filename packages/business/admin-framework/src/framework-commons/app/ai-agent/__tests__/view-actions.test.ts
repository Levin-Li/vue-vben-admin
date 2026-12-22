import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { findViewControl } from '../view-controls';
import { viewSteps, viewRequest } from '../view-request';
import { observePageAction } from '../../../page-action-scope';

let root: HTMLElement;
beforeEach(() => {
  document.body.innerHTML =
    '<div id="app" data-page-agent-not-interactive="true"><main id="__vben_main_content"></main></div>';
  root = document.querySelector('main')!;
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    {},
  ] as DOMRectList);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function resolve(t: string) {
  for (const el of document.querySelectorAll<HTMLElement>('*'))
    el.style.visibility = 'visible';
  return findViewControl(viewRequest(t)!);
}
const verify = async () => {};
const signal = new AbortController().signal;
it('标准按钮限定只读目标，拒绝表单提交、禁用、危险、同名和跨弹窗', () => {
  const safe = '<button type="button" class="ant-btn">刷 新</button>';
  root.innerHTML = safe;
  expect(resolve('点击刷新按钮')?.el).toBe(root.firstChild);
  for (const html of [
    safe + safe,
    '<form>' + safe + '</form>',
    safe.replace('button"', 'submit"'),
    safe.replace('ant-btn', 'ant-btn-dangerous'),
    safe.replace('type=', 'disabled type='),
    safe + '<div role="dialog"></div>',
  ]) {
    root.innerHTML = html;
    expect(resolve('点击刷新按钮')).toBeUndefined();
  }
});
it('只允许明确且没有冲突的短步骤，不拆分混合提交', () => {
  expect(
    viewSteps('展开更多，然后在名称中输入「一号」，再点击查询'),
  ).toHaveLength(3);
  expect(viewSteps('展开更多，点击付款')).toBeUndefined();
  expect(viewSteps('查询，再查询')).toBeUndefined();
});
it('通用输入保护手填值、拒绝密码和隐藏字段', async () => {
  root.innerHTML =
    '<input aria-label="名称"><input type="password" aria-label="标题"><input hidden aria-label="描述">';
  const t = resolve('在名称中输入「仓库」')!;
  await t.execute!(verify, signal);
  expect(t.verify!(0)).toBe(true);
  expect(() => resolve('在名称中输入「其他」')).toThrow();
  expect(resolve('在标题中输入「其他」')).toBeUndefined();
  expect(resolve('在描述中输入「其他」')).toBeUndefined();
});
it('下拉严格按显示名处理，禁用和重复选项不选', async () => {
  root.innerHTML =
    '<select aria-label="地区"><option>华北</option><option>华南</option><option disabled>华东</option></select>';
  const t = resolve('将地区选择为「华南」')!;
  await t.execute!(verify, signal);
  expect(t.verify!(0)).toBe(true);
  expect(resolve('将地区选择为「华东」')).toBeUndefined();
  root
    .querySelector('select')!
    .insertAdjacentHTML('beforeend', '<option>华南</option>');
  expect(resolve('将地区选择为「华南」')).toBeUndefined();
});
it('分页必须核对目标页码，未发生变化不能宣称完成', () => {
  root.innerHTML =
    '<ul class="ant-pagination"><li class="ant-pagination-item-active">1</li><li class="ant-pagination-next"></li></ul>';
  const t = resolve('下一页')!;
  expect(t.verify!(1)).toBe(false);
  root.querySelector('li')!.textContent = '2';
  expect(t.verify!(1)).toBe(true);
});
it('多行必须按原始行号唯一定位，详情打开后才能核验', async () => {
  root.innerHTML =
    '<table><tbody>' +
    ['a', 'b']
      .map(
        (k) =>
          '<tr data-row-key="' +
          k +
          '"><td><button class="ant-btn" type="button">详情</button></td></tr>',
      )
      .join('') +
    '</tbody></table>';
  expect(resolve('查看详情')).toBeUndefined();
  const t = resolve('查看第2行详情')!;
  expect(t.el.closest('tr')?.dataset.rowKey).toBe('b');
  expect(t.verify!(0)).toBe(false);
  t.el.onclick = () => {
    root.insertAdjacentHTML(
      'afterend',
      '<dialog style="visibility:visible" open>资料详情</dialog>',
    );
  };
  await observePageAction(() => t.el.click(), signal);
  expect(t.verify!(0)).toBe(true);
});
it('展开树节点仅命中同一节点的开关并核验状态，不操作权限勾选树', () => {
  const row =
    '<div class="ant-tree-treenode"><span class="ant-tree-switcher ant-tree-switcher_close"></span><span class="ant-tree-title">一区</span></div>';
  root.innerHTML = row;
  const t = resolve('展开树节点「一区」')!;
  expect(t.ready).toBe(false);
  t.el.classList.replace('ant-tree-switcher_close', 'ant-tree-switcher_open');
  expect(t.verify!(0)).toBe(true);
  root.innerHTML = row.replace(
    'ant-tree-title',
    'ant-tree-checkbox ant-tree-title',
  );
  expect(resolve('展开树节点「一区」')).toBeUndefined();
});
