import { flushPromises, mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import Panel from './approval-arrangements.vue';

const api = vi.hoisted(() => ({ employee: vi.fn(), mine: vi.fn() }));
vi.mock('../../api/workflow-staff-service', () => ({
  workflowStaffService: api,
}));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 'self' } }),
}));

it('本人页面只读，切换员工后不显示迟到的上一人资料', async () => {
  api.mine.mockResolvedValue({ employee: '本人', arrangements: [] });
  const panel = mount(Panel);
  await flushPromises();
  expect(api.mine).toHaveBeenCalledWith();
  expect(api.employee).not.toHaveBeenCalled();
  expect(panel.text()).toContain('本人');
  expect(panel.findAll('button')).toHaveLength(1);
  expect(panel.get('button').text().replaceAll(' ', '')).toBe('刷新');
  let finish!: (value: unknown) => void;
  api.employee.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await panel.setProps({ employeeId: 'first' });
  expect(panel.text()).not.toContain('本人');
  api.employee.mockResolvedValueOnce({ employee: '第二人', arrangements: [] });
  await panel.setProps({ employeeId: 'second' });
  await flushPromises();
  finish({ employee: '第一人', arrangements: [] });
  await flushPromises();
  expect(panel.text()).toContain('第二人');
  expect(panel.text()).not.toContain('第一人');
  panel.unmount();
});
