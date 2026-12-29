import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { chromium } from '@playwright/test';
import vue from '@vitejs/plugin-vue';
import { build, createServer, preview } from 'vite';

// 隔离消费方只加载 tarball 的公开入口。无工作区别名、选项插件或业务标记。
const root = await mkdtemp(resolve('.choice-consumer-'));
const pkg = resolve('packages/business/admin-framework');
let browser;
try {
  const { filename } = JSON.parse(
    execFileSync(
      'pnpm',
      [
        '--config.ignore-scripts=true',
        'pack',
        '--json',
        '--pack-destination',
        root,
      ],
      { cwd: pkg, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    ),
  );
  const dir = join(root, 'node_modules/@levin/admin-framework');
  await mkdir(dir, { recursive: true });
  execFileSync('tar', [
    '-xf',
    resolve(root, filename),
    '-C',
    dir,
    '--strip-components=1',
  ]);
  const manifest = JSON.parse(
    await readFile(join(dir, 'package.json'), 'utf8'),
  );
  assert.equal(
    manifest.exports['./framework-commons/*'].development,
    undefined,
  );
  await writeFile(
    join(root, 'index.html'),
    '<link rel="icon" href="data:,"><div id="app"></div><script type="module" src="/main.js"></script>',
  );
  await writeFile(
    join(root, 'business.js'),
    `
    import { fetchDictOptions, fetchEnumOptions, fetchOptions } from '@levin/admin-framework/framework-commons/api';
    const moduleBase = '/example/V1/api';
    export const fields = [
      { key: 'a', label: '项目阶段', type: 'select', valueType: 'number',
        loadOptions: async () => (await fetchEnumOptions('example.Project$Phase', moduleBase)).filter(x => x.ordinal === 0) },
      { key: 'b', label: '分区', type: 'select',
        loadOptions: () => fetchDictOptions('example.project.zone', moduleBase) },
      { key: 'c', label: '优先级', type: 'select', options: [{label: '高', value: 'H'}] },
      { key: 'd', label: '关联对象', type: 'select', remoteSearch: true,
        loadOptions: () => fetchOptions('/Owner/list') },
    ];
  `,
  );
  await writeFile(
    join(root, 'main.js'),
    `
    import { createApp, h, reactive } from 'vue';
    import { setAdminFrameworkRuntime } from '@levin/admin-framework/framework-commons/runtime';
    import { getListBeautifyColumnType, isListBeautifyCellEligible } from '@levin/admin-framework/framework-commons/shared/list-beautify';
    import { normalizeCrudChoiceOptions } from '@levin/admin-framework/framework-commons/shared/crud-choice-value';
    import Cell from '@levin/admin-framework/framework-commons/shared/list-beautify-cell.vue';
    import { fields } from './business.js';
    let requests = 0;
    setAdminFrameworkRuntime({ requestClient: { async get(path) {
      requests++;
      if (path === '/example/V1/api/enums/example.Project%24Phase')
        return {options:[{value:'Init', ordinal:0, label:'准备（初始阶段）'}]};
      if (path === '/example/V1/api/Dict/retrieveByCode')
        return {status:200, data:{data:{itemList:[{code:'E', name:'东区'}]}}};
      if (path === '/Owner/list') return [{id:'u', name:'关联甲'}];
      throw Error('unexpected path ' + path);
    }}});
    async function run() {
      const cells = [];
      for (const field of fields) {
        const raw = field.options ?? await field.loadOptions();
        if (field.loadOptions?.optionSource) throw Error('unexpected loader annotation');
        const options = reactive(normalizeCrudChoiceOptions(field,raw));
        const props = {field, title:field.label, options, value:options[0].value};
        const type = getListBeautifyColumnType(field,options);
        if (isListBeautifyCellEligible({...props,listDisplay:'off'})) throw Error('list override');
        cells.push(h('div',{'data-type':type},isListBeautifyCellEligible(props) ? h(Cell,props) : options[0].label));
      }
      createApp({render:()=>h('main',{'data-requests':requests},cells)}).mount('#app');
    }
    run();
  `,
  );
  const executablePath = chromium.executablePath();
  browser = await chromium.launch({
    ...(existsSync(executablePath) ? { executablePath } : { channel: 'chrome' }),
    headless: true,
  });
  for (const production of [false, true]) {
    const settings = {
      root,
      configFile: false,
      plugins: [vue()],
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0 },
      preview: { host: '127.0.0.1', port: 0 },
    };
    if (production) await build(settings);
    const server = production
      ? await preview(settings)
      : await createServer(settings);
    try {
      if (!production) await server.listen();
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error')
          errors.push(message.text().slice(0, 200));
      });
      await page.goto(server.resolvedUrls.local[0]);
      await page
        .locator('main')
        .waitFor({ timeout: 12000 })
        .catch((error) => {
          throw Error(errors.join('\n') || error.message);
        });
      assert.deepEqual(
        await page
          .locator('main > div')
          .evaluateAll((nodes) =>
            nodes.map((n) => [
              n.dataset.type,
              n.textContent.trim(),
              !!n.querySelector('.list-beautify-tag'),
            ]),
          ),
        [
          ['enum', '准备', true],
          ['dictionary', '东区', true],
          ['enum', '高', true],
          ['other', '关联甲', false],
        ],
      );
      assert.equal(
        await page.locator('main').getAttribute('data-requests'),
        '3',
      );
      assert.deepEqual(errors, []);
      console.log(
        production ? 'production' : 'development',
        'packed choice consumer passed',
      );
      await page.close();
    } finally {
      await server.close();
    }
  }
} finally {
  await browser?.close();
  await rm(root, { recursive: true, force: true });
}
