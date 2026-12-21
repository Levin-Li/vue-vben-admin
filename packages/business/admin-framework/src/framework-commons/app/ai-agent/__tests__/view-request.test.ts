import { expect, it } from 'vitest';
import { viewRequest } from '../view-request';
it('只接受用户明确要求的原子界面操作', () => {
  expect(viewRequest('请帮我切换到「数据库」页签。')).toEqual({
    kind: 'tab',
    label: '数据库',
  });
  expect(viewRequest('展开更多条件')).toEqual({
    kind: 'expand',
    label: '更多条件',
  });
  expect(viewRequest('收起高级设置')).toEqual({
    kind: 'collapse',
    label: '高级设置',
  });
  for (const task of [
    '打开用户管理',
    '查询客户',
    '编辑用户',
    '点击保存',
    '切换到数据库并删除',
    '切换到密码页签',
    '不要展开详情',
    '展开用户，再发送邮件',
    '展开',
    '切换到#admin',
  ])
    expect(viewRequest(task)).toBeUndefined();
});
