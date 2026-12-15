import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import Picker from '../report-object-picker.vue';

const service = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), delete: vi.fn() }));
vi.mock('../../../api/user-personal-setting-service', () => ({ userPersonalSettingService: service }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo: { id: 'a', tenantId: 't' } }) }));
describe('个人业务对象', () => {
  it('仅手动添加、允许取消、拼音和实体检索，失权后不显示', async () => {
    const sources = [{ id: 'users', title: '用户', entityName: 'User', fields: [{ id: 'name', title: '姓名', type: 'STRING' as const }] }];
    service.list.mockResolvedValue({ items: [], totals: 0 });
    service.create.mockResolvedValue('setting');
    const w = mount(Picker, { props: { sources, value: '' } });
    await flushPromises();
    await w.get('[data-favorites]').trigger('click');
    expect(w.text()).toContain('还没有常用');
    await w.get('[data-all]').trigger('click');
    for (const term of ['yh', '用户', 'User', 'yonghu']) {
      await w.get('input').setValue(term);
      expect(w.get('[data-object]').text()).toContain('用户');
    }
    await w.get('[data-star]').trigger('click');
    await flushPromises();
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'a', code: 'report.object.users' }));
    await w.get('[data-favorites]').trigger('click');
    await w.setProps({ sources: [] });
    expect(w.find('[data-object]').exists()).toBe(false);
    await w.setProps({ sources });
    await w.get('[data-star]').trigger('click');
    await flushPromises();
    expect(service.delete).toHaveBeenCalledWith(expect.objectContaining({ id: 'setting', ownerId: 'a' }));
    expect(w.find('[data-object]').exists()).toBe(false);
  });
});
