# 单人提及误触发全体提醒修复

日期：2026-12-01，Asia/Shanghai。

## 根因

QQ NT 的 TextElement.atType 枚举为：0 普通文字、1 全体成员、2 单人提及。原桥脚本发送时使用单人=1、全体=2，接收时也把 2 解释为全体。由此，文字显示 @某个号码，内核却按全体成员发出提醒。另有 core.prepareSegments 将空目标默认转为 all 的错误。

字段参考：<https://github.com/Creep-debug/NapCatQQ/blob/main/packages/napcat-core/types/msg.ts> 的 NTMsgAtType，以及该项目 packages/napcat-onebot/api/msg.ts 的提及转换。

## 修改

- scripts/proto_bridge.js：发送映射改为单人 2、全体 1；查不到有效 NT UID 时保留普通 @文字，不把数字 QQ 号填入 atNtUid。
- scripts/proto_bridge.js 与 scripts/msg_bridge.js：接收映射改为 1 才是全体，读取真实 atUid 数字目标，同时兼容 atUin 字段；修正 msg_bridge 自带测试数据。
- qqproto/core/index.js：只有明确 all 才生成全体提及；空目标、零及无效目标返回 bad_param，保留调用方已提供的有效 UID。
- test/mentions.test.js：直接从实际桥脚本提取转换函数，在 VM 内运行；覆盖 OneBot CQ 字符串→core→native 元素、收发映射、错误目标、UID 缺失与已提供 UID。

## 验证范围

原代码上的前六项回归全部失败，修复后新增八项全部通过；完整 Node 回归共 36 项通过，三个修改的 JS 文件语法检查通过。没有向任何真实群发送测试消息。

检查时项目 QQ 和协议端均未运行。已同步 qqclient/headless/core.js 的生成副本；下次 start.bat 会重新复制最新桥脚本。需要启动完整实例后才会在 QQ 进程内加载修正，仅修改源码不会热更新已运行的桥。

未进行真实群提醒验收，当前结论来自实际转换代码的离线回归与公开字段定义。
