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
 {key:'test',loadOptions:()=>exampleService.privateRead()},
 {key:'test2',search:true,loadOptions:()=>exampleService.options()},
 {key:'test3',search:true,loadOptions:()=>moduleFetchOptions(dynamicUrl)}
 ]};`,
  );
  const { pages, audit } = scan(root);
  const key = 'modules/com_levin_oak_base/views/example/index.vue';
  assert.deepEqual(pages[key], {
    basic: ['/Example/dict', '/Example/list', '/Example/options'],
    create: ['/Example/privateRead'],
    update: ['/Example/privateRead'],
  });
  assert.deepEqual(audit[key].authenticatedOnly, ['/Example/authenticated']);
  assert.ok(audit[key].review.some((x) => x.includes('动态选项地址')));
  assert.ok(audit[key].review.some((x) => x.includes('conditional')));
  assert.ok(audit[key].review.some((x) => x.includes('delete')));
});
