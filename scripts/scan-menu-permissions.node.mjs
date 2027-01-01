import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import test from 'node:test';
import { scan } from './scan-menu-permissions.mjs';

test('跨模块选择器、间接函数与操作归属，条件及未知请求不自动补权', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'menu-scan-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const module =
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base';
  const src = 'packages/business/admin-framework/src/framework-commons';
  function write(file, code) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, code);
  }
  write(
    module + '/api/test-service.ts',
    `
 @Service({basePath:'/Example'})
 class ExampleService {
   @ResAuthorize({action:'查询列表'}) list(){return this.get('list')}
   @ResAuthorize({action:'查询激活'}) active(){return this.get('active')}
   @ResAuthorize({action:'查询新增候选'}) newOnly(){return this.get('newOnly')}
   @ResAuthorize({action:'查询候选'}) options(){return this.get('options')}
   @ResAuthorize({action:'删除'}) delete(){}
   @ResAuthorize({action:'查询字典'}) dict(){}
   @ResAuthorize({action:'查询登录',onlyRequireAuthenticated:true}) authenticated(){}
   @ResAuthorize({action:'查询专用'}) privateRead(){}
   @ResAuthorize({action:'查询条件'}) conditional(){}
 }
 export const exampleService=new ExampleService();
 `,
  );
  write(
    module + '/views/example/index.vue',
    `<script setup lang="ts">
   import Selector from '@levin/admin-framework/framework-commons/shared/selector.vue';
   import { exampleService as svc } from '../../api/test-service';
   import { lookup } from './lookup';
   import {spec} from "./unusual";
   const cfg=spec;
   onActivated(()=>svc.active());
   onMounted(()=>{svc.authenticated();svc.delete();if(flag)svc.conditional()});
   </script><template><Selector :load-org-tree="lookup"/></template>`,
  );
  write(
    src + '/shared/selector.vue',
    `<script setup lang="ts">
   import Child from './child.vue';
 </script><template><Child /></template>`,
  );
  write(
    src + '/shared/child.vue',
    `<script setup lang="ts">
   import { exampleService as api } from '../../../../oak-base-admin/src/modules/com_levin_oak_base/api/test-service';
   onMounted(()=>api.dict());
 </script><template><span /></template>`,
  );
  write(
    module + '/views/example/lookup.ts',
    `import {exampleService} from '../../api/test-service';
 export function lookup(){return exampleService.options()}`,
  );
  write(
    module + '/views/example/config.ts',
    `import {exampleService} from '../../api/test-service';
 const config={apiService:exampleService,fields:[
 {key:'newOnly',formEdit:false,loadOptions:()=>exampleService.newOnly()},
 {key:'test',loadOptions:()=>exampleService.privateRead()},
 {key:'test2',search:true,loadOptions:()=>exampleService.options()},
 {key:'test3',search:true,loadOptions:()=>moduleFetchOptions(dynamicUrl)}
 ]};`,
  );
  write(
    module + '/views/example/unusual.ts',
    `
    import {exampleService as svc} from '../../api/test-service';
    const alias=svc;
    const address='/Example/options';
    export const spec={apiService:alias,fields:[
      {key:'added',formCreate:false,loadOptions:alias.active},
      {key:'parameter',search:true,loadOptions:()=>moduleFetchOptions(address)},
      {key:'maybe',visible:()=>flag,loadOptions:()=>alias.conditional()}
    ]};
  `,
  );
  const { pages, audit } = scan(root);
  const key = 'modules/com_levin_oak_base/views/example/index.vue';
  assert.deepEqual(pages[key], {
    basic: [
      '/Example/active',
      '/Example/dict',
      '/Example/list',
      '/Example/options',
    ],
    create: ['/Example/newOnly', '/Example/privateRead'],
    update: ['/Example/active', '/Example/privateRead'],
  });
  assert.ok(audit[key].review.every((text) => /\.\w+:\d+ /.test(text)));
  assert.ok(
    audit[key].review.some(
      (text) => text.includes('unusual.ts:8') && text.includes('conditional'),
    ),
  );
  assert.ok(
    audit[key].evidence.some(
      (text) =>
        text.includes('unusual.ts:7') && text.includes('/Example/options'),
    ),
  );
  assert.ok(
    audit[key].evidence.some((text) =>
      text.includes('create · /Example/newOnly'),
    ),
  );
  assert.deepEqual(audit[key].authenticatedOnly, ['/Example/authenticated']);
  assert.ok(audit[key].review.some((x) => x.includes('动态选项地址')));
  assert.ok(audit[key].review.some((x) => x.includes('conditional')));
  assert.ok(audit[key].review.some((x) => x.includes('delete')));
});

test('非 index 路由自动发现，缺少已知接口声明必须失败', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'menu-binding-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const mod = join(
    root,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
  );
  mkdirSync(join(mod, 'views'), { recursive: true });
  mkdirSync(join(mod, 'api'));
  writeFileSync(
    join(mod, 'admin-crud.ts'),
    "const view=()=>import('./views/New.vue')",
  );
  writeFileSync(
    join(mod, 'views/New.vue'),
    `<script setup lang="ts">
 import {svc} from '../api/new-service';
 const opts={apiService:svc};
 </script>`,
  );
  writeFileSync(
    join(mod, 'api/data-attr-contract.json'),
    JSON.stringify({
      policies: [
        {
          operation: 'test::查询列表',
          pathPatterns: ['/com.levin.oak.base/V1/api/New/list'],
          groups: [],
          methods: ['GET'],
        },
      ],
    }),
  );
  const writeService = (auth) =>
    writeFileSync(
      join(mod, 'api/new-service.ts'),
      `
 @Service({basePath:'/New'}) class NewService {
 ${auth} list(){return this.get('list')}
 }
 export const svc=new NewService()`,
    );
  writeService('');
  assert.throws(() => scan(root), /New.vue:3 .*ResAuthorize/);
  writeService("@ResAuthorize({action:'查询列表'})");
  const row = scan(root).audit['modules/com_levin_oak_base/views/New.vue'];
  assert.deepEqual(row.dependencies.basic, ['/New/list']);
  assert.equal(row.contracts['/New/list'].operation, 'test::查询列表');
});

test('报表分区独立索引，冲突时不得选取任一操作', async (t) => {
  const { indexPolicies } = await import('./menu-permission-diagnostics.mjs');
  const root = mkdtempSync(join(tmpdir(), 'reports-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'api'));
  const write = (name, operation) =>
    writeFileSync(
      join(root, 'api', name + 'data-attr-contract.json'),
      JSON.stringify({
        policies: [
          {
            operation,
            pathPatterns: ['/com.levin.oak.base/V1/api/Example/list'],
            groups: [],
            methods: ['GET'],
          },
        ],
      }),
    );
  write('report-', 'report::查询');
  assert.equal(indexPolicies(root)('/Example/list').operation, 'report::查询');
  write('', 'other::查询');
  assert.equal(indexPolicies(root)('/Example/list'), undefined);
});

test('公共选择器尊重实例回调，平台下拉与租户联动不扩大默认权限', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'menu-selectors-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const mod = join(
    root,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
  );
  mkdirSync(join(mod, 'api'), { recursive: true });
  const write = (name, body) => {
    mkdirSync(join(mod, 'views', name), { recursive: true });
    writeFileSync(
      join(mod, 'views', name, 'index.vue'),
      `<script setup lang="ts">
    import {UserOrgSelector as Pick} from '@levin/admin-framework';
    const ownUsers=async()=>[];
    const orgs=async()=>[];
    </script><template>${body}</template>`,
    );
  };
  const routes = [
    '/User/list',
    '/Tenant/list',
    '/Candidate/accounts',
    '/Candidate/partners',
  ];
  writeFileSync(
    join(mod, 'api/data-attr-contract.json'),
    JSON.stringify({
      policies: routes.map((r) => ({
        operation: 'test::查询' + r,
        pathPatterns: ['/com.levin.oak.base/V1/api' + r],
        groups: [],
        methods: ['GET', 'POST'],
      })),
    }),
  );
  writeFileSync(
    join(mod, 'api/tenant-service.ts'),
    `
  @Service({basePath:'/Tenant'}) class TenantService{
    @ResAuthorize({action:'查询租户'}) list(){return this.get('list')}
  }`,
  );
  write('custom', '<Pick :load-users="ownUsers" :load-org-tree="orgs"/>');
  write('standard', '<Pick :load-org-tree="orgs"/>');
  write('org', '<Pick :load-org-tree="orgs" :selectable-types="[\'org\']"/>');
  writeFileSync(
    join(mod, 'views/custom/config.ts'),
    [
      'const tenants=buildModuleOptionsLoader("/Tenant/list");',
      'function link(kind){return requestClient.post(`\${OAK_BASE_API_MODULE}/Candidate/\${kind}`)}',
      'const fields=[{key:"tenantId",search:true,visibleForPlatformUser:true,loadOptions:tenants},{key:"related",tenantLoadOptions:()=>link(flag?"accounts":"partners")}]',
    ].join('\n'),
  );
  const { audit } = scan(root);
  const page = (k) =>
    audit['modules/com_levin_oak_base/views/' + k + '/index.vue'];
  assert.deepEqual(
    page('custom')
      .conditional.map((x) => x.endpoint)
      .sort(),
    routes.slice(1).sort(),
  );
  assert.deepEqual(page('custom').dependencies, {});
  assert.deepEqual(page('org').conditional, []);
  assert.deepEqual(
    page('standard').conditional.map((x) => x.endpoint),
    ['/User/list'],
  );
});

test('新增 CRUD 通过模板、回显、联动和子组件定位操作，共用函数及未绑定调用保留证据', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'op-trace-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(
    root,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
  );
  mkdirSync(join(dir, 'views/sample'), { recursive: true });
  mkdirSync(join(dir, 'api'));
  const write = (name, body) => writeFileSync(join(dir, name), body);
  write(
    'api/sample-service.ts',
    `@Service({basePath:'/Sample'}) class Sample {
    ${['list', 'options', 'shared', 'unused', 'detail', 'linked', 'panel', 'notify'].map((method) => "@ResAuthorize({action:'查询" + method + "'}) " + method + "(){return this.get('" + method + "')}").join('\n')}
    @ResAuthorize({action:'删除'}) remove(){return this.post('remove')}
  }
  export const api=new Sample()`,
  );
  write(
    'views/sample/panel.vue',
    `<script setup lang="ts">
  import {api} from '../../api/sample-service';
  watch(()=>props.open,()=>{api.panel()});
  </script><template><div/></template>`,
  );
  write(
    'views/sample/index.vue',
    `<script setup lang="ts">
  import {api} from '../../api/sample-service';
  import Panel from './panel.vue';
  const cfg={apiService:api};
  function lookup(){api.options()}
  function joint(){api.shared()}
  function run(){lookup();joint()}
  function alternate(){joint()}
  function unused(){api.unused()}
  function openDetail(){api.detail()}
  function sync(){api.linked()}
  function notify(){api.notify()}
  onMounted(()=>{api.remove()})
  </script><template>
    <button @click="run()">查询</button>
    <button @click="alternate">其他</button>
    <button @click="api.notify()">直接调用</button>
    <CrudPage :config="cfg" @retrieve="openDetail">
      <template #form-field-code><Select @change="sync"/></template>
    </CrudPage>
    <Panel :load-extra="notify" />
  </template>`,
  );
  const row =
    scan(root).audit['modules/com_levin_oak_base/views/sample/index.vue'];
  for (const ref of ['options', 'panel', 'linked', 'detail'])
    assert.ok(
      row.triggers.some((item) => item.ref === '/Sample/' + ref),
      ref,
    );
  assert.ok(
    row.triggers.some(
      (item) => item.ref === '/Sample/notify' && item.type === '模板直接调用',
    ),
  );
  assert.ok(
    row.triggers
      .find((item) => item.ref === '/Sample/options')
      .chain.includes('lookup'),
  );
  assert.ok(
    row.unresolved.some(
      (item) => item.ref === '/Sample/shared' && item.paths.length === 2,
    ),
  );
  assert.ok(row.review.some((text) => text.includes('/Sample/unused')));
  assert.ok(row.review.some((text) => text.includes('remove')));
  assert.ok(!row.dependencies.basic.includes('/Sample/linked'));
});

test('共享请求按真实服务契约区分条件读取、完成后刷新和副作用，不需要页面权限配置', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'shared-usage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const mod = join(
    root,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
  );
  mkdirSync(join(mod, 'views/example'), { recursive: true });
  mkdirSync(join(mod, 'api'));
  const key = 'modules/com_levin_oak_base/views/example/index.vue';
  writeFileSync(
    join(mod, 'views/example/index.vue'),
    `<script setup lang="ts">
 import {api} from '../../api/example-service';
 function fetchData(){api.detail();api.sync()}
 function inspect(){fetchData()}
 function done(){fetchData()}
 </script><template><button @click="inspect"/><Dialog @completed="done"/></template>`,
  );
  const service = (tag) =>
    writeFileSync(
      join(mod, 'api/example-service.ts'),
      `
 @Service({basePath:'/Example'}) class Example {
 @ResAuthorize({domain:'app',type:'Demo',action:'查看详情'}) detail(){return this.get('detail')}
 ${tag}
 @ResAuthorize({domain:'app',type:'Demo',action:'更新'}) sync(){return this.post('sync')}
 }
 export const api=new Example();
 `,
    );
  const contract = (action = '更新') =>
    writeFileSync(
      join(mod, 'api/data-attr-contract.json'),
      JSON.stringify({
        policies: [
          ['detail', 'GET', '查看详情'],
          ['sync', 'POST', action],
        ].map(([ref, method, a]) => ({
          pathPatterns: ['/com.levin.oak.base/V1/api/Example/' + ref],
          operation: 'app:Demo::' + a,
          methods: [method],
          groups: [],
        })),
      }),
    );
  contract();
  service('/** @permissionUsage effect */');
  const page = scan(root).audit[key];
  assert.deepEqual(page.dependencies, {});
  assert.deepEqual(
    page.unresolved
      .find((x) => x.ref === '/Example/detail')
      .paths.map((p) => p.usage)
      .sort(),
    ['读取候选', '刷新候选'].sort(),
  );
  assert.equal(
    page.unresolved.find((x) => x.ref === '/Example/sync').usage,
    '副作用',
  );
  assert.equal(page.shared.length, 0);
  assert.equal(page.unresolved.length, 2);
  service('/** @permissionUsage bad */');
  assert.throws(() => scan(root), /permissionUsage/);
  service('/** @permissionUsage effect */');
  contract('查询');
  assert.throws(() => scan(root), /契约/);
});

test('按契约确认的自定义读取动作可追踪到组件回调，不因此扩大菜单权限', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'menu-reader-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const mod = join(
    root,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
  );
  mkdirSync(join(mod, 'views/example'), { recursive: true });
  mkdirSync(join(mod, 'api'));
  const key = 'modules/com_levin_oak_base/views/example/index.vue';
  writeFileSync(
    join(mod, 'views/example/index.vue'),
    `<script setup lang="ts">
    import {api} from '../../api/example-service';
    const reader = computed(() => {
      return { read: () => api.slice() };
    });
    </script><template><ResultTable :reader="reader"/></template>`,
  );
  writeFileSync(
    join(mod, 'api/data-attr-contract.json'),
    JSON.stringify({
      policies: [{
        pathPatterns: ['/com.levin.oak.base/V1/api/Example/slice'],
        operation: 'app:Demo::预览',
        methods: ['POST'],
        groups: [],
      }],
    }),
  );
  const service = (tag, action = '预览') =>
    writeFileSync(
      join(mod, 'api/example-service.ts'),
      `@Service({basePath:'/Example'}) class Example {
        ${tag}
        @ResAuthorize({domain:'app',type:'Demo',action:'${action}'})
        slice(){ return this.post('slice'); }
      }
      export const api=new Example();`,
    );
  service('');
  const unknown = scan(root).audit[key];
  assert.deepEqual(unknown.dependencies, {});
  assert.equal(unknown.triggers.length, 0);
  service('/** @permissionUsage read */');
  const known = scan(root).audit[key];
  assert.deepEqual(known.dependencies, {});
  assert.equal(known.triggers.length, 1, JSON.stringify(known));
  assert.equal(known.triggers[0].ref, '/Example/slice');
  assert.match(known.triggers[0].action, /:reader/);
  service('/** @permissionUsage read */', '另一个动作');
  assert.throws(() => scan(root), /契约/);
});
