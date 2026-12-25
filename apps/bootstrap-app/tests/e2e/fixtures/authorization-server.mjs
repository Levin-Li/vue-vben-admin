import { createServer } from 'vite';
import { createServer as httpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const vite = await createServer({
  root,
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
});
httpServer((req, res) => {
  if (req.url === '/authorization') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(
      '<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>助手授权验收</title><div id="app"></div><script type="module" src="/tests/e2e/fixtures/authorization.ts"></script></html>',
    );
  } else vite.middlewares(req, res);
}).listen(5691, '127.0.0.1');
