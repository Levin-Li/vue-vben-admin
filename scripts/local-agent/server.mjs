import { Buffer } from 'node:buffer';
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

import { runCodex } from './codex.mjs';

export const port = 17_653;
export function validateOrigin(value) {
  const url = new URL(value);
  if (
    url.origin !== value ||
    (!['127.0.0.1', 'localhost'].includes(url.hostname) &&
      url.protocol !== 'https:') ||
    !['http:', 'https:'].includes(url.protocol)
  )
    throw new Error('只接受一个明确的本机或 HTTPS 来源');
  return value;
}
function validateChat(body) {
  if (
    !body ||
    !Array.isArray(body.messages) ||
    body.messages.length === 0 ||
    body.messages.length > 80 ||
    typeof body.model !== 'string' ||
    typeof body.effort !== 'string'
  )
    throw new Error('request');
  const messages = body.messages.map(({ role, content }) => {
    if (
      !['Assistant', 'System', 'User'].includes(role) ||
      typeof content !== 'string'
    )
      throw new Error('request');
    return { role, content };
  });
  const { image } = body;
  if (
    image !== undefined &&
    (typeof image !== 'string' ||
      image.length > 4200000 ||
      !/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|webp;base64,UklGR)[A-Za-z0-9+/]+={0,2}$/.test(
        image,
      ))
  )
    throw new Error('request');
  if (Buffer.byteLength(JSON.stringify(messages)) > 180000)
    throw new Error('request');
  return {
    messages,
    model: body.model,
    effort: body.effort,
    ...(image ? { image } : {}),
  };
}
export function createLocalAgent(origin, approve, run = runCodex) {
  validateOrigin(origin);
  let active;
  let expires = 0;
  let paired;
  const server = createServer(async (req, res) => {
    const fail = (status, error) => {
      if (!res.headersSent)
        res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(`${JSON.stringify({ error })}\n`);
    };
    if (
      req.headers.host !== `127.0.0.1:${server.address().port}` ||
      req.headers.origin !== origin
    )
      return fail(403, 'origin');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, X-Levin-Page',
      );
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.writeHead(204);
      return res.end();
    }
    const key = req.headers['x-levin-page'];
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json' ||
      typeof key !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(key)
    )
      return fail(400, 'request');
    if (req.url === '/status')
      return res.end(
        JSON.stringify({
          version: 1,
          images: true,
          paired: key === paired && Date.now() < expires,
        }),
      );
    if (req.url !== '/pair' && (paired !== key || Date.now() >= expires))
      return fail(403, 'pair');
    if (req.url === '/disconnect') {
      paired = undefined;
      active?.abort();
      return res.end('{}');
    }
    if (!['/chat', '/models', '/pair'].includes(req.url))
      return fail(404, 'request');
    if (active) return fail(409, 'busy');
    const task = new AbortController();
    active = task;
    const timer = setTimeout(
      () => task.abort(),
      req.url === '/pair' ? 100_000 : 120_000,
    );
    res.on('close', () => task.abort());
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > (req.url === '/chat' ? 4_400_000 : 180_000))
          return fail(413, 'limit');
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      const emit = (event) => {
        if (!task.signal.aborted) res.write(`${JSON.stringify(event)}\n`);
      };
      if (req.url === '/pair') {
        const challenge = String(randomInt(100_000, 1_000_000));
        emit({ challenge });
        if (!(await approve(challenge, task.signal))) return fail(403, 'pair');
        task.signal.throwIfAborted();
      }
      if (req.url === '/chat') {
        const request = validateChat(body);
        await run(request, task.signal, (delta) => emit({ delta }));
        emit({ done: true });
      } else {
        const models = await run(null, task.signal);
        task.signal.throwIfAborted();
        paired = key;
        emit({ models });
      }
      expires = Date.now() + 30 * 60 * 1000;
      res.end();
    } catch (error) {
      const message = [
        'cli',
        'inference',
        'limit',
        'login',
        'models',
        'policy',
        'protocol',
        'quota',
        'request',
        'tools',
      ].includes(error.message)
        ? error.message
        : 'offline';
      fail(400, task.signal.aborted ? 'timeout' : message);
    } finally {
      clearTimeout(timer);
      if (active === task) active = undefined;
    }
  });
  return server;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const origin = validateOrigin(process.argv[2] || 'http://127.0.0.1:15671');
  if (!process.stdin.isTTY) throw new Error('请从个人终端交互启动');
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const server = createLocalAgent(
    origin,
    (code, signal) =>
      new Promise((resolve) => {
        console.log(
          `来自 ${origin} 的连接请求。核对网页数字一致后输入 ${
            code
          }，其他输入拒绝。`,
        );
        const finish = (line) => {
          terminal.off('line', finish);
          resolve(line === code);
        };
        terminal.once('line', finish);
        signal.addEventListener('abort', () => finish(''), { once: true });
      }),
  );
  terminal.once('close', () => {
    server.close();
    server.closeAllConnections();
  });
  server.listen(port, '127.0.0.1', () =>
    console.log(`本机 Codex 服务已启动，仅允许 ${origin}。Ctrl+C 停止。`),
  );
}
