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

it('按拼音定位关联字段，搜索不修改原选择',async()=>{
  const {default:Chart}=await import('../report-chart-data.vue');
  const {emptyQuickChart}=await import('../report-quick-chart');
  const modelValue=emptyQuickChart('users');
  const w=mount(Chart,{props:{type:'TABLE',modelValue,catalog:{
    sources:[{id:'users',title:'用户',fields:[{id:'id',title:'编号',type:'STRING'}]},
      {id:'orgs',title:'组织',fields:[{id:'name',title:'部门名称',type:'STRING'}]}],
    relations:[{id:'o',leftSource:'users',rightSource:'orgs',leftField:'id',rightField:'id',multipliesLeft:false}],
  }},global:{stubs:{ReportObjectPicker:true,Select:true,Input:true}}});
  const search=w.get('[aria-label="搜索字段和关联对象"]');
  await search.setValue('bmmc');
  expect(w.get('fieldset').text()).toContain('部门名称');
  expect(w.findAll('fieldset .cursor-grab').map(el=>el.text().trim())).toHaveLength(1);
  await w.get('fieldset .cursor-grab').trigger('dragstart');
  await w.get('[data-field-target="metric"]').trigger('drop');
  expect(modelValue.metric).toBe('o/name');
  await search.setValue('');
  expect(w.get('fieldset').text()).not.toContain('部门名称');
  expect(modelValue.columns).toEqual([]);
});
