# 列表美化显示实现说明

使用和三参数示例见 [使用指南](list-beautify-guide.md)，边界与决策见 [设计](list-beautify-design.md)。消费者从包根或公开 framework-commons 入口导入，不引用内部源码路径作为运行入口。

子项目可在自身项目维护同签名默认方法的替代实现，通过现有页面覆盖、自定义列表或单元格 slot 调用，并按返回描述自行渲染。默认组件仍使用默认方法，不提供隐式同名函数覆盖；具体示例和约束见 [子项目必要覆盖](list-beautify-guide.md#子项目必要覆盖)。

`list-beautify.ts` 集中维护列类型、默认资格、40 预设注册表、三类状态色池、组合哈希和首字处理。`getListBeautifyPreset(columnName, columnValue, columnType)` 返回样式描述，布尔返回固定语义，非布尔返回色池内索引；columnType 取 boolean/enum/dictionary/other，静态选项归 enum。

`ListBeautifyCell` 消费该描述并只读渲染；`list-beautify.css` 是唯一色种子与主题混色入口。公开的 `getListBeautifyColumnType` 可解析已有字段配置，`resolveListBeautifyMode` 执行默认与列覆盖，`getListNameInitial` 使用可见字素。多个公开入口直接转导出同一绑定。

公共列表在已有脚本、slot、快捷操作与专用资源展示边界内接入。原选项加载和格式化逻辑继续负责标签文案，原始值用于哈希；操作日志提示继续复用原时间线。新设置通过现有页面展示设置 JSON 预览、上传与回读，不新增后端表或接口。设置抽屉及助手白名单使用相同枚举值；旧配置缺少属性仍按 default。

验证应覆盖两级开关、旧记录回读、三参数类型、布尔跨列固定、两态枚举、数字字典文案、状态包含匹配与否定、非状态无点、名称字素、多值摘要、主题与公开入口身份；并检查实际列表、原链接/文件/快捷动作及纯文本导出。新增包版本前须构建和检查 tarball 中的源码、Vue/CSS、声明及本组三份文档。本说明不表示所有历史自定义列表已自动接入，也不表示源码更新已经完成构件发布。
