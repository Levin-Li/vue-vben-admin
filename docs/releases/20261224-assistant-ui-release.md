# 助手界面操作与报表配套发布

1. 发布当前 6.1.0 分支已完成能力。前端基线 a6f32a43，后端基线 cb4c30d12，使用标准发布入口。后端沿用用户当前 revision 6.1.0-SNAPSHOT。
2. 包含统一任务回读、侧栏实际点击、控件关联识别和连续步骤折叠，以及自上次发布以来已合入的主题和布局调整。
3. 前端候选为 foundation 6.1.2、ui 6.1.4、layouts 6.1.5、admin-framework 6.1.15、oak-base-admin 6.1.17，其余包保持原版本。
4. 后端变化限于 report-impl。单模块 clean deploy 因产物检查需要 entities 本地 JAR 失败，未上传，按规则执行根目录一次 clean deploy 回退。
5. 无新增数据库迁移，未部署站点。实际结果如下。

8. npm 标准发布器全部候选的真实 tarball、文档和独立消费者生产构建通过，5 次上传成功。未另行查询已成功的私服版本。

| npm 包 | SHA-256 |
| --- | --- |
| levin-admin-framework-6.1.15.tgz | 5e343f80f20456a9729075be93f544f323cb8db4ebbdea748774a79353c18b5e |
| levin-oak-base-admin-6.1.17.tgz | 6d72158384ec974ac7c96fe645eecacd394f2d7214c30b308e9bf2b5e79d6d8c |
| vben-core-foundation-6.1.2.tgz | 7ecbe6570a426b2b223816589962c52dda92bf6628e46481cab71cde7f36cc44 |
| vben-core-ui-6.1.4.tgz | 0de6baf27d29cd49c8c76340057b9d98ed35f6b47fe6d341496ae60fec7fb431 |
| vben-layouts-6.1.5.tgz | 5687ac5e79d166d750d95973c66ceae0cb47b2f0c91900853a708b1e8f8b2107 |
