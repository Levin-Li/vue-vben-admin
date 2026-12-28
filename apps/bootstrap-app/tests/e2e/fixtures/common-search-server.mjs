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
        vite.middlewares.use('/__fixture__/sorting', async (req, res) => {
          let body = ''; for await (const chunk of req) body += chunk;
          const input = JSON.parse(body || '{}');
          const items = [9, 100, 2, 25, 4, 70, ...Array.from({ length: 20 }, (_, index) => index + 21)].map((amount, index) => ({ id: String(index + 1), name: `样例${index + 1}`, amount, secretAmount: amount * 10 }));
          const key = input.orderBy ?? input.sortBy;
          const direction = String(input.orderDir ?? input.sortDirection ?? 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
          if (key && !['name', 'amount', 'secretAmount'].includes(key)) { res.writeHead(400).end(); return; }
          if (key) items.sort((left, right) => direction * (typeof left[key] === 'number' ? left[key] - right[key] : String(left[key]).localeCompare(String(right[key]))));
          const size = Number(input.pageSize ?? input.size ?? 2), page = Number(input.pageIndex ?? (input.page ?? 0) + 1);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ items: items.slice((page - 1) * size, page * size), totals: items.length }));
        });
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
