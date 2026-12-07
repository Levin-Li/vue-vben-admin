import { describe, expect, it } from 'vitest';

import { CRUD, ResAuthorize, Service } from '../../api-authorize';
import { buildAdminPageOperations } from '../../page-operation-metadata';
import {
  buildApiMethodPermissions,
  buildCrudOperationPermissions,
  resolvePermissionType,
} from '../crud-permissions';

@Service({
  basePath: '/Demo',
  controllerClass: 'com.levin.oak.base.controller.BizDemoController',
  description: 'Demo管理',
  title: 'Demo',
  type: '专家数据-Demo',
})
class DemoService {
  @ResAuthorize({ onlyRequireAuthenticated: true })
  authenticated() {}

  @ResAuthorize({})
  empty() {}

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据',
    res: '结算单',
    action: '查看结算资料',
  })
  financialDetails() {}

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-',
    action: '查询列表',
  })
  list() {}

  @ResAuthorize({ ignored: true, action: '公开访问' })
  publicAction() {}

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-Demo',
    action: '查看详情',
  })
  retrieve() {}

  @ResAuthorize({ anyRoles: ['R_ADMIN'] })
  roleOnly() {}

  undecorated() {}

  @CRUD.Op()
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-',
    action: '更新',
  })
  update() {}
}

const demoService = new DemoService();

describe('crud permission metadata', () => {
  it('财务独立权限使用无尾横线的类型，保留显式资源段', () => {
    expect(buildApiMethodPermissions(demoService, 'financialDetails')).toEqual([
      'com.levin.oak.base:业务数据:结算单:查看结算资料',
    ]);
  });
  it('appends Service.title as @Tag.name when ResAuthorize.type ends with dash', () => {
    expect(buildApiMethodPermissions(demoService, 'list')).toContain(
      'com.levin.oak.base:专家数据-Demo::查询列表',
    );
  });

  it('keeps complete ResAuthorize.type unchanged', () => {
    expect(buildApiMethodPermissions(demoService, 'retrieve')).toContain(
      'com.levin.oak.base:专家数据-Demo::查看详情',
    );
  });

  it('uses API method ResAuthorize metadata for built-in CRUD operations', () => {
    expect(
      buildCrudOperationPermissions(
        {
          apiBase: '/WrongPageName',
          apiService: demoService,
          fields: [],
          title: '错误页面标题',
        },
        'list',
      ),
    ).toContain('com.levin.oak.base:专家数据-Demo::查询列表');
  });

  it('falls back to Service.type when method type is empty', () => {
    expect(
      resolvePermissionType('', {
        title: 'Demo',
        type: '专家数据-Demo',
      }),
    ).toBe('专家数据-Demo');
  });
});

describe('资源权限不混入接口路径', () => {
  it('页面上传和CRUD使用相同的显式资源表达式', () => {
    expect(buildApiMethodPermissions(demoService, 'retrieve')).toEqual([
      'com.levin.oak.base:专家数据-Demo::查看详情',
    ]);
    expect(
      buildAdminPageOperations(demoService)[0]?.requireAuthorizations,
    ).toEqual(['com.levin.oak.base:专家数据-Demo::更新']);
  });

  it.each([
    'missing',
    'undecorated',
    'empty',
    'roleOnly',
    'authenticated',
    'publicAction',
  ])('%s不生成猜测权限', (method) => {
    expect(buildApiMethodPermissions(demoService, method)).toEqual([]);
  });

  it('缺少API权限声明时不从页面名称或配置补出资源', () => {
    expect(
      buildCrudOperationPermissions(
        {
          apiBase: '/Demo',
          title: 'Demo管理',
          fields: [],
          permissionDomain: 'domain',
          permissionResourceName: 'Demo',
        },
        'delete',
      ),
    ).toEqual([]);
    expect(buildApiMethodPermissions(null, 'delete')).toEqual([]);
  });
});

@Service({ domain: 'default-domain', type: '默认类型', title: '标题' })
class DefaultPermissionService {
  @CRUD.Op()
  @ResAuthorize({ action: '查询' })
  list() {}

  @ResAuthorize({ domain: 'other-domain', action: '修改' })
  update() {}

  @ResAuthorize({ type: '其他类型', action: '查看' })
  retrieve() {}

  @ResAuthorize({ domain: '', type: '', action: '空值' })
  explicitEmpty() {}

  @ResAuthorize({ domain: undefined, type: '  ', action: '空白' })
  explicitBlank() {}

  @ResAuthorize({ domain: '  ', action: '无效域' })
  whitespaceDomain() {}

  @ResAuthorize({ type: '前缀-', action: '新增' })
  create() {}

  @ResAuthorize({ onlyRequireAuthenticated: true, action: '登录' })
  authenticatedAction() {}

  @ResAuthorize({ ignored: true, action: '忽略' })
  ignoredAction() {}

  @ResAuthorize({ anyRoles: ['ROLE'] })
  roleOnly() {}

  @ResAuthorize({})
  empty() {}

  undecorated() {}
}

describe('service permission defaults', () => {
  const service = new DefaultPermissionService();
  it.each([
    ['list', 'default-domain:默认类型::查询'],
    ['update', 'other-domain:默认类型::修改'],
    ['retrieve', 'default-domain:其他类型::查看'],
    ['explicitEmpty', 'default-domain:默认类型::空值'],
    ['explicitBlank', 'default-domain:标题::空白'],
    ['create', 'default-domain:前缀-标题::新增'],
  ])('%s resolves each field independently', (method, expected) => {
    expect(buildApiMethodPermissions(service, method)).toEqual([expected]);
  });
  it.each([
    'authenticatedAction',
    'ignoredAction',
    'roleOnly',
    'empty',
    'undecorated',
  ])('%s does not invent a button permission', (method) =>
    expect(buildApiMethodPermissions(service, method)).toEqual([]),
  );
  it('rejects whitespace-only domain instead of inheriting or matching an empty domain', () => {
    expect(() =>
      buildApiMethodPermissions(service, 'whitespaceDomain'),
    ).toThrow();
  });
  it('uses the same defaults for page operations', () => {
    expect(buildAdminPageOperations(service)[0]?.requireAuthorizations).toEqual(
      ['default-domain:默认类型::查询'],
    );
  });
});

@Service({ domain: 'default-domain', type: '默认类型' })
class MissingControllerTitleService {
  @ResAuthorize({ type: ' ', action: '查询' })
  list() {}
}

it('rejects a blank type without a known controller tag', () => {
  expect(() =>
    buildApiMethodPermissions(new MissingControllerTitleService(), 'list'),
  ).toThrow();
});

@Service({ domain: 'domain', type: ' ', title: '标签' })
class BlankServiceType {
  @ResAuthorize({ action: '查询' })
  list() {}
}

@Service({ domain: 'domain', type: '前缀-', title: '标签' })
class PrefixServiceType {
  @ResAuthorize({ type: '', action: '查询' })
  list() {}
}

it('resolves inherited whitespace and prefix types using the controller tag', () => {
  expect(buildApiMethodPermissions(new BlankServiceType(), 'list')).toEqual([
    'domain:标签::查询',
  ]);
  expect(buildApiMethodPermissions(new PrefixServiceType(), 'list')).toEqual([
    'domain:前缀-标签::查询',
  ]);
});
