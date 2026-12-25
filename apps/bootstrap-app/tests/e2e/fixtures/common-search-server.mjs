import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createServer as httpServer } from 'node:http';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const html = await readFile(
  new URL('common-search.html', import.meta.url),
  'utf8',
);
const menus = [
  {
    id: 'root',
    name: '系统',
    children: [
      { id: '00123', name: '区域管理' },
      { id: '00234', name: '用户管理' },
      { id: '00345', name: '菜单管理' },
    ],
  },
];
const server = await createServer({
  root,
  optimizeDeps: {
    include: [
      '@levin/oak-base-admin > md-editor-v3',
      '@levin/oak-base-admin > dompurify',
    ],
  },
  resolve: {
    alias: {
      '@levin/oak-base-admin/ai-sdk-browser': fileURLToPath(
        new URL(
          '../../../../../packages/business/oak-base-admin/src/ai-sdk-browser.ts',
          import.meta.url,
        ),
      ),
    },
  },
  server: { middlewareMode: true, hmr: false },
  plugins: [
    {
      name: 'common-search-fixture',
      enforce: 'pre',
      configureServer(vite) {
        vite.middlewares.use('/__fixture__/search', async (req, res) => {
          if (req.method !== 'POST') {
            res.writeHead(405).end();
            return;
          }
          let input = '';
          for await (const chunk of req) input += chunk;
          const { path } = JSON.parse(input);
          const data = path.endsWith('/authorizedMenuList')
            ? menus
            : {
                items: [
                  {
                    id: '001',
                    name: '区域示例',
                    title: '查询示例',
                    enable: true,
                  },
                ],
                totals: 1,
              };
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
        });
      },
    },
  ],
});
httpServer((req, res) => {
  if (req.url.split('?')[0] === '/common-search') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(
      html.replace(
        './common-search.ts',
        '/tests/e2e/fixtures/common-search.ts',
      ),
    );
    return;
  }
  if (req.url.startsWith('/com.levin.oak.base/')) {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        code: 0,
        successful: true,
        data: req.url.includes('authorizedMenuList') ? menus : null,
      }),
    );
    return;
  }
  server.middlewares(req, res);
}).listen(5678, '127.0.0.1');
