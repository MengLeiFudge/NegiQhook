# 外部停止命令与启动器实例锁

原问题：`qq_stop.bat` 只根据 `qq.pid` 与 `endpoint.pid` 停止子进程，没有结束持有 `launcher.lock` 的启动器。QQ 已停止时，启动器会按原设计留在控制台供查看日志，随后运行 start 会出现 `another launcher is running`。

现场已用原停止命令复现：两个子进程 PID 文件都不存在，命令报告没有停止任何内容，但 `launcher.lock` 仍存在，持有者 PID 32740 仍为本 profile 的 Node 启动器。

修复：

- 外部完整停止首先核对锁内 PID 的进程名、启动脚本与 profile 参数，结束持锁启动器，再处理 QQ 与协议端。
- 已退出或 PID 被其他命令复用时，只移除原锁引用；无法查询进程或终止失败时保留锁并返回失败。
- 只结束启动器自身，不使用 `/T` 结束其进程树；子进程仍按各自 PID 处理。
- 启动器内部完整停止传 `--keep-launcher`，由自身完成控制台和锁的清理；`--endpoint-only` 不结束启动器。
- 停止脚本保留真实退出码，双击失败时停留显示错误。

验证：`node --test test` 的 10 项检查通过；本机两次执行 `start.bat → 新二维码生成 → qq_stop.bat`，均停止成功、锁删除，第二轮启动不再被上一轮挡住。结果保存在 `build/lifecycle-check/result.json`。

验证结束时实例保持停止，用户可重新双击 `start.bat` 扫码。消息收发和长期在线未在此次启停检查中验收。

## 2026-11-30：PID 文件丢失后仍有 QQ 进程

再次复现了不同的漏停路径：`launcher.lock`、`qq.pid`、`endpoint.pid` 全部不存在，但项目目录下 `qqclient\QQ.exe` 的主进程与两个子进程仍在。原停止脚本输出“no pid / nothing to do”，返回 0，却未处理这三个进程。

`scripts/lib/stop_children.js` 现改为查询实际进程：

- 默认 `qqclient/headless` 实例可按本项目私有 QQ 的完整可执行路径恢复残留进程，不依赖 PID 文件。
- 其他 profile 以其记录的 QQ 父进程及同路径子进程为范围；不对自定义 profile 执行整目录扫描。
- 协议端以 `qqproto/index.js` 脚本与精确 `--config-file` 路径识别，PID 文件丢失后仍能恢复停止。
- 新生成的配置写入 `qq_exe`，保存实际启动路径。旧默认 profile 兼容项目内的私有 QQ 路径。
- 每次终止前复核 PID 的可执行路径与创建时间，避免 PID 已被其他程序复用。停止父进程后再处理残留子进程，不使用按名称全局结束 QQ 的命令。
- 停止后重新查询；残留、查询失败或终止失败均返回非零，并保留 PID/health 信息。进程已自然退出视为完成。
- 启动器内部 `stop` 也使用同一逻辑，并传播停止失败退出码。

验证结果：

- `node --test test`：28 项通过，其中新增 8 项覆盖孤儿 QQ、其他安装目录 QQ、PID 复用、协议端 profile 匹配、部分停止、查询失败和终止失败。
- Windows 实际进程测试：在 `build/stop-process-check/` 中编译仅执行 Sleep 的小程序，启动两个同名 QQ.exe 测试进程，不创建 PID 文件；停止模块成功结束两个进程。这验证了真实 CIM 查询与 taskkill 链路，不涉及真实 QQ 登录。
- 现场三个私有 QQ 进程在执行新版复核前已退出；未将其退出归因于新版脚本。随后连续两次执行 `qq_stop.bat` 均返回 0，项目 QQ 残留为 0，个人 QQ 已有 7 个进程与创建时间保持一致。

证据：`build/stop-process-check/result.json`、`build/stop-orphan-verification.json`。用户入口仍为根目录 `qq_stop.bat`。
