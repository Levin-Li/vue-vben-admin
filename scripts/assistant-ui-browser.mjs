// 真实 Chrome 中挂载助手。仅替代浮窗宿主和模型目录，不使用登录凭据。
import assert from 'node:assert/strict';
import vue from '@vitejs/plugin-vue';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root =
  '/packages/business/admin-framework/src/framework-commons/app/ai-agent';
const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 0 },
  plugins: [
    vue(),
    {
      name: 'assistant-test-host',
      enforce: 'pre',
      load(id) {
        if (id.endsWith('/agent-floating-window.vue'))
          return '<template><div style="height:700px;width:440px"><slot/></div></template>';
      },
      configureServer(server) {
        server.middlewares.use('/test.html', (_, res) => {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(`<link rel="icon" href="data:,"><main id="__vben_main_content">首页</main><div id="root"></div>
        <script type="module">
          import {createApp,reactive} from '/@id/vue';
          import Panel from '${root}/agent-panel.vue';
          import {registerAdminAgentModelTransport} from '${root}/chat.ts';
          import {registerPage} from '${root}/page.ts';
          import {prepareImage,combineImages} from '${root}/screenshots.ts';
          window.images={prepareImage,combineImages};
          registerAdminAgentModelTransport({listProviders:async()=>[]});
          const path='/customers';
          const nav=reactive({menus:[{name:'客户管理',path}],path:'/home',open:async dest=>{nav.path=dest;document.querySelector('main').textContent='客户管理'}});
          registerPage(path,'',{active:()=>nav.path===path,context:()=>({}),act:async()=>''});
          createApp(Panel,{userId:'browser',accessToken:'test',navigation:nav,initiallyOpen:true}).mount('#root');
        </script>`);
        });
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 200));
  });
  page.setDefaultTimeout(15000);
  await page.goto(server.resolvedUrls.local[0] + 'test.html');
  const mode = page.getByLabel('界面操作模式');
  assert.equal(await mode.inputValue(), 'fast');
  await mode.selectOption('human');
  await page.reload();
  assert.equal(await mode.inputValue(), 'human');
  const input = page.getByLabel('输入任务', { exact: true });
  await input.fill('你好');
  assert.equal(
    await page.getByRole('button', { name: '发送', exact: true }).isEnabled(),
    false,
  );
  await input.fill('打开客户管理');
  assert.equal(
    await page.getByRole('button', { name: '发送', exact: true }).isEnabled(),
    true,
  );
  await input.press('Enter');
  await page.waitForSelector('.agent-virtual-cursor', { state: 'attached' });
  await page.waitForFunction(
    () => document.querySelector('main').textContent === '客户管理',
  );
  await mode.selectOption('fast');
  const sizes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(1200, 900);
    for (let i = 0; i < pixels.data.length; i++)
      pixels.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
    ctx.putImageData(pixels, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve));
    const file = new File([blob], 'test.png', { type: 'image/png' });
    const single = await window.images.prepareImage(file);
    const pair = await window.images.combineImages([single, single]);
    const transfer = new DataTransfer();
    transfer.items.add(file);
    transfer.items.add(file);
    document.querySelector('textarea').dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
    return [
      file.size,
      ...[single, pair].map((url) => atob(url.split(',')[1]).length),
    ];
  });
  assert(
    sizes[0] > 1000000 && sizes.slice(1).every((n) => n > 0 && n <= 1000000),
  );
  await page.getByLabel('移除截图 2').click();
  assert.equal(await page.locator('.screenshot').count(), 1);
  await page.getByLabel('移除截图 1').click();
  assert.equal(await page.locator('.screenshot').count(), 0);
  console.log(
    '助手导航、指针、模式记忆、多图粘贴与移除通过。原图、单图、拼图字节数',
    sizes,
  );
} finally {
  await browser?.close();
  await server.close();
}
