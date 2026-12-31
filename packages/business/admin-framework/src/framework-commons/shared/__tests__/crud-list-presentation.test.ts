import { isLocalUiControl } from '../ui-semantics';
import { describe, it, expect } from 'vitest';
import { mergeQuery, moveColumn } from '../crud-list-presentation';
import { saveDisplayRem, readDisplayRem } from '../page-display-rem';
import { mount } from '@vue/test-utils';
import { h, Fragment, createCommentVNode } from 'vue';
import CrudActionStrip from '../crud-action-strip';

describe('列表模式', () => {
  it('只按当前可见查询项合并，零项不留空位', () => {
    expect([0, 1, 2, 4, 5, 12].map((n) => mergeQuery(true, n))).toEqual([
      false,
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(mergeQuery(false, 2)).toBe(false);
  });
  it('拖动可跨越多行，不改变旧顺序和越界草稿', () => {
    const keys = ['name', 'level', 'org', 'owner'];
    const moved = moveColumn(keys, 'owner', 'level');
    expect(moved).toEqual(['name', 'owner', 'level', 'org']);
    expect(moveColumn(moved, 'owner', 'org')).toEqual(keys);
    expect(moveColumn(keys, 'missing', 'level')).toBe(keys);
    expect(keys[1]).toBe('level');
  });
  it('展示配置存取保留常显个数及固定策略', () => {
    const list = {
      actionDisplay: 'fixed' as const,
      visibleActionCount: 3,
      headers: [],
    };
    expect(
      readDisplayRem(saveDisplayRem({ version: 1, list })).list,
    ).toMatchObject(list);
  });
  it('过滤条件注释后计算常显数量，固定模式保留所有入口', async () => {
    const view = mount(CrudActionStrip, {
      slots: {
        default: () => [
          createCommentVNode('隐藏'),
          h(
            Fragment,
            null,
            ['详情', '编辑', '调整', '删除'].map((t) => h('button', t)),
          ),
        ],
      },
    });
    expect(view.text()).toContain('详情编辑');
    expect(view.find('[aria-label="更多操作"]').exists()).toBe(true);
    const opener = view.get('[aria-label="更多操作"]').element as HTMLElement;
    expect(isLocalUiControl(opener)).toBe(true);
    expect(isLocalUiControl(view.get('button').element as HTMLElement)).toBe(false);
    await view.setProps({ count: 3 });
    expect(view.text()).toContain('调整');
    await view.setProps({ fixed: true });
    expect(view.text()).toBe('详情编辑调整删除');
    expect(view.find('[aria-label="更多操作"]').exists()).toBe(false);
    view.unmount();
  });
});

it('“全部”选项去掉所属和归属，保留业务限定词', async () => {
  const { allQueryLabel, queryOptions } = await import('../crud-query-items');
  expect(allQueryLabel('所属组织')).toBe('全部组织');
  expect(queryOptions('归属租户', [], true)[0]?.label).toBe('全部租户');
  expect(allQueryLabel('上级部门')).toBe('全部上级部门');
});

it('仅普通单元格可打开详情，交互控件和操作区不触发', async () => {
  const { isDetailRowClick } = await import('../crud-list-presentation');
  const root = document.createElement('div');
  root.innerHTML =
    '<span>文本</span><a></a><button></button><label></label><input><div data-no-row-detail><i></i></div><div role="switch"></div>';
  root.addEventListener('click', (e) =>
    expect(isDetailRowClick(e)).toBe(e.target === root.firstChild),
  );
  root
    .querySelectorAll('span,a,button,label,input,i,[role]')
    .forEach((el) =>
      el.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    );
});
