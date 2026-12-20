# AI 助手、工作流与复杂报表发布记录

1. 6.1.0 配套，以 3889cd4c 为已发布基线，6d4a7540 为功能及版本准备提交。使用标准 publish:packages 的 --since 参数发布到项目 npm 私服。框架和基础业务包包含功能变更，设计器与运行时因精确内部依赖随同更新。
2. @levin/admin-framework、@levin/bpm-designer、@levin/bpm-runtime-ui 均为 6.1.3，@levin/oak-base-admin 为 6.1.4。实际四个压缩包的清单、内部版本、文档、导出及独立消费者门禁通过，四包均收到上传成功响应。未部署应用。
3. 两端按实际接口重导字段声明，覆盖 962 个基础接口及 74 个报表接口。联动核对 1173 个静态助手候选，180 个有技能映射，运行时复验当前主体权限。未开放的接口不能因扫描成功获得执行权限。
4. 主工作树 118 个测试文件共 1170 项通过，应用及业务包类型检查通过。已验证本机模型对虚拟目录逐份生成十二类报表配置和三轮接续修改。未验收真实供应商全链路、实际扣费、电子签章、全部格式的嵌套配置对等或第二台物理设备。
5. 使用说明见[助手业务指南](../../packages/business/oak-base-admin/docs/ai-agent-business.md)、[报表中心](../../packages/business/oak-base-admin/docs/report-center.md)及[工作流](../../packages/business/oak-base-admin/docs/workflow-pages.md)。先更新后端配套构件再启用新功能，插件审批默认关闭。
