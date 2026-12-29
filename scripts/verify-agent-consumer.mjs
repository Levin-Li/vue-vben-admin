// 独立消费测试。业务模板不导入助手模块，浏览器测试驱动单独运行。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import vue from '@vitejs/plugin-vue';
import { build, createServer, preview } from 'vite';

const archive = resolve(process.argv[2]);
const root = mkdtempSync(
  resolve(
    import.meta.dirname,
    '../packages/business/admin-framework/.consumer-',
  ),
);
const child = join(root, 'node_modules/@levin/admin-framework');
let browser;
try {
  mkdirSync(child, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '--strip-components=1', '-C', child]);
  assert.equal(
    JSON.parse(readFileSync(join(child, 'package.json'), 'utf8')).name,
    '@levin/admin-framework',
  );
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  writeFileSync(
    join(root, 'index.html'),
    '<div id="app"></div><script type="module" src="/main.js"></script>',
  );
  writeFileSync(
    join(root, 'main.js'),
    "import {createApp} from 'vue';import View from './View.vue';createApp(View).mount('#app');",
  );
  writeFileSync(
    join(root, 'View.vue'),
    `<script setup>
import {ref} from 'vue';
const name=ref(''),unit=ref('米'),result=ref('未查询');
</script>
<template><main>
<form><label>站点<input v-model="name" maxlength="20" required></label>
<label>单位<select v-model="unit"><option>米</option><option>厘米</option></select></label>
<input type="password" aria-label="机密信息">
<button type="button" title="仅查看匹配记录" aria-controls="out" @click="result=name+unit">查看</button>
<button type="button" disabled>禁用操作</button>
</form>
<section id="out" role="status" aria-label="站点结果">{{result}}</section>
</main></template>`,
  );
  writeFileSync(
    join(root, 'probe.js'),
    `
import {executionGoal} from '@levin/admin-framework/framework-commons/app/ai-agent/mission';
import {operationTools} from '@levin/admin-framework/framework-commons/app/ai-agent/operation-tools';
import {createTaskAuthorization} from '@levin/admin-framework/framework-commons/app/ai-agent/authorization';
import {registerBusinessButtons} from '@levin/admin-framework/framework-commons/shared/business-action';
const nav={path:'/sample',viewKey:'v1',menus:[{path:'/sample',name:'监测'}],captureSessionGuard:()=>async()=>{},scope:()=>scope};
let scope='user';
const close=registerBusinessButtons(()=>nav.path);
const tools=operationTools({goal:executionGoal('查看读数',()=>{}),navigate:()=>nav,redact:s=>s,signal:()=>undefined,checkpoint:async()=>true,trace:()=>{},stop:()=>{},authorization:createTaskAuthorization({request:'按站点查看读数',scope:nav.scope,global:()=>true,signal:new AbortController().signal})});
const invoke=async(name,args)=>{const raw=await tools.find(x=>x.name===name).invoke({},JSON.stringify(args));try{return JSON.parse(raw)}catch{return raw}};
export async function run(){
 const first=await invoke('observe',{});
 const detail=await invoke('observe',{target:'查看'});
 const batch=await invoke('execute',{actions:[{target:first.actions[0].id,value:'北站'},{target:'单位',value:'厘米'}]});
 const view=await invoke('observe',{});
 const action=await invoke('execute',{target:'@查看',since:view.revision});
 const now=await invoke('observe',{});
 const revoked=await (async()=>{scope='changed';return invoke('execute',{target:'站点',value:'拒绝'})})();
 close();
 return {first,detail,batch,action,now,revoked,viewRevision:view.revision};
}`,
  );
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const config = {
    root,
    configFile: false,
    plugins: [vue()],
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 18769, strictPort: false, hmr: false },
    preview: { host: '127.0.0.1', port: 18769, strictPort: false },
  };
  for (const mode of ['dev', 'production']) {
    let url = '/probe.js',
      server;
    if (mode === 'production') {
      const bundle = await build({
        ...config,
        plugins: [vue()],
        resolve: {conditions: ['module','browser','production']},
        build: {
          target: 'esnext',
          rollupOptions: {
            input: {
              main: join(root, 'index.html'),
              probe: join(root, 'probe.js'),
            },
            preserveEntrySignatures: 'strict',
          },
        },
      });
      const ids=bundle.output.flatMap(chunk=>Object.keys(chunk.modules??{}));
      assert(ids.some(id=>id.startsWith(child)&&id.endsWith('/dist/framework-commons/app/ai-agent/operation-tools.mjs')), '生产构建必须消费打包后的 dist');
      assert(!ids.some(id=>id.startsWith(child+'/src/')), '禁止生产路径加载源码');
      url =
        '/' +
        bundle.output.find((o) => o.isEntry && o.name === 'probe').fileName;
      server = await preview({ ...config, plugins: [vue()] });
    } else {
      server = await createServer(config);
      await server.listen();
    }
    const page = await browser.newPage();
    try {
      const base = server.resolvedUrls.local[0];
      await page.route('**/*', (r) =>
        new URL(r.request().url()).origin === new URL(base).origin
          ? r.continue()
          : r.abort(),
      );
      page.on('pageerror', (e) => console.error(e.message.slice(0, 180)));
      await page.goto(base);
      await page.locator('main input').first().waitFor({ timeout: 12000 });
      const report = await page.evaluate(
        async (path) => (await import(path)).run(),
        url,
      );
      const { first, detail, batch, action, now, revoked,viewRevision } = report;
      assert.deepEqual(
        first.actions.map((a) => a.label),
        ['站点', '单位', '查看'],
      );
      assert.equal(first.actions[0].required, true);
      assert.equal(first.actions[0].maxLength, 20);
      assert.deepEqual(detail.detail.formFields, ['站点', '单位']);
      assert.equal(detail.detail.resultRegion, '站点结果');
      assert.equal(detail.detail.confirmation, true);
      assert.equal(detail.detail.guidance, '仅查看匹配记录');
      assert.equal(action.effect,'view');
      assert.equal(action.page.baseRevision,viewRevision);
      assert.equal(batch.done, 2);
      assert.equal(await page.locator('#out').innerText(), '北站厘米');
      assert.match(JSON.stringify(now), /北站厘米/);
      assert.match(revoked, /变化|失效/);
      assert.equal(await page.locator('input').first().inputValue(), '北站');
      console.log(
        mode,
        JSON.stringify({
          controls: first.actions.length,
          batch: batch.done,
          fullBytes: Buffer.byteLength(JSON.stringify(now)),
          resultBytes: Buffer.byteLength(JSON.stringify(action.page)),
          effect: action.effect,
        }),
      );
    } finally {
      await page.close();
      await server.close();
    }
  }
} finally {
  await browser?.close();
  rmSync(root, { recursive: true, force: true });
}
