import { it, expect } from 'vitest';
import ts from 'typescript';
import { identifyContract, simpleType } from './agent-resource-contracts.mjs';

const parse = (s) =>
  ts.createSourceFile('test.ts', s, ts.ScriptTarget.Latest, true);
const service = `
type Sort='A'|'B'
interface Page {pageIndex:number;pageSize:number}
interface Q extends Page { inTypes?:Sort[];containsName?:string;field?:Complex }
@Service({basePath:'/Warehouse',controllerClass:'example.WarehouseController',title:'仓库',type:'资料-仓库'})
class WarehouseService extends RequestService{
 @ResAuthorize({domain:'com.levin.oak.base',type:'资料-仓库',action:'查询列表'})
 async list(params:Q){return this.get('list',{params})}
 @ResAuthorize({domain:'com.levin.oak.base',type:'资料-仓库',action:'查看详情'})
 async retrieve(params:{id:string}){return this.get('retrieve',{params})}
}`;
const page = `export const config={apiBase:'/Warehouse',apiService:warehouseService,fields:[
 {key:'name',table:true,label:'名称'},{key:'containsName',search:true,label:'名称'},
 {key:'password',search:true,table:true},{key:'amount',table:true},{key:'token',table:true}
]}`;
function detect(code = service, options = page) {
  const source = parse(code);
  return identifyContract(
    source,
    source.statements.find(ts.isClassDeclaration),
    { resource: 'Warehouse', classification: 'shared-crud' },
    parse(options),
    'warehouseService',
  );
}
it('新增仓库无需业务名单，解析继承、枚举、数组、详情并限制输出', () => {
  const c = detect();
  expect(c.ops.list.outputs).toEqual(['name']);
  expect(c.ops.list.inputs).toEqual({
    containsName: 'string',
    pageIndex: 'number',
    pageSize: 'number',
    inTypes: { array: { options: ['A', 'B'] } },
  });
  expect(c.ops.retrieve.required).toEqual(['id']);
  expect(
    detect(service.replace('params:Q', 'params:Record<string, unknown>')).ops
      .list.inputs,
  ).not.toHaveProperty('password');
});
it('不接受伪造的请求方式、动态参数、缺失授权、敏感服务及动态覆盖', () => {
  for (const invalid of [
    service.replace('this.get', 'this.post'),
    service.replace("'list'", "'delete'"),
    service.replace('field?:', 'field:'),
    service.replace('@ResAuthorize', '@Other'),
    service.replace('WarehouseService', 'PaymentService'),
    service.replace('params:Q', 'params:FreeType'),
    service.replace('extends Page', 'extends Q'),
    service.replace('return this.get', 'send();return this.get'),
  ])
    expect(detect(invalid)).toBeUndefined();
  expect(
    detect(service, page.replace('fields:', '...unsafe,fields:')),
  ).toBeUndefined();
  expect(
    detect(service, page.replace('warehouseService', 'alternative')),
  ).toBeUndefined();
});
it('解析深度、未解析动态类型和循环引用均有边界', () => {
  const src = parse('type A=B;type B=A;type T={name:string}');
  expect(simpleType(src.statements[0].type, src)).toBeUndefined();
  expect(simpleType(src.statements[2].type, src).fields.name.required).toBe(
    true,
  );
});

it('临时标准仓库从源码绑定到现有通用 Skill，无单独技能、生成结果可撤销', async () => {
  const { mkdir, mkdtemp, writeFile, readFile, rm } =
    await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { syncAgentCatalog } = await import('./scan-agent-api-candidates.mjs');
  const { vi } = await import('vitest');
  const root = await mkdtemp(join(tmpdir(), 'oak-warehouse-'));
  const dir = join(
    root,
    'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
  );
  const api = join(dir, 'api');
  const pageDir = join(dir, 'views/warehouse');
  const id =
    '../packages/business/oak-base-admin/src/modules/com_levin_oak_base';
  try {
    for (const d of [api, pageDir, join(root, 'scripts')])
      await mkdir(d, { recursive: true });
    await writeFile(
      join(api, 'warehouse-service.ts'),
      service + '\nexport const warehouseService=new WarehouseService();',
    );
    await writeFile(
      join(pageDir, 'config.ts'),
      "import {warehouseService} from '../../api/warehouse-service';\n" + page,
    );
    await writeFile(
      join(pageDir, 'index.vue'),
      '<template><CrudPage :config="config"/></template>',
    );
    await writeFile(
      join(root, 'scripts/admin-page-inventory.json'),
      JSON.stringify({
        routes: [
          {
            resource: 'Warehouse',
            classification: 'shared-crud',
            view: './views/warehouse/index.vue',
          },
        ],
      }),
    );
    await writeFile(
      join(dir, 'generated-menu-permissions.json'),
      JSON.stringify({
        'modules/com_levin_oak_base/views/warehouse/index.vue': {
          basic: ['/Warehouse/list'],
        },
      }),
    );
    const { result } = await syncAgentCatalog({ repoRoot: root });
    const file = join(api, 'agent-resource-contracts.json');
    const resources = JSON.parse(await readFile(file, 'utf8'));
    expect(resources.WarehouseService.ops.list.outputs).toEqual(['name']);
    expect(
      (await syncAgentCatalog({ repoRoot: root, check: true })).updated,
    ).toBe(0);
    expect(
      await readFile(join(api, 'generated-agent-services.ts'), 'utf8'),
    ).toContain('warehouseService as service0');
    vi.resetModules();
    vi.doMock(id + '/api/agent-api-candidates.json', () => ({
      default: result,
    }));
    vi.doMock(id + '/api/agent-resource-contracts.json', () => ({
      default: resources,
    }));
    const { generatedEntry } =
      await import('../packages/business/oak-base-admin/src/modules/com_levin_oak_base/agent-api-policy');
    expect(generatedEntry('WarehouseService', 'list').risk).toBe('read');
    expect(
      generatedEntry('WarehouseService', 'retrieve').contract.required,
    ).toEqual(['id']);
    expect(() => generatedEntry('WarehouseService', 'delete')).toThrow();
    await writeFile(
      join(pageDir, 'config.ts'),
      page.replace('warehouseService', 'unknown'),
    );
    await expect(
      syncAgentCatalog({ repoRoot: root, check: true }),
    ).rejects.toThrow(/过期/);
    await syncAgentCatalog({ repoRoot: root });
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({});
  } finally {
    vi.doUnmock(id + '/api/agent-api-candidates.json');
    vi.doUnmock(id + '/api/agent-resource-contracts.json');
    vi.resetModules();
    await rm(root, { recursive: true, force: true });
  }
});


it('概览可选枚举排序保留既有读取契约，不开放额外助手输入', () => {
  const code = `
    interface Query {statDate:string;accessSide:'Backend'|'Frontend';orderBy?:'averageMillis'|'maxMillis';orderDir?:'Asc'|'Desc'}
    interface Result {totalVisitCount:number;peakConcurrency:number}
    @Service({basePath:'/AccessMonitor',controllerClass:'example.AccessMonitorController',title:'访问监控',type:'系统数据-监控'})
    class AccessMonitorService extends RequestService {
      @ResAuthorize({domain:'com.levin.oak.base',type:'系统数据-监控',action:'查询监控概览'})
      async overview(params:Query):Promise<Result>{return this.get('overview',{params})}
    }`;
  function inspect(text) {
    const source = parse(text);
    return identifyContract(source, source.statements.find(ts.isClassDeclaration),
      {resource:'AccessMonitor',classification:'dashboard'}, undefined, 'monitorService');
  }
  expect(inspect(code).ops.overview.inputs).toEqual({statDate:'date',accessSide:{options:['Backend','Frontend']}});
  for (const invalid of [code.replace('orderBy?:', 'orderBy:'), code.replace("orderDir?:'Asc'|'Desc'", 'tenantId?:string'),
    code.replace("orderBy?:'averageMillis'|'maxMillis'", 'orderBy?:string')]) expect(inspect(invalid)).toBeUndefined();
});
