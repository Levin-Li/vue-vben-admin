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

it('支持常用查询、选择、分页和详情，只取原指令内的参数', () => {
  expect(viewRequest('点击刷新按钮')).toMatchObject({
    kind: 'query',
    label: '刷新',
  });
  expect(viewRequest('查看第2行详情')).toMatchObject({
    kind: 'detail',
    row: 2,
  });
  expect(viewRequest('下一页')).toMatchObject({
    kind: 'page',
    label: '下一页',
  });
  expect(viewRequest('在搜索文档中输入「报表」')).toMatchObject({
    kind: 'input',
    label: '搜索文档',
    value: '报表',
  });
  expect(viewRequest('将按模块筛选选择为「系统基础」')).toMatchObject({
    kind: 'select',
    label: '按模块筛选',
    value: '系统基础',
  });
  expect(viewRequest('展开树节点「总公司」')).toMatchObject({
    kind: 'treeExpand',
    label: '总公司',
  });
  for (const t of [
    '点击提交',
    '点击确定',
    '点击查询并删除',
    '输入密码为「123」',
    '点击全部导出',
    '切换到密钥页签',
    '查看第0行详情',
    '在邮箱中输入「foo」',
  ])
    expect(viewRequest(t)).toBeUndefined();
});
