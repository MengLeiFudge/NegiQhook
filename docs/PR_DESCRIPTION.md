## Summary

修复无头启动、OneBot 消息与群事件、媒体处理和反向 WebSocket 重连，附可独立运行的协议端回归测试。

```text
QQ native callbacks
  -> normalize messages / membership / downloads
  -> store exact message and reply locations
  -> OneBot v11 / Satori
  -> bot framework

WebSocket timeout -> close exactly once -> reconnect -> resume actions
```

- 修复官方客户端下载临时链接、无头入口及实例停止残留。
- 修复私聊目标判定、单人提及、图片与文件引用、合并转发和精确消息/引用读取。
- 补齐退群、踢人和管理员变动通知，过滤历史成员通知并去重；同步 Satori 踢人分类。
- 修复配置页菜单裁剪；保留显式版本许可及不支持接口的错误返回。

## Evidence

- **Before:** 心跳超时 terminate 未发出 close，反向 WS 状态假在线且不再重连；类型 11 的已处理退群通知被过滤；转换后的完整 JPEG 因长度变化被误拒绝。
  **After:** 回归覆盖强制断开再连接及 API 响应、原生成员通知转发、完整 JPEG 与延迟落盘；错误尺寸/截断仍拒绝。
- **离线检查：** `node --test "test/*.test.js"`：110 项通过、0 项失败、1 项因没有私有 QQ 客户端跳过。
- **构建：** Windows Visual Studio 2022 下 `build.bat` 和 `build_boot.bat` 均退出 0；不提交生成的二进制。
- **浏览器：** 配置页在 1100×800、390×700、320×480 三种视口通过菜单可见及点击检查。
- **文档：** `node scripts/gen_api_docs.js` 通过动作清单一致性检查并重新生成 OpenAPI；101 个已实现动作和 18 个明确未实现动作不等于全部真机可用。
- **真机样本：** 运行版在 Windows x64、QQ 9.9.37-54395 的显式版本许可下，图片回读及六条成员通知只读解析通过；详细范围见 `docs/protocol-stability.md`。
- 此 PR 不包含客户端、二进制、运行数据、账号、token、日志或外部 bot 插件。不将离线替身测试描述为全部 API 真机通过。

## Merge Danger

**Door:** two-way

源码变更可回退。消息 ID 表新增可选引用定位字段，旧两字段记录仍可读取；本次没有数据迁移或默认开启未验证 build。

**Blast Radius:** protocol

涉及启动/停止、OneBot 动作与事件、Satori 成员事件、媒体及连接生命周期。QQ 内核接口随版本变化，语音/视频、部分私聊 reaction 与精华/荣誉能力仍不作完整支持承诺。
