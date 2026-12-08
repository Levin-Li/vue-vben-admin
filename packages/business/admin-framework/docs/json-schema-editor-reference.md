# JSON Schema 编辑器属性引用使用指南

## 根数组与集合编辑

Schema的根类型可以是`array`。对象数组复用集合编辑控件，点击“新增一项”后填写各项字段，可编辑或删除指定项目；已有数组在内联和弹窗模式下都保持数组类型及原有内容。字段的初始值应使用`[]`，不需要额外套一层对象。

纯常量或枚举的`oneOf`/`anyOf`显示为选择框，选择后保存实际值；没有默认值时，不会仅在界面伪装成已选首项。包含对象属性的分支继续使用分支表单。编辑器返回自然JSON值；具体业务接口需要的编码由页面按其契约转换。

内联模式设置`jsonSchemaInline: true`，默认模式通过弹窗编辑。业务必填集合应在标准CRUD字段上声明`required`及对应校验，提供说明并阻止空集合提交；公共组件不会代替业务声明猜测目标数量。

## 入口与前置条件

实体文本字段或 JSON 字段标注 `@JsonSchemaEditor(jsonSchema = ":xxx")`。文本字段使用 `@JdbcTypeCode(SqlTypes.LONGVARCHAR)`，JSON 字段使用 `@JdbcTypeCode(SqlTypes.JSON)`。开发公共 CRUD 页面时，开发者查看后端注解，将 `jsonSchemaEditor: true` 与 `jsonSchema: ':xxx'` 写入静态字段配置。页面运行时不扫描 Java 注解，只根据字段配置解析当前记录的 Schema 来源。

无参数的 `@JsonSchemaEditor` 仍有注解类型默认值 `:jsonSchemaEditor`。页面应核对具体业务契约：合作伙伴 `exInfo` 显式引用同层普通字符串 `exInfoEditor`；页面配置启用 `jsonSchemaFallbackToEmbedded`，只有引用值缺失时回退 JSON 内容中的 `@JsonSchema` / `JsonSchema`，非空无效配置不回退。

## 外层说明与内部属性说明

`@JsonSchemaEditor` 声明编辑器及其 Schema 来源；字段的 `@Schema(title, description)` 描述外层业务字段。页面开发者应根据这些元数据显式配置字段 `label`、`help`、`jsonSchemaEditor` 和所需的 Schema 来源、布局，而不能假定浏览器会自动读取 Java 注解。

编辑器内每个属性的标签和提示来自实际 JSON Schema 中该属性的 `title` 和 `description`。如果 Schema 由 Java 类型生成，应为对应模型字段提供中文 `@Schema(title, description)` 并核对生成结果；如果使用内嵌 Schema，则在 `properties` 中直接填写。外层 `help` 应说明字段用途、如何提供 Schema 及无 Schema 时的普通 JSON 回退，不能代替内部属性的说明。字段权限、提交校验及敏感信息保护仍由既有服务端规则控制。

合作伙伴 `exInfo` 可使用以下虚构示例：

```json
{
  "@JsonSchema": {
    "type": "object",
    "properties": {
      "partnerCode": {
        "type": "string",
        "title": "伙伴编码",
        "description": "填写本系统内部使用的伙伴业务编码。"
      }
    },
    "required": ["partnerCode"]
  },
  "partnerCode": "DEMO-001"
}
```

有扩展信息字段读写权限时，先在新增或编辑页面的“扩展信息”中保存示例 JSON，再重新打开，确认结构化表单显示“伙伴编码”及其说明，并确认值和 `@JsonSchema` 均保留。未提供有效 Schema 时回退普通 JSON 编辑器。不要将真实密钥或个人资料写入示例，接口仍会独立检查租户、记录和字段权限。

## 取值顺序

页面显式配置的 Schema 来源优先于字段 JSON 内容中的 `@JsonSchema` / `JsonSchema`，包括类名、URL、内联 Schema 及 `:xxx` 引用。非空显式来源无法解析时使用普通 JSON 编辑器，不由数据中的其他来源静默覆盖；可解析的来源加载失败时显示错误并阻止提交。没有显式来源时，使用 JSON 内有效的自描述 Schema 值。

显式来源为 `:xxx` 时按以下顺序解析：

1. 读取当前记录中与目标字段同层的自有 `xxx` 属性。值可以是 `class:` Java 类型、`url:` 地址或内联 JSON Schema。
2. 同层值缺失、为空或无效时，读取目标字段 JSON 对象内容中的自有 `xxx` 属性。目标字段为 JSON 文本时，先将文本解析为 JSON 对象。
3. 两处均无有效来源时默认显示普通 JSON 编辑器；若字段显式启用 `jsonSchemaFallbackToEmbedded` 且引用值均为空，则读取 JSON 中的自描述 Schema。显式 `:xxx` 引用优先于字段内容中的通用 `@JsonSchema` / `JsonSchema` 元数据。

`xxx` 只能是安全的单层属性名；不支持 `:a.b`、方法调用或表达式。Schema 加载失败时，结构化编辑器不得提交未通过校验的数据。

## 示例

```java
@JdbcTypeCode(SqlTypes.JSON)
@JsonSchemaEditor(jsonSchema = ":configEditor")
JSONObject configData;
```

```ts
{
  key: 'configData',
  type: 'json',
  jsonSchemaEditor: true,
  jsonSchema: ':configEditor',
}
```

记录的 `configEditor` 可直接提供 Schema 来源；若不存在，则 `configData.configEditor` 可提供来源。字段和记录的可编辑性、更新接口权限仍由页面与服务端原有规则决定。

## 最小验证

分别用同层 `configEditor`、仅 `configData.configEditor` 和两处均缺失的记录打开编辑操作，确认前两者渲染对应结构化表单，最后一者显示普通 JSON 编辑器；保存后核对目标字段的 JSON 结构和原有权限约束。
