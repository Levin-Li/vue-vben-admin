import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrgActions from './org-actions.vue';
import { takeMemberFilter } from './member-navigation';

const access = vi.hoisted(() => ({ canCall: vi.fn(), push: vi.fn() }));
vi.mock('@levin/admin-framework/framework-commons/permission', () => ({
  usePermission: () => access,
}));
vi.mock('../../api/user-service', () => ({ userService: {} }));
vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: access.push,
    currentRoute: { value: { path: '/clob/V1/MemberManagement' } },
  }),
}));

describe('组织行操作', () => {
  const record = { id: 'dev', tenantId: 'tenant', name: '研发' };
  function actions() {
    const wrapper = mount(OrgActions, { props: { record, canCreate: true } });
    const buttons = wrapper.findAll('button');
    const click = (label: string) =>
      buttons
        .find((b) => b.text().replaceAll(' ', '') === label)!
        .trigger('click');
    return { wrapper, buttons, click };
  }
  beforeEach(() => {
    vi.clearAllMocks();
    access.canCall.mockReturnValue(true);
    takeMemberFilter();
  });
  it('添加成员和新建下级带入实际点击的组织', async () => {
    const { click, wrapper } = actions();
    await click('添加成员');
    expect(wrapper.emitted('add')).toEqual([[record]]);
    await click('新建下级');
    expect(wrapper.emitted('child')).toEqual([[record]]);
  });
  it('没有创建权限或无法核对租户时不提供越权入口', () => {
    const wrapper = mount(OrgActions, { props: { record, canCreate: false } });
    expect(wrapper.text()).not.toContain('新建下级');
    expect(
      mount(OrgActions, {
        props: { record: { id: 'x' }, canCreate: true },
      }).text(),
    ).toBe('');
  });
  it('查看成员导航只消费一次，取消导航不留下筛选', async () => {
    await actions().click('查看成员');
    expect(access.push).toHaveBeenCalledWith('/clob/V1/MemberManagement');
    expect(takeMemberFilter()).toMatchObject(record);
    expect(takeMemberFilter()).toBeUndefined();
    access.push.mockResolvedValueOnce(new Error('cancelled'));
    await actions().click('查看成员');
    expect(takeMemberFilter()).toBeUndefined();
  });
  it('无用户授权时隐藏两个成员入口', () => {
    access.canCall.mockReturnValue(false);
    expect(actions().wrapper.text()).not.toContain('成员');
  });
});
