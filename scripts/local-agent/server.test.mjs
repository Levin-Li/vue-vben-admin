// @vitest-environment node
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

import { it } from 'vitest';

import { publicModels } from './codex.mjs';
import { createLocalAgent, validateOrigin } from './server.mjs';

const origin = 'http://127.0.0.1:15671';
it('限制来源和推理档位', () => {
  for (const value of ['*', 'http://example.org', `${origin}/foo`])
    assert.throws(() => validateOrigin(value));
  const [model] = publicModels([
    {
      model: 'example',
      supportedReasoningEfforts: [
        { reasoningEffort: 'medium' },
        { reasoningEffort: 'ultra' },
      ],
    },
  ]);
  assert.deepEqual(model.efforts, ['medium']);
});
it('仅已确认的页面调用过滤后的文本流，登出使配对失效', async (t) => {
  let calls = 0;
  const server = createLocalAgent(
    origin,
    async () => true,
    async (body, signal, emit) => {
      if (body) {
        calls++;
        assert.equal(body.command, undefined);
        emit('你好');
      }
      return [];
    },
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.onTestFinished(() => server.close());
  const key = randomUUID();
  const post = (path, page = key, source = origin, body = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}/${path}`, {
      method: 'POST',
      headers: {
        origin: source,
        'x-levin-page': page,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  const status = async (...args) => {
    const result = await post(...args);
    return result.status;
  };
  assert.equal(await status('pair', key, 'https://example.org'), 403);
  assert.equal(await status('chat'), 403);
  const pair = await post('pair');
  assert.match(await pair.text(), /models/);
  assert.equal(await status('chat', randomUUID()), 403);
  assert.equal(await status('rpc'), 404);
  assert.equal(await status('chat'), 400);
  for (const image of [
    'https://example.org/photo.png',
    'data:image/svg+xml;base64,AA==',
    'data:image/png;base64,' + 'A'.repeat(4200001),
  ]) {
    assert.equal(
      await status('chat', key, origin, {
        image,
        model: 'x',
        effort: 'low',
        messages: [{ role: 'User', content: '测试' }],
      }),
      400,
    );
  }
  const response = await post('chat', key, origin, {
    model: 'x',
    effort: 'low',
    messages: [{ role: 'User', content: '测试' }],
    command: 'ignore',
  });
  assert.equal(await response.text(), '{"delta":"你好"}\n{"done":true}\n');
  assert.equal(calls, 1);
  await post('disconnect');
  assert.equal(await status('models'), 403);
});

it('仅允许配置的网站跨域访问，探测不延长授权', async (t) => {
  const server = createLocalAgent(
    origin,
    async () => true,
    async () => [],
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.onTestFinished(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const preflight = await fetch(`${url}/status`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-levin-page',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.match(
    preflight.headers.get('access-control-allow-headers'),
    /X-Levin-Page/,
  );
  const denied = await fetch(`${url}/status`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://untrusted.example' },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  const key = randomUUID();
  async function post(path, page = key) {
    const r = await fetch(`${url}/${path}`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-Levin-Page': page,
      },
      body: '{}',
    });
    return r.text();
  }
  assert.match(await post('status'), /"paired":false/);
  await post('pair');
  assert.match(await post('status'), /"paired":true/);
  assert.match(await post('status', randomUUID()), /"paired":false/);
});
