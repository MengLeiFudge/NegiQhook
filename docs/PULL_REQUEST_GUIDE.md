# 向原项目提交 Pull Request

当前本地目录：`C:\QQNT_bot\NegiQhook`。

- Fork：`Hychan2333/NegiQhook`，远程名 `origin`。
- 原项目：`negichan/NegiQhook`，远程名 `upstream`。
- 工作分支：`codex/protocol-stability-fixes`。
- 原项目目标分支：`main`。

## 检查并提交

在 PowerShell 执行：

```powershell
Set-Location C:\QQNT_bot\NegiQhook
git status --short --branch
git diff --check
node --test "test/*.test.js"
git add README.md docs qqproto scripts src test tools start.bat qq_start.bat qq_stop.bat
git diff --cached --stat
git diff --cached --name-only
git commit -m "Fix protocol stability, native media and membership events"
git push -u origin codex/protocol-stability-fixes
```

提交文件列表中不应出现 `qqclient/`、`qqproto/data/`、`bin/`、`build/`、本地环境变量文件或日志。审阅完整 diff 后再执行 commit 和 push。

## 网页创建 PR

推送后打开：

<https://github.com/negichan/NegiQhook/compare/main...Hychan2333:NegiQhook:codex/protocol-stability-fixes?expand=1>

核对页面显示：

```text
base repository: negichan/NegiQhook
base:            main
head repository: Hychan2333/NegiQhook
compare:         codex/protocol-stability-fixes
```

推荐标题：`Fix protocol stability, native media and membership events`。

正文使用同目录 `PR_DESCRIPTION.md`，检查测试结果后点击 `Create pull request`。若原作者希望先讨论范围，可选择 `Create draft pull request`。

## 使用 GitHub CLI

已安装并登录 `gh` 时，可在完成 push 后执行：

```powershell
gh pr create --repo negichan/NegiQhook --base main --head Hychan2333:codex/protocol-stability-fixes --title "Fix protocol stability, native media and membership events" --body-file docs/PR_DESCRIPTION.md
```

本机未安装 `gh` 时直接使用网页流程即可。

## 根据作者意见更新

在同一分支修改代码、运行相关测试，再提交推送。PR 会自动更新：

```powershell
git add <本轮修改的文件>
git commit -m "Address review feedback"
git push
```

如果上游 main 有新提交，在工作区干净时执行 `git fetch upstream`、`git merge upstream/main`，解决冲突并重测后推送。不要直接对运行中的 `C:\NegiQhook-main` 做 Git 合并。
