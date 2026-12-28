# Tide · 潮汐

**一个 Windows 桌面应用，同时装下 Orca 的完整编码工作区和 openSkydive 的桌面验收面板。**

[作品与设计说明](https://hhxpoint.github.io/work/tide/) · [验证记录](https://github.com/hhxpoint/tide/blob/main/docs/verification.md) · [组装与安装说明](desktop/README.md) · [Orca fork](https://github.com/hhxpoint/orca) · [v0.2.0 旧版说明](docs/v0.2.0.md)

![Tide 0.3.0 首次启动](https://raw.githubusercontent.com/hhxpoint/tide/main/docs/tide-0.3-onboarding.png)

## 现在的 Tide 是什么

v0.3.0 换掉了 v0.2.0 的「连接两个应用的中间工具」思路：**Orca 的客户端就是 Tide 的客户端**，openSkydive 的桌面引擎做成同一个窗口里的 Dive 面板。桌面上只需要一个 Tide 图标。

| | 状态 |
|---|---|
| 完整 Orca 工作区界面（项目、工作树、终端、编码 Agent、浏览器、设置…） | 原样继承 Orca 1.4.324，只改品牌、更新策略与入口 |
| Dive 桌面验收面板（左侧栏入口 / `Ctrl+Alt+D` / 引导页按钮） | 内置；离线演练实测通过（4 步、2 次确认、逐项复核、Markdown 回执） |
| 独立运行时与数据目录 | Electron 45.8.2，数据在 `%APPDATA%\Tide`，不读写 Orca 的配置 |
| 安装器的启动自检与回退 | 自检通过才切换桌面入口；再运行一次安装器即可恢复旧快捷方式 |
| 真实模型驱动的桌面操作（只读检查 / 监督操作） | 需自行配置模型；协议与确认闸门已测，未做真实桌面执行 |
| 本地听写（16 kHz 单句） | 适配器随包；语音模型需本机已有，未实测 |
| 云端全双工语音 | 属于 openSkydive 浮层的实验能力，未启用、未验证 |
| 从源码重新编译 Orca / openSkydive | **未做**。本版是用官方安装包里预编译的客户端模块组装的，见下 |
| 自动更新 | 已关闭。升级 Tide 的方式是重新组装并再次运行安装器 |

## 界面

<table><tr><td><img src="https://raw.githubusercontent.com/hhxpoint/tide/main/docs/tide-0.3-workspace.png" alt="Tide 工作区：完整 Orca 界面" /></td><td><img src="https://raw.githubusercontent.com/hhxpoint/tide/main/docs/tide-0.3-dive.png" alt="Dive 面板在工作区右侧打开" /></td></tr></table>

*截图来自隔离的测试目录（全新配置、演示数据），没有登录账号、模型或真实项目。*

## 它是怎么组装出来的

`desktop/` 里是全部脚本，上游安装目录只读不改：

1. 解压 Electron 45.8.2，重命名为 `Tide.exe`，写入图标与版本信息。
2. 复制 Orca 1.4.324 的 `resources`（客户端 asar、终端宿主、原生模块）与 openSkydive 0.3.3 的 `bridge/`（Python 运行时 + 协议引擎）。
3. 对 Orca 的 `app.asar` 逐文件校验哈希后精确替换：品牌与标题、注入 `tide.cjs` / `engine.cjs` / 预加载脚本、左侧栏 Dive 入口、引导页 Dive 按钮、图标、去掉 `orca://` 协议注册与自动更新调用、去掉遥测绑定 ID。
4. `audit.py --full` 全量复核 asar 条目与外部文件哈希；`replay.cjs` 用内存假子进程回放 Dive 协议。
5. `Install-Tide.exe` 把构建复制到 `%LOCALAPPDATA%\Programs\Tide\0.3.0-<id>`，在隔离目录里后台自检（隐藏窗口、不联网、不碰真实配置），通过后才把 `Orca.lnk`、`openSkydive.lnk`、`Tide · 潮汐.lnk` 收进 `Shortcuts-<id>` 备份，并创建唯一的 `Tide.lnk`。

细节、命令与数据位置见 [desktop/README.md](desktop/README.md)。

## 安装与回退

- 运行 `Install-Tide.exe`（需与 `Tide-Windows-x64` 同目录）：确认 → 校验 → 复制 → 自检 → 切换快捷方式。任何一步失败都保留原入口。
- 回退：再次运行 `Install-Tide.exe`，只恢复原快捷方式，不删除 Tide 或数据。
- 脚本模式：`Install-Tide.exe --silent [--log=<文件>]`。
- 旧版 v0.2.0 仍然留在 `%LOCALAPPDATA%\Programs\Tide\0.2.0`，其源码是本仓库的 `src/`、`windows/`，说明见 [docs/v0.2.0.md](docs/v0.2.0.md)。

## Dive 面板

同一个窗口右侧滑出（`Ctrl+Alt+D`，或点左侧栏 Dive 图标）：

- **离线演练**：`--fake` 走一遍「读取窗口 → 打开文件菜单 → 点击导出 → 检查保存结果」，不联网、不读屏、不点击，需要确认两步。
- **只读检查 / 监督操作**：只驱动 OpenSkydive 的 stdio 协议；`--confirm-all` 每一步确认，单次有效、90 秒过期、15 分钟上限；监督操作注册 `Ctrl+Alt+Esc` 紧急停止；鼠标被接管时自动暂停；拒绝或停止不会撤销已完成的操作。
- **复核与回执**：结束后逐项勾选人工复核项，复制绑定当前工作区/分支的 Markdown 回执；工作区变化后标注「仅供原任务参考」。
- **本地听写**：把任务说进输入框（若本机已有 openSkydive 的本地中英语音模型）。

## 边界与未验证

- **不是从源码重编**：客户端代码、原生模块与 openSkydive 引擎来自两套官方安装包；Tide 的原创工作集中在独立运行时、数据隔离、品牌与更新策略改写、Dive 监督与面板、自检与可回退安装。
- 真实模型驱动的桌面操作会产生费用并接触屏幕内容，请先在没有隐私的专用测试窗口验证。`Ctrl+Alt+Esc` 只能停止后续步骤，不能撤回已发生的点击。
- Dive 的协议、环境变量与内部目录仍沿用 `ORCA_*` 与 Orca 的命名；`%LOCALAPPDATA%\Orca\daemon-host-profiles` 下会有 Tide 的宿主副本（上游运行时的机制）。
- 详细验证范围与兼容基线哈希见 [docs/verification.md](docs/verification.md)。

## 归属与致谢

- [stablyai/orca](https://github.com/stablyai/orca)（MIT）— 客户端主体；fork 在 [hhxpoint/orca](https://github.com/hhxpoint/orca)。
- [ThinkFlowLab/openSkydive](https://github.com/ThinkFlowLab/openSkydive)（Apache-2.0）— 桌面引擎与协议。
- Electron 45.8.2 / Chromium（MIT / BSD 等），许可随 `Tide-Windows-x64` 目录分发。
- Tide 的原创部分（Dive 监督与面板、组装/审计/安装脚本、文档与设计）采用 [MIT](LICENSE)。这不是任何上游项目的官方产品。
