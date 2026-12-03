# dsh-screenshot — DeepSeek Harness 截图插件

在 DeepSeek Harness 的会话输入框点「＋」，菜单里选「截图」（或「截图 · 隐藏本窗口」），
框选屏幕后图片**直接进入输入框附件轨**，随消息一起发给 Agent。

- 适配：DeepSeek Harness Desktop 0.2.0-rc.2（macOS / Windows 10、11）
- 形态：Harness 双半份客户端插件（宿主 node 半份 + 浏览器半份），**不改 Electron 壳、不重打包应用、零第三方依赖**
- 规模：插件本体约 1200 行 + 测试/脚本约 800 行，53 项自动化测试

## 功能

| 能力 | 说明 |
| --- | --- |
| 「＋」菜单集成 | 通过 Harness 的 ctx.commandUi.register 注册两个条目：截图 / 截图 · 隐藏本窗口 |
| 原生截图 | macOS：/usr/sbin/screencapture -i 系统十字光标框选（空格切窗口模式，Esc 取消）；Windows：PowerShell + System.Drawing 抓整个虚拟桌面，再用应用内裁剪层框选 |
| 隐藏本窗口 | 截图前隐藏 Harness 窗口（macOS：System Events 优先、AppKit 回退；Windows：user32 ShowWindow），截完必定恢复并置前 |
| 图片入框 | conversation.createDrafts + shell.addFiles，与拖拽/粘贴图片完全同一条链路，发送时自动上传与图片接纳 |
| 兜底路径 | 宿主路由不可用时回退到 getDisplayMedia + 应用内裁剪层（浏览器打开 GUI 时可用） |

## 仓库结构

    .
    ├── plugins/dsh-screenshot/          插件本体
    │   ├── package.json                 dsh.client 声明 + exports["./client"]
    │   ├── lib/entry.js                 挂载入口（mtime 版本号动态 import，绕开 ESM 旧构建缓存）
    │   ├── lib/index.js                 宿主半份：心跳 + /dsh-screenshot/* 路由 + 隐藏窗口
    │   ├── lib/client.js                浏览器半份：菜单贡献 + 捕获管线 + 裁剪层 + 注入输入框
    │   └── README.md                    详细说明书（安装、使用、权限、排障、路由契约）
    ├── scripts/
    │   ├── patch-entry.mjs             补丁层精确编辑（mount/unmount/status）
    │   ├── mount.sh / unmount.sh       上面脚本的薄封装
    │   ├── verify.sh                    一键自检（文件、挂载、心跳、在线路由、全量测试；需 bash）
    │   └── verify-host-resolution.mjs   复核宿主扫描前置条件
    ├── tests/
    │   ├── loader-sim.test.mjs          客户端半份 32 项（模拟 loader、捕获管线、全屏裁剪、入框链路、地理计算）
    │   ├── host-route.test.mjs          宿主路由 14 项（越权来源、方法、守卫头、平台能力、macOS 辅助函数）
    │   ├── windows-contract.test.mjs      Windows 契约 2 项（伪装 win32 驱动真实宿主路由）
    │   └── patch-entry.test.mjs          补丁层精确编辑 5 项
    └── 开发规划.md                       可行性分析、集成点考证、开发计划与实施状态

## 安装

### 方式 A：Harness 插件管理器（推荐）

仓库根就是插件包（声明了 `dsh.bundle` 组合包 + `dsh.client` 浏览器半份），可直接被 Harness 的插件安装器识别：

1. 打开 **设置 → 插件 → 「添加插件」**；
2. 在「包名或地址」里填本仓库地址：`https://github.com/RichardDou0607/dsh-screenshot`
   （等价的简写：`github:RichardDou0607/dsh-screenshot`）；
3. 点「安装」，完成后按提示启用；若菜单里还没出现「截图」，重启一次 Harness；
4. 之后在 **设置 → 插件列表** 中可以看到它的运行状态，并随时启停 / 卸载。

本地开发时，第 2 步改填本机仓库的绝对路径（例如 `/Users/you/dsh-screenshot`），会用软链方式安装，改代码即时生效。

> **Windows 安装前提**：插件管理器走 pnpm 的 git 安装，机器上需要有 **git** 与 **Node 22+**（Harness 安装包自带运行时，通常无需另装）。
> 不想装 git 的话，把仓库下载成 zip 解压，第 2 步填解压后的本地绝对路径即可（`D:\tools\dsh-screenshot` 这种形式也支持）。
> Windows 端截图依赖系统自带的 **Windows PowerShell 5.1**（`%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`），无需额外安装任何组件或授予权限。

### 方式 B：手动挂载（不经过插件管理器）

    bash scripts/mount.sh      # 备份并写入 ~/.dsh/profiles/desktop/cordis.patch.yml（幂等）
    bash scripts/unmount.sh    # 只移除本插件自己的条目，其他内容原样保留
    node scripts/patch-entry.mjs status   # 查看当前是否挂载

脚本按行范围**精确匹配**（只认 `- insert:` 里 name 指向本插件 entry.js 的块），
不会像"标记块整块删除"那样误删别人落在标记之间的条目。

两种方式**不要同时使用**（会对同一个插件挂载两次）。方式 B 适合不想让插件进入 profile 依赖表的场景。

## 实现要点

- **加号菜单**是 Harness 的斜杠命令菜单，客户端插件用 ctx.commandUi.register({ name, label, icon, available, ui: { kind: "action", run } }) 就能加条目。
- **图片入框**复刻了 Harness 内置「上传文件 / 拖拽」路径：ctx.sessions.scope(sessionId) → actx.get("conversation") → createDrafts(sessionId, [file]) → conversation.input.for(actx).addFiles([], ids)，失败则 releaseDraftAttachments。
- **原生截图**在宿主半份用 webServer.register 暴露 /dsh-screenshot/* 路由；浏览器半份拿不到子进程能力，只能经这条回环路由取 PNG 字节。
- **两条原生路径共用一份契约**：`/status` 返回 `mode`（`interactive` = 系统层框选，`fullscreen` = 整屏抓取后由页面裁剪），客户端据此决定要不要进裁剪层。
- **隐藏本窗口**壳里没有任何窗口 IPC，因此用系统层实现：macOS 走 System Events 的 set visible of process + AppKit 的 NSRunningApplication.hide 双通道；Windows 走 user32 的 ShowWindow（SW_HIDE / SW_RESTORE）。截图期间隐藏，finally 必定恢复（最多 3 次重试）。

## Windows 上怎么工作（与 macOS 的差异）

| 环节 | macOS | Windows |
| --- | --- | --- |
| 框选方式 | 系统十字光标，在系统层框选 | 先抓整个虚拟桌面（所有显示器拼成一张图），再在页面内拖拽选区 |
| 取消 | 截图过程中按 Esc | 抓图瞬间完成，取消发生在应用内裁剪层（Esc / 「取消」按钮） |
| 隐藏窗口 | System Events / AppKit | user32 `ShowWindow`（`SW_HIDE` → `SW_RESTORE` + 置前） |
| 权限 | 屏幕录制 + 可能的自动化授权 | 无需任何系统权限 |
| 高 DPI | 系统处理 | 脚本调用 `SetProcessDPIAware`，按物理像素抓取，避免模糊 |

Windows 首次点击「截图」会启动一次 PowerShell（无窗口，约 0.5–1 秒），这是正常现象。企业环境若禁止脚本执行或杀软拦截 `powershell.exe`，会在输入框上方收到「截图失败：…」提示，请把提示原文反馈。

## 给测试者的 5 分钟验收清单

1. **设置 → 插件**：确认 `dsh-screenshot` 已启用；若「＋」菜单里没有「截图」，重启一次 Harness。
2. 新建会话，点输入框「＋」：应看到「截图」；0.2.0 起两个平台都应看到「截图 · 隐藏本窗口」。
3. 点「截图」：macOS 出现系统十字光标；Windows 约 1 秒后出现整屏预览 + 可拖拽选框。
4. 拖拽选区 → Enter（或点「完成」）：图片出现在输入框附件轨，可预览、可删除。
5. 点「隐藏本窗口」再截一次：图里不应出现 Harness 窗口，截完窗口自动回到前台。
6. 点发送：图片随消息进入会话，Agent 能收到。

反馈请附：平台与系统版本、截图失败时的提示原文、以及是否装过旧版（0.1.0）。

## 已知边界

- **Linux 暂不支持**：宿主半份没有对应实现，`/dsh-screenshot/native-region` 会返回 501，菜单不可用。
- **Windows 的整屏抓取有限制**：受保护内容（部分 DRM 播放器、UAC 安全桌面）会截成黑块；多显示器按虚拟桌面拼接，跨屏框选可用，但不同缩放比的显示器可能出现坐标留白。
- 桌面壳未设置 setDisplayMediaRequestHandler，因此 Electron 内的兜底路径会被拒绝——这正是原生路径作为默认的原因；浏览器打开 GUI 时兜底路径正常工作。
- macOS 需要「屏幕录制」权限（首次会提示）；「隐藏本窗口」首次可能提示自动化授权，拒绝会自动走 AppKit 通道。

## 许可

MIT（见 plugins/dsh-screenshot/package.json）。
