import { expect, it } from 'vitest';
import {
  parseOpenApi,
  operationFor,
  compileSwagger,
} from './agent-swagger.mjs';
const prefix = '/com.levin.oak.base/V1/api';
const binding = {
  owner: 'AreaService',
  method: 'list',
  path: '/Area/list',
  verb: 'get',
};
function fixture() {
  const request = {
    type: 'object',
    properties: {
      pageSize: { type: 'integer', maximum: 50 },
      pageIndex: { type: 'integer' },
      secret: { type: 'string', example: 'private' },
    },
  };
  const result = {
    type: 'object',
    properties: {
      data: { type: 'object', properties: { items: { type: 'array' } } },
    },
  };
  const get = {
    parameters: [
      {
        in: 'query',
        name: 'req',
        schema: { $ref: '#/components/schemas/Request' },
      },
    ],
    responses: { 200: { content: { 'application/json': { schema: result } } } },
  };
  const document = {
    openapi: '3.1.0',
    components: { schemas: { Request: request } },
    paths: { [prefix + binding.path]: { get } },
  };
  const candidate = {
    ...binding,
    title: '区域',
    action: '查询列表',
    permissionMetadata: true,
    controllerClass: 'Area',
    parameters: [{ type: 'any' }],
  };
  const options = {
    bindings: [binding],
    contracts: {},
    rules: {
      reviewedWrites: [],
      legacyReads: ['AreaService'],
      fields: { list: ['pageSize', 'pageIndex'] },
      required: {},
    },
    candidates: [candidate],
  };
  return { document, options, get, request };
}
it('编译 SpringDoc 导出，离线重建不泄漏未授权参数或示例', () => {
  const { document, options } = fixture();
  const text = JSON.stringify(document);
  const raw = JSON.stringify(Buffer.from(text).toString('base64'));
  expect(parseOpenApi(raw)).toEqual(parseOpenApi(text));
  const result = compileSwagger({ ...options, document });
  expect(
    result.chunks.get('AreaService')[0].inputSchema.properties.pageSize.maximum,
  ).toBe(20);
  expect(JSON.stringify(result.snapshot)).not.toMatch(/secret|private/);
  expect(
    compileSwagger({ ...options, snapshot: result.snapshot }).chunks,
  ).toEqual(result.chunks);
});
it('拒绝缺失必填字段、歧义绑定、失效路径和外部引用', () => {
  const { document, options, get, request } = fixture();
  const compile = () => compileSwagger({ ...options, document }).index;
  request.required = ['secret'];
  expect(compile()).toEqual([]);
  request.required = [];
  options.candidates.push(options.candidates[0]);
  expect(compile()).toEqual([]);
  options.candidates.pop();
  get.parameters[0].schema.$ref = 'https://invalid.example/schema';
  expect(operationFor(document, binding, prefix)).toBeUndefined();
  delete document.paths[prefix + binding.path];
  expect(compile()).toEqual([]);
  expect(() => parseOpenApi('{"openapi":"2.0"}')).toThrow();
});
