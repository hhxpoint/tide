# Tide · 潮汐

**把同一份验收清单从编码任务带到 Windows 桌面，再把观察结果交还给人。**

[Windows x64 预览包](https://github.com/hhxpoint/tide/releases/tag/v0.2.0) · [作品与设计说明](https://hhxpoint.github.io/work/tide/) · [验证记录](https://github.com/hhxpoint/tide/blob/main/docs/verification.md) · [Orca fork](https://github.com/hhxpoint/orca)

Tide is a Windows workbench and an optional Orca panel for supervised desktop verification with openSkydive. The standalone app works offline. It does not silently install the plugin, start an agent, or turn on voice.

![Tide Windows 首页](https://raw.githubusercontent.com/hhxpoint/tide/main/docs/shell-preview.png)

## 先用一分钟跑通，不需要模型

1. 从预览版下载 `Tide-0.2.0-windows-x64.zip` 与 `SHA256SUMS.txt`。用 PowerShell 的 `Get-FileHash .\Tide-0.2.0-windows-x64.zip -Algorithm SHA256` 比对。此预览版没有代码签名；如有疑虑，请自行构建，不要关闭系统保护。
2. 解压到固定位置，运行 `Tide.exe`。可选的 `Install.cmd` 只创建快捷方式，不修改执行策略，不安装服务或插件。若脚本被阻止，可在资源管理器手动创建快捷方式。
3. 进入「本地工作台」，从「窄屏布局」模板开始。填项目 / 分支标签，例如 `shop / fix-export`，把任务改成自己的问题。标签由你填写，本模式不读取仓库。
4. 点击「复制编码任务」，在 Orca 目标会话中检查并粘贴。打开测试窗口；可亲自验收，或点「复制验收说明」后在 openSkydive 里**先选择仅规划模式**，再粘贴核对。文本不是权限控制，不会替你设置引擎模式。
5. 逐项选择「通过 / 不通过 / 未测」，写下观察，导出 Markdown 或复制回执。改动目标、标签、清单会重置旧判断。草稿在内存里，关闭前有未保存提醒。剪贴板是系统共享资源，可能同步到其他设备。

![独立工作台 · 内置示例](https://raw.githubusercontent.com/hhxpoint/tide/main/docs/desk-preview.png)

## 两条路径，各有边界

| | Windows 独立工作台（默认） | Orca 侧栏（可选） |
|---|---|---|
| 交接 | 自行复制、核对和发送，可直接打开两个引擎 | 调 Orca Worker API 和 openSkydive MCP，不拼接 shell 命令 |
| 工作区 | 手填标签，不访问仓库 | 只选择明确标为本机的工作区，按项目、工作区和分支名核对 |
| 编码 | 在自己的会话中发送 | 预览后派发 Codex、Claude Code、Gemini CLI 或 OpenCode，可新建隔离工作树 |
| 验收 | 人工填写结果；导出 Markdown | 手动记录、仅规划、逐步引导、实际操作；回执脱敏后可开新会话复核 |
| 保留 | 仅当前窗口，主动导出例外 | Worker 内存最多 12 条回执，重启或清除会丢失；已发送的会话受对应引擎策略管理 |

**任务结束 ≠ 验收通过。** 没有任何一步会因为模型返回 `done` 就宣告测试成功。未测、待核对、失败、超时、失联和通过是不同的结论。插件中的仅规划任务不能逐项标为通过。人工通过也不是自动化测试证明。

## 可选集成：先审阅，再决定是否授权

- 桌面端目标：Windows x64、.NET Framework 4.8。独立模式不要求 Node、Orca、API 密钥或管理员权限。
- [Orca 1.4.324](https://github.com/stablyai/orca/releases/tag/v1.4.324) 提供项目、工作树和编码 Agent。先安装到当前用户，并配置你选择的 CLI。Tide 不代管登录、密钥、配额或费用。
- [openSkydive 0.3.3](https://github.com/ThinkFlowLab/openSkydive/releases/tag/v0.3.3) 提供桌面执行和语音。先核验官方发布哈希。Tide 启动与连接前检查默认安装位置的主程序 SHA-256；其他版本将拒绝连接，不要直接删除校验。工作台「环境检查」运行其官方离线 doctor，不验证计费、云模型或语音。
- 解压包的 `plugin/` 才是本地插件目录；**不要把整个仓库当发布包装入**。在 Orca 打开工作区，用其 CLI 的 `plugin inspect` 查看该目录的文件、能力和指纹。若决定安装，请按 Orca 的本地插件安装提示逐项审阅。插件标识为 `local.tide`，安装启用后从 Tide 首页点「Orca 侧栏」。独立模式不依赖这一步。
- 该插件是 **trusted-worker，不是沙箱**，代码以你的 Windows 账户运行。`workspace:read`、`workspace:create`、`agent:read`、`agent:launch` 的宿主授权范围包含本机与 SSH 项目。Tide 代码过滤 `hostId === 'local'`，不是操作系统级隔离。不同意此授权就不要安装；可在 Orca 插件管理中停用或移除。插件不会替你授权。
- 侧栏的桌面自动交接另需在 openSkydive 设置模型，在 Privacy and safety 里明确开启 [MCP](https://github.com/ThinkFlowLab/openSkydive/blob/v0.3.3/docs/mcp.md)。用「桌面 → 测试连接」只查任务状态，不触发模型。先在虚构数据和专用测试窗口中验证。即使只规划，屏幕内容仍可能交给云端并产生费用。
- [全双工语音](https://github.com/ThinkFlowLab/openSkydive/blob/v0.3.3/docs/live-voice.md) 是 openSkydive 浮层的实验性能力。需自行配置桌面和语音模型、两份本地语音模型与麦克风权限。Tide 不录音，不转发麦克风到终端，也不承诺所有 MCP 任务都能被语音接管。

<table><tr><td><img src="https://raw.githubusercontent.com/hhxpoint/tide/main/docs/dispatch-420.png" alt="编码派发" /></td><td><img src="https://raw.githubusercontent.com/hhxpoint/tide/main/docs/desktop-360.png" alt="桌面模式" /></td><td><img src="https://raw.githubusercontent.com/hhxpoint/tide/main/docs/review-360.png" alt="人工复核" /></td></tr></table>

*侧栏实测截图使用演示工作区与模拟 Agent 状态，不代表已运行云模型。*

## 设计边界

- 编码可分工作树；真实桌面不并行。单个 Worker 仅保留一次活跃交接，提交前查忙，服务端仍是最终仲裁者。只用 `--mcp --tools handoff`，只调用 `task_status` 和 `run_task`。不发送任意驱动代码，不自动重放，不调用影响其他任务的全局 stop。
- 预览票据限时 90 秒且只消费一次；实际操作另需勾选确认。回传绑定源项目、工作区与分支名，不是提交快照。同名分支出现新提交时仍需人工复核。隔离工作树不含未提交改动，跳过项目 setup，Orca 自身钩子仍可能运行。
- **双按 Esc** 在 openSkydive 停止后续操作。断开只结束本次等待，不保证停止已交接的任务。无法撤销发生过的点击。不要用于支付、密码、生产数据或不可逆提交。
- 手动回执可能包含不可信文字。删除隐私后再交接；回传提示将其包装为观察数据，不能保证模型永远不受提示注入影响。

## 从源代码构建

Windows x64、Node 24、npm、系统 .NET Framework 编译器。图标已提交；仅在重绘时需要 Python + Pillow。

```powershell
npm ci
npm run build
npm run check
npm test
npm run test:mcp
npm run test:ui  # Chrome / Edge，或设置 CHROME_PATH
.\windows\build.ps1
.\artifacts\Tide.exe --self-test | Out-Host
npm run package
```

发布目录为 `artifacts/Tide`。插件打包包含官方 SDK 与对应依赖许可，详见 `THIRD_PARTY_NOTICES.txt`。仓库跟踪可复查的 `dist/` 构建结果，不包含用户工作区、模型、凭据、引擎安装包或录音。仅在自己信任代码时运行测试。

## 归属与致谢

[hhxpoint/orca](https://github.com/hhxpoint/orca) 保留 [stablyai/orca](https://github.com/stablyai/orca) 的 fork 关系（MIT）。[ThinkFlowLab/openSkydive](https://github.com/ThinkFlowLab/openSkydive) 是独立安装的桌面引擎（Apache-2.0）。Tide 没有复制或重新发布两个引擎；本仓库的工作是 Windows 外壳、清单与回执模型、Orca 侧栏、MCP 适配和测试。非上游官方产品。Tide 代码采用 [MIT](https://github.com/hhxpoint/tide/blob/main/LICENSE)。
