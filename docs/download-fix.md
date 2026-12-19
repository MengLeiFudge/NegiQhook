# 官方安装包下载修复

复现日期：2026-11-30。

## 根因

`pcConfig.json` 中的 `ntDownloadX64Url` 是安装包原始地址。当前 QQ 官网点击下载时，还会先向以下公开接口 POST 原始地址，取得带时效参数的下载链接：

```text
https://im.qq.com/http2rpc/gotrpc/noauth/trpc.qqntv2.urlsign.UrlSign/GetSign
```

请求格式与官网前端一致：

```http
Content-Type: application/json
x-oidb: {"uint32_command":"0x9b8e","uint32_service_type":1}

{"url":"<官方配置中的安装包地址>"}
```

成功响应要求 `retcode === 0`，下载地址取 `data.url`。这是官网安装包链接的时效校验，与 QQ 消息签名 qsign 无关。

本机同一个 QQ 9.9.37 x64 包：直接请求原始地址返回 HTTP 403，按官网流程获取链接后，范围请求返回 HTTP 206。仅更换 User-Agent、Referer 或 CDN 主机名未解决原始地址的失败。

## 改动

- `scripts/qq_fetch_client.js`：小文本请求支持 POST；获取并校验官网返回的临时链接，再交给原有 curl 下载、断点续传与解包流程。
- 返回地址必须保持 HTTPS、同一主机和安装包路径；错误响应不会被当作安装包地址。
- 临时查询参数只保存在内存，不写进下载日志或安装摘要，也不硬编码进源码。
- 官网接口暂不可用时明确记录失败，再保留原始链接、`--qq-file` 和显式 `--allow-mirror` 的原有回退行为。
- 根目录新增 `start.bat` 快捷入口；原启动脚本保留真实退出码，失败时保留窗口。`NEGIQ_NO_PAUSE=1` 可关闭失败暂停。
- 未复制系统安装目录，未自动开启未验证 QQ build 的写权限。

## 检查

```bat
node --test test/download-source.test.js
node --check scripts\qq_fetch_client.js
start.bat --help
node scripts\qq_fetch_client.js --timeout 600
node scripts\qq_fetch_client.js --check --json
```

回归覆盖 POST 请求参数、官网响应解析、异常响应与地址校验，以及真实安装流水线是否将临时链接交给下载器、日志是否遗漏查询参数。

本机实际结果：

- 4 项回归检查全部通过。
- 官方安装包完整下载，共 334442672 字节。
- SHA-256：`5cd7c13e36b391f88b2ad272fa870d74f476135b64244844ec0ad7ac7b411b48`。此值为本机计算结果，不是官网公布的参考摘要。
- Windows Authenticode 状态 `Valid`，发布者为 Tencent Technology (Shenzhen) Company Limited。
- 解包后的 QQ build 为 `9.9.37-54395`，客户端下载器 `--check --json` 返回 `present`，缺失文件列表为空。
- `start.bat --dry-run` 退出码 0；未启动 QQ、未登录账号。

## 上游来源

- QQ 官方下载页面：<https://im.qq.com/index/#/windows>
- 本次读取的官方前端脚本：<https://qq-web.cdn-go.cn/im.qq.com/c2de0837/assets/index.js>，其中 `GetSign` 调用定义了上述请求与响应格式。前端构建路径后续可能变化。

修复范围是安装包下载与启动入口。QQ 9.9.37 不在项目原来的主测版本列表中，下载成功不等于登录、消息收发和长期在线已经验收。
