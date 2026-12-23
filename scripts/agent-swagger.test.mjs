import { expect, it } from 'vitest';
import { parseOpenApi, compileSwagger, classify } from './agent-swagger.mjs';
import { readFileSync } from 'node:fs';
it('无前端服务、页面和字段白名单也能按方法生成，保留数组、嵌套、枚举和响应', () => {
  const models = {
    Item: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['A', 'B'], example: 'private' },
      },
    },
  };
  const schema = {
    type: 'array',
    items: { $ref: '#/components/schemas/Item' },
  };
  const content = { 'application/json': { schema } };
  const op = { requestBody: { content }, responses: { 200: { content } } };
  const doc = {
    openapi: '3.0.0',
    paths: {
      '/Warehouse/submit': { post: op, patch: op },
      '/Warehouse/**': { get: op },
    },
    components: { schemas: models },
    servers: [{ url: 'https://invalid.example/' }],
  };
  const document = parseOpenApi(
    JSON.stringify(Buffer.from(JSON.stringify(doc)).toString('base64')),
  );
  const result = compileSwagger({ document });
  expect(result.report).toMatchObject({
    paths: 2,
    total: 3,
    generated: 2,
    missing: 1,
  });
  const chunk = result.chunks.get('WarehouseService');
  expect(chunk.items[0].output.items.$ref).toBe('Item');
  expect(chunk.models.Item.properties.kind.enum).toEqual(['A', 'B']);
  expect(JSON.stringify(result.snapshot)).not.toMatch(
    /private|invalid.example/,
  );
  expect(compileSwagger({ snapshot: result.snapshot })).toEqual(result);
});
it('外部引用不下载，未解析操作进入缺项报告', () => {
  const doc = {
    openapi: '3.1.0',
    paths: {
      '/Demo/list': {
        get: {
          parameters: [
            {
              in: 'query',
              name: 'x',
              schema: { $ref: 'https://invalid.example/test' },
            },
          ],
        },
      },
    },
  };
  expect(compileSwagger({ document: doc }).report.rows[0].reason).toMatch(
    /引用/,
  );
  expect(() => parseOpenApi('{"openapi":"2.0"}')).toThrow();
});
it('风险与能否生成分离，非 DELETE 删除和 GET 清缓存仍审批', () => {
  for (const [verb, path, summary] of [
    ['POST', '/Demo/remove', '删除'],
    ['DELETE', '/sample', '查询'],
    ['GET', '/Demo/clearCache', '清除缓存'],
    ['POST', '/ReportDefinition/publish', '发布'],
    ['PUT', '/Role/update', '更新'],
    ['POST', '/Account/transfer', '转账'],
  ])
    expect(classify({ verb, path, summary })).toBe('approval');
  expect(
    classify({ verb: 'POST', path: '/Demo/create', summary: '新增' }),
  ).toBe('write');
});
it('全量覆盖清单逐方法对账，不遗漏或重复，工具名符合供应商限制', () => {
  const read = (name) =>
    JSON.parse(
      readFileSync(
        new URL('./agent-swagger.' + name + '.json', import.meta.url),
        'utf8',
      ),
    );
  const { rows, total, generated, missing } = read('coverage');
  const source = read('snapshot');
  expect(new Set(rows.map((r) => r.verb + ' ' + r.path))).toEqual(
    new Set(source.operations.map((r) => r.verb + ' ' + r.path)),
  );
  expect(generated + missing).toBe(total);
  expect(total).toBe(rows.length);
  expect(rows.every((r) => r.reason || /^\w{1,56}$/.test(r.id))).toBe(true);
  expect(
    rows
      .filter((r) => r.verb === 'DELETE' && r.id)
      .every((r) => r.risk === 'approval'),
  ).toBe(true);
});
