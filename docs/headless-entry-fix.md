# QQ 9.9.37 无头入口解析修复

## 已复现的问题

QQ 报 `Cannot find module .../resources/app/app.main.js`。生成的真实入口在 `qqclient/headless/app.main.js`，而临时 package 中的 `main` 仍为 `./app.main.js`，解析时指向原始应用目录中不存在的文件。

现场日志有 `package.json -> app.package.json (armed)`，没有主入口读取记录。独立回归通过实际启动器生成配置，再调用 Node 的 `require.resolve`，复现了截图中的同一路径及 `MODULE_NOT_FOUND`。

## 修改

- 同卷 profile 的 `package.main` 改为从 QQ 应用目录通往真实生成入口的相对路径，让模块解析与文件存在性检查直接找到文件。
- boot DLL 同时识别原来的逻辑入口和 profile 中的真实入口，读取完成后仍走原有的导入项恢复与卸载流程。
- 不增加新的系统 API hook，不向 QQ 的原始应用目录写入入口文件。
- 跨卷 profile 保留旧的虚拟入口路径，并明确提示；本次修复及真机验证针对项目默认同卷目录。

## 构建与检查

```bat
build_boot.bat
node --test test
```

本机 5 项检查全部通过。入口回归在未准备私有客户端时跳过；准备好客户端并构建 boot DLL 后执行实际配置生成检查。

## 实际启动结果

2026-11-30，在私有 QQ `9.9.37-54395` 上完成：

- 自定义主程序实际加载。
- wrapper 与引擎初始化。
- 登录服务初始化并连接服务器。
- 生成登录二维码并开始轮询。

此次验证止于等待扫码，不代表消息收发或长期在线已经验收。此前失败实例日志保存在 `build/startup-before-entry-fix/`。未修改系统安装目录的 QQ。
