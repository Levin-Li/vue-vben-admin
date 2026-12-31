# 开发人员报表配置 Demo

本页用于评审开发人员配置交互，使用固定模拟目录，无需登录、数据库或第三方依赖。SQL / JPQL 只展示结构，不执行查询，也不保存业务配置。正式报表入口不受影响。

## 打开与操作

在前端仓库根目录运行：

```sh
python3 -B -m http.server 5193 --bind 127.0.0.1 --directory report-center-preview/developer-demo
```

浏览器打开 `http://127.0.0.1:5193/`。这是纯静态文件预览，无需启动前端编译服务器。

- 左侧选择主表或关联对象，主表可选择实体或物理表。添加关联默认 LEFT JOIN、一条条件；请自行指定匹配字段，默认字段仅为待编辑示例。
- 条件编辑器的“＋ 条件”添加同层条件，“＋ 节点”添加子组。每层选择“与”或“或”，点“取反”会在单条条件或整组外增加“非”父节点，点“取消取反”恢复。比较方式使用中文名称，SQL 和 JPQL 预览仍使用原操作符。
- WHERE、HAVING 与 CASE 页签分别编辑对应草稿，开启右上角勾选后纳入查询预览。关闭时保留草稿。
- HAVING 启用汇总模式，选择分组字段，支持 COUNT 和金额 SUM。启用汇总后 CASE 字段需使用当前分组字段或聚合指标，否则预览显示未完成。
- CASE 每个 WHEN 使用同一条件组件，THEN 和 ELSE 支持文本、数字、字段、NULL；上下箭头改变分支优先级，按第一个满足的分支返回结果。
- 对象别名修改自动更新引用。删除或更换被引用的关联对象会被阻止，包括未启用草稿中的引用；先清除相关引用再操作。切换主表会重置关联和条件。
- 空组、缺失字段、无效数字显示未完成提示，复制按钮禁用。页面输入不执行；查询预览不能直接作为生产查询接口。

## SQL / JPQL 预览

右侧“查询语言”可以切换 SQL / JPQL。同一条件树通过 [query-language.mjs](query-language.mjs) 的字段映射输出列名或属性名，例如 `u.org_id` 与 `u.orgId`；文本常量不做字符串替换。

SQL 使用模拟表名，JPQL 使用模拟实体名。JPQL 演示依据 [Jakarta Persistence 3.2 规范](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2.html)，仅支持实体范围 LEFT / INNER JOIN ON；RIGHT / FULL JOIN 及没有实体映射的纯表会显示未完成并禁用复制。此 Demo 未调用持久化提供器验证或执行语句。

## 条件组件复用

统一实现位于 [components/condition-builder.mjs](components/condition-builder.mjs)，语言无关的条件树与表达式函数位于 [model.mjs](model.mjs)，ON / WHERE / HAVING / WHEN 均使用同一个 `condition-builder`，不包含页面专属持久化。该入口属于 Demo 组件，还未发布为生产 npm 包。

```js
import './components/condition-builder.mjs';
import { group, rule } from './model.mjs';

const editor = document.createElement('condition-builder');
document.body.append(editor);
editor.config = {
  fields: [{ value: 'u.id', label: 'u.id · 用户 ID' }],
  value: group([rule('u.id', '10', 'number', '>')]),
};
editor.addEventListener('condition-change', (event) => {
  // 调用方持有结构化树，决定使用场景与保存策略。
  const tree = event.detail.value;
  console.log(tree);
});
```

条件组：`{type:'group', id, logic:'AND'|'OR', not:boolean, children:[]}`。
条件项：`{type:'rule', id, not, left, op, rightKind:'field'|'text'|'number', right}`。
字段值必须来自调用方可信目录，IN 使用逗号分隔的同类型值；复杂逗号文本列表、任意 SQL 表达式、子查询、CASE 嵌套结果与数据库三值逻辑执行不在本 Demo 范围。

运行模型验证：

```sh
node --test report-center-preview/developer-demo/model.test.mjs
```

需求及交互设计记录在配套后端 `openspec/changes/c20261230-1840-report-developer-demo/`，通过根规则索引可达。
