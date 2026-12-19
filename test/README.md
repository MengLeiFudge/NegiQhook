# 测试

在项目根目录使用 Node.js 20 或更新版本运行：

```powershell
node --test "test/*.test.js"
```

测试使用固定输入和临时目录，不登录账号、不发送群消息，不要求安装 npm 依赖。无头入口解析测试需要已准备好的 `qqclient/`，否则明确跳过。

覆盖客户端下载地址、无头入口、实例停止、精确版本许可、消息与引用 ID、OneBot 事件、图片及文件处理、合并转发、反向 WebSocket 自动重连等。部分测试用 QQ 原生接口的替身验证调用契约，不能替代特定 QQ 版本上的真实原生调用。

配置页浏览器测试为可选检查，需要 Playwright 和 Chromium：

```powershell
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node test/config-menu.browser.js
```

可通过 `PLAYWRIGHT_EXECUTABLE_PATH` 指定 Chromium。检查会拦截页面网络请求，以固定配置测试桌面和窄屏菜单，不修改运行实例配置；截图输出到忽略的 `build/config-menu.png`。

真寻插件修复属于外部 bot 工程，其 Python 回归没有放入此仓库。此处保留与框架无关的协议端测试，避免依赖某台电脑的插件目录。
