import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

import {
  array,
  constant,
  files,
  javaIndex,
  javaParent,
  javaSource,
  javaType,
  pageConfigs,
  parseModule,
  property,
  responseFields,
  serviceMetadata,
  string,
} from './check-crud-detail-field-contract.mjs';
import { check as ownershipContracts } from './check-crud-tenant-org-contract.mjs';

const frontend = resolve(import.meta.dirname, '..');
const backend = resolve(frontend, '../..');
const views = resolve(
  frontend,
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views',
);

// 只核对名称、标题及真正的非自动主键；关联 ID 和生成主键不因此开放查询。
export function queryIssues(fields, contract, nonGeneratedId, primaryOverride) {
  const issues = [];
  let names = primaryOverride;
  if (!names) {
    const preferred = ['containsName', 'name', 'containsTitle', 'title'].find(
      (key) => contract.has(key),
    );
    names = preferred ? [preferred] : [];
  }
  const searches = fields.filter((field) => field.search);
  for (const key of names) {
    if (!contract.has(key)) issues.push(`接口未声明名称查询 ${key}`);
    const field = searches.find((item) => item.key === key);
    if (!field) issues.push(`缺少名称查询 ${key}`);
    if (field) {
      for (const other of searches) {
        const scope = ['orgId', 'orgIdList', 'tenantId'].includes(other.key);
        if (scope && other.order >= field.order)
          issues.push(`范围条件必须位于名称之前 ${other.key}/${key}`);
        if (!scope && !names.includes(other.key) && other.order < field.order)
          issues.push(`名称必须位于低频查询之前 ${key}/${other.key}`);
      }
    }
    const exact = key.startsWith('contains')
      ? key[8].toLowerCase() + key.slice(9)
      : undefined;
    if (exact && searches.some((item) => item.key === exact))
      issues.push(`名称模糊和精确条件重复 ${key}/${exact}`);
  }
  if (
    nonGeneratedId &&
    contract.has(nonGeneratedId) &&
    !searches.some((field) => field.key === nonGeneratedId)
  )
    issues.push(`缺少非自动生成 ID 精确查询 ${nonGeneratedId}`);
  for (const field of searches) {
    if (
      /^contains(?:Name|Title)$/.test(field.key) &&
      !contract.has(field.param)
    )
      issues.push(`接口未声明查询参数 ${field.param}`);
  }
  return { names, issues };
}

// 配置仍由页面静态决定。这里只在开发期展开数组及保留字段的 map，不增加运行时推断。
function fieldArray(node) {
  node = constant(node);
  if (
    node &&
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ['filter', 'map'].includes(node.expression.name.text)
  )
    return fieldArray(node.expression.expression);
  return [...array(node)];
}
function configFields(config) {
  const result = [];
  for (const node of fieldArray(property(config, 'fields'))) {
    try {
      const key = string(property(node, 'key'));
      if (!key) continue;
      const searchNode = constant(property(node, 'search'));
      const search = Boolean(
        searchNode && searchNode.kind !== ts.SyntaxKind.FalseKeyword,
      );
      const order = constant(property(node, 'searchOrder'));
      if (order && !Number.isFinite(Number(order.getText())))
        throw new TypeError('无法静态解析查询顺序');
      const parameter = property(node, 'searchParamName');
      if (parameter && string(parameter) === undefined)
        throw new TypeError('无法静态解析查询参数别名');
      result.push({
        key,
        param: string(parameter) || key,
        search,
        order: order ? Number(order.getText()) : result.length,
      });
    } catch (error) {
      if (error instanceof TypeError) throw error;
      /* 对象分组没有固定查询 key；必要名称条件必须由独立静态查询项承载。 */
    }
  }
  return result;
}
function queryModel(controllers, models, className, method = 'list') {
  let path = controllers.get(className);
  const visited = new Set();
  while (path && !visited.has(path)) {
    visited.add(path);
    const source = javaSource(path);
    const marker = new RegExp(
      String.raw`\bpublic\s+[\w.<>, ?\s]+\s+${method}\s*\(`,
    ).exec(source);
    if (marker) {
      const signature = source
        .slice(marker.index + marker[0].length)
        .split('{')[0];
      const withoutAnnotations = signature.replaceAll(
        /@[\w.]+(?:\([^)]*\))?\s*/g,
        '',
      );
      const type = withoutAnnotations.match(/^\s*([\w.]+)\s+\w+/)?.[1];
      const model = type && javaType(models, source, type);
      if (model) return model;
      throw new Error(`无法解析 ${className}.${method} 的查询对象`);
    }
    const parent = javaParent(source);
    path = parent && javaType(controllers, source, parent);
  }
  throw new Error(`找不到 ${className}.${method}`);
}
function entityId(models, entities, model) {
  let path = model;
  const visited = new Set();
  while (path && !visited.has(path)) {
    visited.add(path);
    const source = javaSource(path);
    const target = source.match(
      /@TargetOption\(\s*entityClass\s*=\s*([\w.]+)\.class/,
    )?.[1];
    if (target) {
      const entity = javaType(entities, source, target);
      if (!entity) throw new Error(`无法定位实体 ${target}`);
      let entityPath = entity;
      const parents = new Set();
      while (entityPath && !parents.has(entityPath)) {
        parents.add(entityPath);
        const entitySource = javaSource(entityPath);
        const id = entitySource.match(
          /@Id\b([\s\S]+?)\b(?:String|Long|Integer|UUID)\s+(\w+)\s*[;=]/,
        );
        if (id)
          return {
            entity: relative(backend, entity),
            key: /@GeneratedValue\b/.test(id[0]) ? undefined : id[2],
          };
        const parent = javaParent(entitySource);
        entityPath = parent && javaType(entities, entitySource, parent);
      }
      throw new Error('实体主键声明无法定位');
    }
    const parent = javaParent(source);
    path = parent && javaType(models, source, parent);
  }
  return {};
}

export function check() {
  const inventory = JSON.parse(
    readFileSync(
      resolve(frontend, 'scripts/admin-page-inventory.json'),
      'utf8',
    ),
  );
  const reviewedPath = resolve(
    frontend,
    'scripts/crud-query-reviewed-boundaries.json',
  );
  const reviewed = existsSync(reviewedPath)
    ? JSON.parse(readFileSync(reviewedPath, 'utf8'))
    : {};
  const models = new Map(
    [
      'services',
      'admin-api',
      'web-commons',
      'workflow-api',
      'admin-ui',
    ].flatMap((module) => [
      ...javaIndex(resolve(backend, `${module}/src/main/java`), (path) =>
        path.endsWith('.java'),
      ),
    ]),
  );
  const controllers = new Map(
    [...models].filter(([key]) => key.endsWith('Controller')),
  );
  const entities = javaIndex(
    resolve(backend, 'entities/src/main/java'),
    (path) => path.endsWith('.java'),
  );
  const services = new Map();
  for (const path of files(resolve(views, '../api'))) {
    if (!path.endsWith('-service.ts')) continue;
    for (const node of parseModule(path).statements) {
      if (!ts.isClassDeclaration(node)) continue;
      const service = serviceMetadata(node);
      if (service?.basePath) services.set(service.basePath, service);
    }
  }
  const knownModels = new Map(
    ownershipContracts()
      .filter((row) => row.view === 'query' && row.model)
      .map((row) => [row.page, row.model]),
  );
  const results = [];
  for (const route of inventory.routes) {
    const directory = dirname(resolve(views, '..', route.view));
    const page = relative(views, directory);
    const review = reviewed[route.resource];
    const row = {
      resource: route.resource,
      page,
      title: route.title,
      issues: [],
      unresolved: [],
    };
    results.push(row);
    try {
      if (review?.notApplicable) {
        // 非列表入口必须写明真实页面职责，并绑定存在的源码证据，不能用“手写页面”豁免。
        for (const proof of review.proof || []) {
          const source = readFileSync(resolve(frontend, proof.file), 'utf8');
          if (!source.includes(proof.contains))
            throw new Error(`专项依据已变化：${proof.file}`);
        }
        if (!review.proof?.length) throw new Error('不适用项缺少源码证据');
        row.notApplicable = review.notApplicable;
        continue;
      }
      if (review?.standalone) {
        for (const proof of review.proof || []) {
          if (
            !readFileSync(resolve(frontend, proof.file), 'utf8').includes(
              proof.contains,
            )
          )
            throw new Error(`专项查询依据已变化：${proof.file}`);
        }
        if (!review.proof?.length) throw new Error('专用查询缺少源码依据');
        row.names = review.primary;
        row.search = review.primary;
        row.specialized = review.reason;
        continue;
      }
      const configPath = resolve(directory, review?.config || 'config.ts');
      if (!existsSync(configPath)) throw new Error('缺少查询配置落点');
      const configSource = configPath.endsWith('.vue')
        ? ts.createSourceFile(
            configPath,
            /<script\b[^>]*>([\s\S]*?)<\/script>/.exec(
              readFileSync(configPath, 'utf8'),
            )?.[1] || '',
            ts.ScriptTarget.Latest,
            true,
            ts.ScriptKind.TS,
          )
        : parseModule(configPath);
      if (configSource.parseDiagnostics.length > 0)
        throw new Error('页面查询配置存在 TypeScript 语法错误');
      const configs = pageConfigs(configSource);
      if (configs.length !== 1)
        throw new Error(`查询配置不唯一：${relative(frontend, configPath)}`);
      const config = configs[0];
      row.config = relative(frontend, configPath);
      const fields = configFields(config);
      let model;
      if (review?.model) model = resolve(backend, review.model);
      else if (knownModels.has(page))
        model = resolve(backend, knownModels.get(page));
      if (!model && !review?.contract) {
        const service = services.get(string(property(config, 'apiBase')));
        if (!service) throw new Error('无法定位实际列表服务');
        model = queryModel(controllers, models, service.path);
      }
      let contract;
      if (review?.contract) {
        contract = new Map(review.contract.map((key) => [key, {}]));
        for (const proof of review.proof || []) {
          const source = readFileSync(resolve(frontend, proof.file), 'utf8');
          if (!source.includes(proof.contains))
            throw new Error(`专项契约已变化：${proof.file}`);
        }
        if (!review.proof?.length) throw new Error('专项契约缺少源码证据');
        row.specialized = review.reason;
      } else {
        row.model = relative(backend, model);
        contract = responseFields(models, model, new Set(), 'request');
      }
      const id =
        model && !review?.contract
          ? entityId(models, entities, model)
          : { key: review?.nonGeneratedId };
      row.entity = id.entity;
      row.nonGeneratedId = id.key;
      const outcome = queryIssues(fields, contract, id.key, review?.primary);
      row.names = outcome.names;
      row.search = fields
        .filter((field) => field.search)
        .map((field) => field.key);
      row.issues.push(...outcome.issues);
      const sorted = fields
        .filter((field) => field.search)
        .toSorted((a, b) => a.order - b.order);
      const countNode = property(config, 'searchCollapsedCount');
      const collapsed = countNode ? Number(countNode.getText()) : 2;
      if (!Number.isSafeInteger(collapsed) || collapsed < 1)
        throw new Error('无法静态解析收起查询数量');
      for (const key of [...outcome.names, ...(id.key ? [id.key] : [])]) {
        if (sorted.findIndex((field) => field.key === key) >= collapsed)
          row.issues.push(`收起态默认缺少查询入口 ${key}`);
      }
      if (review?.reason) row.reason = review.reason;
    } catch (error) {
      row.unresolved.push(error.message);
    }
  }
  // 独立设计、运行和验证入口没有固定实体名称条件，仍逐项登记以防清单遗漏。
  const embeddedKinds = new Map([
    ['acl-test', '访问控制验证工具，无实体管理列表查询'],
    [
      'data-model-record',
      '动态记录按 model.queryInputs 构造查询，不推断未声明 name 或主键输入',
    ],
    [
      'data-model-record-page',
      '按已保存模型编号加载动态记录页；查询由模型 queryInputs 决定',
    ],
    [
      'data-permission-preview',
      '权限范围预览工具，无业务实体名称和主键列表查询',
    ],
    [
      'help-center',
      '完整文档目录已有关键词检索，文档标识为导航参数而非实体主键',
    ],
    ['home', '管理概览，无实体管理列表查询'],
    [
      'named-scope-variable-acceptance',
      '具名范围变量验证工具，无实体管理列表查询',
    ],
    [
      'report-designer',
      '编辑单份报表设计；定义名称检索由父管理页负责，数据过滤由已保存设计声明',
    ],
    [
      'report-view',
      '读取指定已发布报表；可查询参数由其已发布设计决定，无默认名称或主键参数',
    ],
  ]);
  for (const entry of inventory.embedded) {
    const directory = dirname(resolve(views, '..', entry.view));
    const page = relative(views, directory);
    const reason = embeddedKinds.get(basename(directory));
    results.push({
      resource: `embedded:${entry.view}`,
      page,
      title: entry.reason,
      issues: [],
      unresolved:
        reason && existsSync(resolve(views, '..', entry.view))
          ? []
          : ['未核对的内嵌查询入口'],
      notApplicable: reason,
    });
  }
  const frameworkKinds = new Map([
    ['/:path(.*)*', '未匹配路由'],
    ['/auth/code-login', '验证码登录'],
    ['/auth/forget-password', '找回账号'],
    ['/auth/invitation-register', '邀请注册'],
    ['/auth/login', '密码登录'],
    ['/auth/qrcode-login', '扫码登录'],
    ['/auth/register', '注册表单'],
    ['/clob/V1/MyMessages', '本人消息工作台别名'],
    ['/demos/ant-design', 'AntD 组件示例'],
    ['/demos/public-components/permissions', '权限组件示例'],
    ['/demos/public-components/user-org-selector', '选择器组件示例'],
    ['/index', '框架首页'],
    ['/profile', '本人资料表单'],
    ['/system/com_levin_oak_base/data-permission-preview', '权限预览工具别名'],
  ]);
  for (const path of [
    ...inventory.frameworkRoutes,
    ...inventory.frameworkAliases,
  ]) {
    const kind = frameworkKinds.get(path);
    results.push({
      resource: `framework:${path}`,
      page: path,
      title: kind,
      issues: [],
      unresolved: kind ? [] : ['未核对的框架 URL'],
      notApplicable: kind && `${kind}，不是持久化实体管理查询页`,
    });
  }
  return results;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const rows = check();
  if (process.argv.includes('--json'))
    console.log(JSON.stringify(rows, null, 2));
  else {
    for (const row of rows)
      for (const problem of [...row.issues, ...row.unresolved])
        console.log(`${row.resource} (${row.page}) ${problem}`);
    console.log(
      `名称与 ID 查询：${rows.length} 个页面，${rows.filter((row) => row.issues.length).length} 个漏项页面，${rows.filter((row) => row.unresolved.length).length} 个未解析页面，${rows.filter((row) => row.notApplicable).length} 个有源码依据的不适用页面`,
    );
  }
  if (rows.some((row) => row.issues.length > 0 || row.unresolved.length > 0))
    process.exitCode = 1;
}
