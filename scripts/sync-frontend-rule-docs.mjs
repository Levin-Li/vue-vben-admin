import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// 独立前端 worktree 可显式指向对应后端根仓库，常规嵌套目录保持原路径。
export function resolveProjectRoot(frontendDir, override) {
  return override ? resolve(override) : resolve(frontendDir, '..', '..');
}
export const projectRoot = resolveProjectRoot(
  frontendRoot,
  process.env.LEVIN_PROJECT_ROOT,
);
// 生成副本和执行材料永不作为下一次同步输入，避免资料递归复制。
const excludedDirectory =
  /^(?:node_modules|target|dist|\.git|\.omx|\.cache|cache|logs|screenshots|project-reference|frontend-rules|migrations|release)$/i;

// 这些 change 是发布或运维执行过程，不属于下游功能交付资料。
export function isInternalProcessReference(path) {
  const normalized = path.replaceAll('\\', '/');
  if (
    normalized.startsWith(
      'openspec/changes/archive/2026-09-21-c20260915-frontend-release-closure-gate/',
    )
  )
    return true;
  return /^openspec\/changes\/(?:20260525-1453-tighten-frontend-publish-rules|c20260831-1705-preserve-backend-release-version|c20260908-release-documentation|c20261009-1752-backend-release-clean-scope|c20261103-2107-full-release-migration|c20261109-1719-pin-vxe-core-consumer|c20261118-worktree-consolidation|c20261120-0118-dynamic-model-comprehensive-verification|c20261120-2358-release-batch|c20261125-1105-release-verification-fixes|c20261130-1933-branch-consolidation)\//.test(
    normalized,
  );
}

export function isReferenceDocument(path) {
  if (isInternalProcessReference(path)) return false;
  const segments = path.split(/[\\/]/);
  if (segments.some((part) => excludedDirectory.test(part))) return false;
  // 先排除凭据及过程记录，再选择与 Maven 相同的使用方文档白名单。
  const normalized = path.replaceAll('\\', '/');
  const name = basename(path);
  const frontendRules = new Set([
    '公共组件登记.md',
    '前端API开发规则.md',
    '前端查询表单规则.md',
    '前端模块开发规则.md',
    '前端表单运行时规则.md',
    '前端页面上传规则.md',
    '前端页面开发规则.md',
    '前端页面操作规则.md',
    '前端页面校验规则.md',
    '表单字段三段式分组与排序规范.md',
    '页面开发与页面展示设置专题.md',
  ]);
  if (normalized.startsWith('frontend/admin/') && frontendRules.has(name))
    return true;
  if (
    /(?:secrets?|credentials?|passwords?|tokens?|\.env|\.pem|\.key)(?:[.\-_]|$)/i.test(
      name,
    )
  )
    return false;
  if (
    /验收记录|验证输出|安全审计|测试报告|迁移|发布说明|部署|运维|任务清单|日志|截图/.test(
      name,
    )
  )
    return false;
  if (/(?:^|\/)openspec\//.test(normalized))
    return (
      /\/(?:design|proposal|business-binding-design|definition-json-schema)\.md$/i.test(
        normalized,
      ) || /\/specs\/.*\.md$/i.test(normalized)
    );
  return (
    /^(?:design|proposal)\.md$/i.test(name) ||
    /(?:设计|方案|实现|模块说明|功能说明|使用手册|用户手册|使用指南|开发指南|开发规范|发布包文档分类与交付规范).*\.md$/.test(
      name,
    )
  );
}

export function collectReferenceDocuments(root, adminRoot) {
  const result = new Map();
  function add(source, target) {
    if (isReferenceDocument(target)) result.set(target, source);
  }
  function walk(dir, prefix) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const source = resolve(dir, entry.name);
      const target = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!excludedDirectory.test(entry.name)) walk(source, target);
      } else if (entry.isFile()) add(source, target);
    }
  }
  for (const [base, prefix] of [
    [root, ''],
    [adminRoot, 'frontend/admin'],
  ]) {
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md'))
        add(
          resolve(base, entry.name),
          prefix ? `${prefix}/${entry.name}` : entry.name,
        );
    }
  }
  walk(resolve(root, 'docs'), 'docs');
  walk(resolve(root, 'openspec'), 'openspec');
  walk(resolve(adminRoot, 'docs'), 'frontend/admin/docs');
  return [...result].toSorted(([a], [b]) => a.localeCompare(b));
}

export function syncPackageDocuments(
  packageRoot,
  { checkOnly = false, root = projectRoot, adminRoot = frontendRoot } = {},
) {
  const manifest = JSON.parse(
    readFileSync(resolve(packageRoot, 'package.json'), 'utf8'),
  );
  const publishFiles = new Set(manifest.files || []);
  publishFiles.add('docs');
  const normalizedPublishFiles = [...publishFiles];
  if (
    JSON.stringify(manifest.files || []) !==
    JSON.stringify(normalizedPublishFiles)
  ) {
    // 只读校验不得修改包声明，即使发现尚未加入 docs 也只报告差异。
    if (checkOnly)
      throw new Error(
        `发布文档未同步: ${resolve(packageRoot, 'package.json')}`,
      );
    manifest.files = normalizedPublishFiles;
    writeFileSync(
      resolve(packageRoot, 'package.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
  }
  const docs = resolve(packageRoot, 'docs');
  const reference = resolve(docs, 'project-reference');
  const sources = collectReferenceDocuments(root, adminRoot);
  // 两端从相同的受控清单取文件，避免复制整个发布记录目录。
  const kit = JSON.parse(
    execFileSync(
      'python3',
      ['-B', resolve(root, 'scripts/verify-downstream-docs.py'), '--list'],
      { encoding: 'utf8' },
    ),
  );
  const workflow =
    '所有子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md) 和 [开发规范总索引](docs/00-开发规范总索引.md)，统一执行 Git、OpenSpec 和 AI Agent 工作流程。按[接入手册](docs/manual/downstream.md)配置根入口和检查工具。';
  // 已发布包的 Agent 入口由同一模板生成，重新构建不能丢失直接使用指南链接。
  const usageDocuments = {
    '@vben/runtime':
      '公开入口与使用方式见 [运行时使用指南](docs/运行时使用指南.md)。',
    '@levin/bpm-designer':
      '[工作流设计器使用指南](docs/工作流设计器使用指南.md) 说明组件入口、受支持节点、宿主候选数据边界和最小验证。\n\n[流程设计器设计与实现](docs/流程设计器设计与实现.md) 说明版本化配置、组件边界、条件与业务操作参数契约。',
    '@levin/bpm-runtime-ui':
      '[工作流执行界面使用指南](docs/工作流执行界面使用指南.md) 说明业务面板、办理轮次、节点动作、权限边界与最小验证。',
    '@levin/admin-framework':
      '页面展示设置：[用户手册](docs/page-display-settings-user-guide.md)、[设计](docs/form-choice-design.md)、[实现](docs/form-choice-implementation.md)。\n\n全局选择器 Header 与授权契约见 [docs/global-selector-header-contract.md](docs/global-selector-header-contract.md)；业务应用公共启动入口及界面偏好加载见 [docs/admin-bootstrap.md](docs/admin-bootstrap.md)。\n\n个人消息服务与可信来源导航：[接入指南](docs/personal-message-integration.md)。\n\n默认管理员强制改密：[接入指南](docs/initial-password-change.md)。\n\nAPI 属性组权限的轻量分配、后端元数据契约与保存语义见 [属性组授权接入指南](docs/api-attribute-group-permissions.md)。\n\n公共 CRUD 新增时生成的隐藏必需字段见 [CRUD 隐藏字段提交指南](docs/crud-create-hidden-fields.md)。\n\n标准删除确认框的业务说明见 [CRUD 删除确认说明](docs/crud-delete-confirmation.md)。\n\n标准 CRUD 标签缓存接入与失效边界见 [标签缓存接入指南](docs/crud-tab-cache.md)。\n\n标准 CRUD 帮助入口注册与权限边界见 [帮助入口接入指南](docs/crud-help-action.md)。\n\n标准 CRUD 详情字段开发期声明、排序及检查见 [详情字段使用指南](docs/crud-detail-static-fields.md)。\n\n标准 CRUD 金额字段的四位分组、默认单位和页面覆盖见 [金额展示使用说明](docs/crud-money-display.md)。\n\n标准 CRUD 本地下拉的文本、拼音与首字母搜索见 [本地选项搜索使用说明](docs/crud-local-search.md)。\n\n实现 EditableObject 的实体在标准 CRUD 中的超管可见性与编辑规则见 [EditableObject 标准 CRUD 使用说明](docs/crud-editableobject-access.md)。\n\n紧凑列表的表头固定列图标与临时收展见 [紧凑表格固定列使用指南](docs/crud-compact-fixed-columns.md)。\n\n公共 CRUD 的当前页表头拖动、列宽边界及刷新恢复见 [临时列宽使用指南](docs/crud-temporary-column-resize.md)。\n\n公共 CRUD 导入导出与 XLSX：[使用指南](docs/公共CRUD导入导出使用指南.md)、[设计](docs/公共CRUD导出设计.md)、[实现说明](docs/公共CRUD导出实现说明.md)、[开发指南](docs/公共CRUD导出开发指南.md)。\n\n本地长期与临时上传 API 见 [本地文件上传 API 使用指南](docs/local-file-storage-upload.md)。',
    '@vben/layouts':
      '顶部通知计数、来源导航与显式已读事件：[通知组件使用说明](docs/notification.md)。\n\n侧栏、系统主题与本地收藏：[使用说明](docs/sidebar-interactions.md)。',
    '@levin/oak-base-admin':
      '[页面展示设置用户手册](src/modules/com_levin_oak_base/help-content/page-display-settings-guide.md) 可在文档中心和 AI 助手中检索。\n\n[租户站点登录组织范围指南](docs/tenant-site-org-login.md)说明登录组织范围与验证步骤。\n\n[新租户管理员创建指南](docs/tenant-admin-creation.md)说明管理员创建与验证步骤。\n\n[用户个性化设置使用指南](docs/用户个性化设置使用指南.md)说明本人范围、加载失败恢复与操作步骤。\n\n工作流页面、业务详情与节点办理接入见 [工作流页面使用说明](docs/workflow-pages.md)。具名数据范围验收与集成边界见 [docs/named-scope-variable-acceptance.md](docs/named-scope-variable-acceptance.md)；界面设置范围、历史与租户站点覆盖见 [docs/ui-setting-management.md](docs/ui-setting-management.md)。\n\n邮件、个人消息、支持邮箱、工单与通知投递：[工作台使用指南](docs/communication-workbench.md)。\n\n系统内工单：[设计](docs/internal-ticket-workbench-design.md)、[实现与扩展](docs/internal-ticket-workbench-implementation.md)。\n\n服务插件的单选/多选供应商配置与 OAuth 登录、绑定入口见 [供应商选择模式接入指南](docs/provider-selection-modes.md)。\n\n电子合同模板、商户服务开通与签署入口见 [电子合同使用指南](docs/electronic-contract-template.md)。\n\n标准 CRUD 标签状态保留见 [标签状态使用说明](docs/crud-tab-state.md)。\n\n领域模型定义、字段管理与动态记录使用见 [数据模型管理页面指南](docs/data-model.md)。\n\n法律主体、合作伙伴一对多关系和电子发票合作关系选择见 [法律主体与合作伙伴页面接入指南](docs/partner-legal-subject-relations.md)。\n\n客户、供应伙伴与渠道伙伴的 [快捷添加使用指南](docs/快捷添加客户与伙伴使用指南.md) 说明主体查询、人工补录、管理员账号与失败回滚。\n\n快捷添加的 [设计](docs/快捷添加客户与伙伴设计.md)、[实现说明](docs/快捷添加客户与伙伴实现说明.md) 和 [开发指南](docs/快捷添加客户与伙伴开发指南.md) 说明界面决策、接口落点与扩展边界。',
  };
  const usageDocument =
    usageDocuments[manifest.name] ??
    (existsSync(resolve(docs, '聚合包使用指南.md'))
      ? '聚合包公开入口见 [使用指南](docs/聚合包使用指南.md)。'
      : '');
  let indexedUsageDocument = usageDocument;
  if (manifest.name === '@levin/admin-framework') {
    indexedUsageDocument = usageDocument.replace(
      'API 属性组权限的轻量分配、后端元数据契约与保存语义见 [属性组授权接入指南](docs/api-attribute-group-permissions.md)。',
      'API 属性组权限的轻量分配、后端元数据契约与保存语义见 [属性组授权接入指南](docs/api-attribute-group-permissions.md)。\n\n字段契约按需加载见 [设计](docs/data-attr-shards-design.md)、[实现说明](docs/data-attr-shards-implementation.md) 和 [使用与二次开发指南](docs/data-attr-shards-usage.md)。',
    );
    indexedUsageDocument += '\n\n列表标签化显示：[使用与集成指南](docs/list-beautify-guide.md)、[设计](docs/list-beautify-design.md)、[实现说明](docs/list-beautify-implementation.md)。';
    indexedUsageDocument +=
      '\n\nAPI 方法权限的服务级默认值与覆盖规则见 [服务权限默认值使用指南](docs/service-permission-defaults.md)。';
    indexedUsageDocument +=
      '\n\n默认主动加密路径及协议边界见 [使用指南](docs/url-acl-default-crypto-paths.md)。';
    indexedUsageDocument +=
      '\n\n租户公共记录：[使用指南](docs/crud-tenant-public-records.md)、[设计](docs/crud-tenant-public-records-design.md)、[实现说明](docs/crud-tenant-public-records-implementation.md)、[开发指南](docs/crud-tenant-public-records-development.md)。';
    indexedUsageDocument +=
      '\n\n平台公共角色只读权限查看见 [使用指南](docs/platform-role-permission-readonly.md)。';
  } else if (manifest.name === '@levin/oak-base-admin') {
    indexedUsageDocument = `字段契约分片的入口、使用和二次开发见 [字段契约按需加载指南](docs/data-attr-shards.md)。\n\n${usageDocument}`;
  }
  // 生成包入口时保留权限指南和在线帮助的使用入口。
  if (manifest.name === '@levin/admin-framework') {
    indexedUsageDocument +=
      '\n\n[权限变化、角色来源与刷新说明](docs/api-scoped-attribute-grants.md)\n\n[统一权限入口与操作字段判断](docs/authorization-context.md)\n\n[AI 助手统一索引与按需加载](docs/ai-agent.md#统一索引入口)\n\n[AI 助手使用与本机 Codex 连接](docs/ai-agent.md)';
  } else if (manifest.name === '@levin/oak-base-admin') {
    indexedUsageDocument +=
      '\n\n[权限变化、角色来源与刷新说明](docs/role-permission-preview.md)\n\n[用户与角色普通资料编辑指南](docs/profile-authorization-edit.md)';
  }
  const frameworkGuides =
    manifest.name === '@levin/admin-framework'
      ? '\n\n[表头排序与虚拟列映射](docs/crud-sort-settings.md)\n\n[公共 CRUD 耗时操作与按钮防重](docs/crud-layout.md#耗时操作的防重与进度条)\n\n[公共 CRUD 查询、详情与表单布局](docs/crud-layout.md)\n\n页面展示设置与助手操作：[使用说明](docs/page-display-setting-record.md)、[设计](docs/page-display-agent-design.md)、[实现](docs/page-display-agent-implementation.md)。'
      : '';
  const moduleGuide =
    manifest.name === '@levin/oak-base-admin'
      ? '\n[模块文档索引（用户与开发者）](docs/modules/README.md)\n'
      : '';
  const deliveryLinks =
    manifest.name === '@levin/admin-framework' ? `
网页助手[最小参数与续读](docs/ai-agent.md#网页助手工具协议)、[设计](docs/ai-agent-interaction-design.md#模型可见协议)和[实现](docs/ai-agent-interaction-implementation.md#工具契约和局部观察)。

网页助手[待确认事项与未完成成果](docs/ai-agent.md#待确认事项与未完成成果)、[人工决定与成果边界](docs/ai-agent-interaction-design.md#人工决定与成果边界)及[续办机制](docs/ai-agent-interaction-implementation.md#续办机制)。

网页助手[自动续办](docs/ai-agent.md#上下文不足时自动续办)、[会话边界](docs/ai-agent-interaction-design.md#模型会话和任务的边界)和[交接实现](docs/ai-agent-interaction-implementation.md#上下文交接与参数恢复)。

- [核对交接成果](docs/ai-agent.md#核对交接成果) · [成果与工作副本](docs/ai-agent-interaction-design.md#成果与工作副本) · [交接证据验证](docs/ai-agent-interaction-implementation.md#交接证据验证)

- [工作状态去重与兼容性](docs/ai-agent-interaction-implementation.md#工作状态去重)

- [保护停止后的结果](docs/ai-agent.md#保护停止后的结果) · [换段与保护答复](docs/ai-agent-interaction-implementation.md#换段与保护答复)

- [敏感字段设置](docs/ai-agent.md#敏感字段设置) · [字段规则实现](docs/ai-agent-interaction-implementation.md#字段规则)

- [本地编辑器取消与重开](docs/ai-agent-interaction-implementation.md#本地编辑器取消与重开)
` :
    manifest.name === '@levin/oak-base-admin' ? `
[成员管理用户手册](docs/modules/member-management-user.md#核对结果与排错)说明如何核对成员资料、排查查询范围和区分只读权限。

[网页模型上下文不足](docs/ai-agent-business.md#网页模型上下文不足)说明长任务续办与安全限制。

- [助手字段可见性](docs/report-center.md#助手字段可见性)

- [多维统计与排行](docs/report-center.md#多维统计与排行) · [报表管理用户指南](docs/modules/report-definition-user.md#多维统计与排行)

- [快捷统计与编辑边界](docs/report-center-development.md#快捷统计与编辑边界)
` :
    '';
  const manualEntry =
    manifest.name === '@levin/oak-base-admin'
      ? '[客户端应用与对接参数复制](docs/modules/client-app-user.md) · [页面帮助](src/modules/com_levin_oak_base/help-content/guide-client-app-user.md) · [第三方应用 API 接入指南](docs/pages/com_levin_oak_base/client-app/第三方应用API接入指南.md)\n\n' +
        '[组织机构操作](src/modules/com_levin_oak_base/help-content/guide-org-structure-user.md)和[开发说明](src/modules/com_levin_oak_base/help-content/guide-org-structure-dev.md)覆盖简版表单、组织归属和成员导航。\n\n' +
        '报表前端必须遵守[统计计算边界](docs/report-center-development.md#统计计算边界强制)。\n\n' +
        '[服务插件配置和分步检查](docs/服务插件配置指南使用说明.md)\n\n' +
        '[工作流草稿、节点通知与审批](docs/ai-agent-business.md#用对话设计流程和节点通知)\n\n' +
        '[AI 助手业务指南](docs/ai-agent-business.md#通过助手配置服务插件)说明服务插件的目录查询、范围选择和表单保存。\n\n' +
        '[复杂报表对话示例](docs/ai-agent-business.md#复杂报表对话示例)\n\n' +
        '[域名与验证码插件指南](src/modules/com_levin_oak_base/help-content/domain-provider-guide.md)说明免费域名标识、供应商申请条件和已有域名的解析管理。\n\n' +
        '[系统使用手册](src/modules/com_levin_oak_base/help-content/system-user-manual.md)包含租户自定义菜单的复制新增操作及权限说明。\n\n'
      : '';
  const interfaceScaleDocument =
    manifest.name === '@levin/admin-framework'
      ? '\n\n界面缩放与 REM 的设置和本地偏好见 [使用指南](docs/interface-scale.md)。'
      : '';
  const profileDocuments = {
    '@levin/admin-framework':
      '\n\n个人中心手机布局与操作见 [使用指南](docs/profile-mobile.md)。',
    '@vben/common-ui':
      '\n\n个人中心组件响应式布局与接入方式见 [组件指南](docs/profile-component.md)。\n\n单色与多色渐变选择：[使用手册](docs/color-picker.md)、[设计](docs/color-picker-design.md)、[实现](docs/color-picker-implementation.md)。',
  };
  const profileDocument = profileDocuments[manifest.name] || '';
  const roleAssignmentDocument =
    manifest.name === '@levin/oak-base-admin'
      ? '\n\n用户角色分配和选项刷新见 [使用指南](docs/role-assignment-refresh.md)。'
      : '';
  const helpCenterDocument =
    manifest.name === '@levin/oak-base-admin'
      ? '\n\n右上角在线文档入口、文档命名和构建登记见 [文档中心使用指南](docs/文档中心使用指南.md)。'
      : '';
  const selectorDocument =
    manifest.name === '@levin/admin-framework'
      ? '\n\n标准 CRUD 租户与组织选择及查询联动见 [用户与组织选择器使用指南](docs/components/user-org-selector.md) 和 [第三方用户手册](src/framework-commons/docs/第三方用户手册.md)。'
      : '';
  const summaryEditorDocuments =
    manifest.name === '@levin/admin-framework'
      ? '\n\n页面组织和用户摘要见 [页面摘要指南](docs/page-user-org-summary.md)。\n\nJSON Schema 编辑器见 [编辑器使用指南](docs/json-schema-editor-reference.md)。'
      : '';
  const invitationDocument =
    manifest.name === '@levin/oak-base-admin'
      ? '\n\n邀请链接查看租户筛选与签发权限边界见 [邀请链接使用指南](docs/invitation-registration.md)。'
      : '';
  const reportDocument =
    manifest.name === '@levin/oak-base-admin'
      ? '\n\n报表中心：[使用指南](docs/report-center.md)、[设计](docs/report-center-design.md)、[实现说明](docs/report-center-implementation.md)、[开发指南](docs/report-center-development.md)。'
      : '';
  function output(path, content) {
    const expected = Buffer.isBuffer(content) ? content : Buffer.from(content);
    if (checkOnly) {
      if (!existsSync(path) || !readFileSync(path).equals(expected))
        throw new Error(`发布文档未同步: ${path}`);
    } else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, expected);
    }
  }
  if (!checkOnly) {
    rmSync(resolve(docs, 'frontend-rules'), { recursive: true, force: true });
    rmSync(reference, { recursive: true, force: true });
  }
  if (manifest.name === '@levin/oak-base-admin') {
    // 保持对外原文，不改写代码块、签名样例或链接。
    output(resolve(packageRoot, 'docs/pages/com_levin_oak_base/client-app/第三方应用API接入指南.md'), readFileSync(resolve(root, 'docs/第三方应用API接入指南.md')));
  }
  for (const file of kit) {
    output(
      resolve(docs, file),
      readFileSync(resolve(root, 'docs/release', file)),
    );
  }
  output(resolve(reference, '.gitignore'), '*\n');
  output(resolve(reference, '.npmignore'), '');
  output(
    resolve(docs, '.gitignore'),
    [...kit, 'project-reference/'].map((file) => `/${file}\n`).join(''),
  );
  output(resolve(docs, '.npmignore'), '');
  const inventory = [];
  for (const [path, source] of sources) {
    const content = readFileSync(source);
    output(resolve(reference, path), content);
    inventory.push({
      path,
      bytes: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    });
  }
  output(
    resolve(reference, 'manifest.json'),
    `${JSON.stringify(inventory, null, 2)}\n`,
  );
  output(
    resolve(reference, 'INDEX.md'),
    `# 发布方项目参考资料\n\n背景资料不替代强制开发流程。子项目必须遵循 [模块开发规范](../MODULE-DEVELOPMENT-STANDARD.md)。发布、验收、审计、迁移、部署、运维和执行记录不随包提供。\n\n完整文件及 SHA-256 清单：[manifest.json](manifest.json)。\n\n${inventory.map(({ path }) => `- [${path}](${encodeURI(path)})`).join('\n')}\n`,
  );
  output(
    resolve(packageRoot, 'AGENTS.md'),
    `# Published Package AGENTS.md\n\n${manualEntry}<INSTRUCTIONS>${frameworkGuides}\n本文件随 ${manifest.name} npm 发布包分发。\n\n${workflow}\n\n${indexedUsageDocument}${interfaceScaleDocument}${profileDocument}${roleAssignmentDocument}${selectorDocument}${summaryEditorDocuments}${invitationDocument}${reportDocument}${helpCenterDocument}\n\n[项目设计和开发参考资料](docs/project-reference/INDEX.md) 为非规范性参考，不构成下游项目的强制要求。\n</INSTRUCTIONS>\n${moduleGuide}${deliveryLinks}`,
  );
  const readmePath = resolve(packageRoot, 'README.md');
  let readme = existsSync(readmePath)
    ? readFileSync(readmePath, 'utf8')
    : `# ${manifest.name}\n`;
  if (!readme.includes('docs/project-reference/INDEX.md')) {
    readme +=
      '\n## 模块开发与设计资料\n\n[项目设计和开发参考资料](docs/project-reference/INDEX.md) 提供发布方的设计、需求及规则背景，不构成下游强制约束。\n';
  }
  readme = readme.replace(
    '使用本模块的子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md)。[项目设计和开发参考资料]',
    '[项目设计和开发参考资料]',
  );
  if (!readme.includes(workflow)) {
    readme = readme.replace(
      /^(# [^\n]+\n)/,
      (heading) => `${heading}\n${workflow}\n`,
    );
    if (!readme.includes(workflow)) readme = `${workflow}\n\n${readme}`;
  }
  output(readmePath, readme);
  return inventory;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const inventoryIndex = args.indexOf('--inventory');
  let roots = [process.cwd()];
  if (inventoryIndex !== -1)
    roots = JSON.parse(
      readFileSync(resolve(args[inventoryIndex + 1]), 'utf8'),
    ).map(({ path }) => resolve(frontendRoot, path));
  else if (args.includes('--all'))
    // 与发布器使用同一公开包清单，避免只检查两个业务包。
    roots = execFileSync(
      process.execPath,
      [
        resolve(frontendRoot, 'scripts/publish-packages.mjs'),
        '--list',
        '--no-version-sync',
      ],
      { cwd: frontendRoot, encoding: 'utf8' },
    )
      .trim()
      .split(/\r?\n/)
      .map((line) => resolve(frontendRoot, line.split('\t')[1]));
  for (const packageRoot of roots) {
    const files = syncPackageDocuments(packageRoot, { checkOnly });
    console.log(
      `${checkOnly ? 'Checked' : 'Synced'} ${files.length} reference documents for ${relative(frontendRoot, packageRoot)}`,
    );
  }
}
