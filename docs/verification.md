# Tide 0.3.0 · 验证与已知限制

验证基线：2026-12-28，Windows x64，Orca 1.4.324，Electron 45.8.2，openSkydive 0.3.3。v0.2.0 的记录在 [verification-0.2.0.md](verification-0.2.0.md)。

| 层 | 方法 | 结果和范围 |
|---|---|---|
| 组装审计 | `desktop/audit.py … --full` | 112 个打包条目 + 4634 个外部文件逐项核对 asar 头哈希；4055 个上游自带的失效 unpacked 标记（上游安装版同样缺失）跳过并钉死数量；39 个面板控件 id 唯一；`engine.cjs` / `tide.cjs` 与源码逐字节一致。 |
| 协议回放 | `desktop/replay.cjs`（内存假子进程，无外部进程） | 7 类非法配置被拒；正常路径 `done`：4 步、2 次确认、暂停→继续；确认 id 过期拒绝、重复应答拒绝、非本任务控制拒绝、第二个任务拒绝；断开/停止路径 `stopped`：1 步、1 次确认，不自动重试。 |
| 真实引擎自检 | 安装器 `Prepare()`：在 `Programs\Tide\Checks\<guid>` 隔离目录里后台启动 `Tide.exe`（`TIDE_SELF_CHECK=1`、`ORCA_BACKGROUND_LAUNCH=1`） | `Tide-smoke.json` = `{"ok":true,"code":"desktop-and-bridge","version":"0.3.0","name":"Tide","isolated":true,"hidden":true}`，约 65 秒。全程无可见窗口、不联网、不读屏。 |
| 界面 | Playwright 驱动构建出的 `Tide.exe`（独立 QA 数据目录，`--lang=zh-CN`） | 首屏 8.9 秒出现（热启动）；首屏是 Tide 品牌引导页（Tide 标志、Dive 按钮、"TIDE · 潮汐"）；跳过引导后是完整 Orca 工作区；左侧栏出现「Dive · 桌面验收」；触发后右侧打开 Dive 面板（离线演练 / 只读检查 / 监督操作），`#root` 宽度按预期让出 376 px；再触发可关闭。窗口名为 Tide、版本 0.3.0、`userData` 为 QA 目录。 |
| 安装 | `Install-Tide.exe --silent --log=…` 全流程 | 约 2 分 10 秒（复制 ~1.5 GB 约 65 秒 + 自检约 65 秒）；安装到 `%LOCALAPPDATA%\Programs\Tide\0.3.0-02ce8d83ef08`；桌面 `Orca.lnk`、`openSkydive.lnk`、`Tide · 潮汐.lnk` 移入 `Shortcuts-02ce8d83ef08`，只留下 `Tide.lnk`。 |
| 回退 | 再次运行 `Install-Tide.exe --silent` | 三个旧快捷方式原样回到桌面；`Tide.lnk` 改名移入备份；退出码 0。 |
| 桌面入口 | 通过 `Tide.lnk` 实际启动 | 安装目录的 `Tide.exe` 主进程出现可见窗口，标题 "Tide"，响应正常（首次冷启动约 14 秒出窗口）；数据写入 `%APPDATA%\Tide`。 |

## 没有宣称通过的部分

- **没有从源码重新编译 Orca 或 openSkydive**。客户端模块与引擎来自两套官方安装包（哈希见下），Tide 做的是组装、最小必要改写与独立运行时。
- 没有跑真实的模型驱动桌面操作（只读检查 / 监督操作）——协议、确认闸门、紧急停止注册与失效逻辑已测，但未接真实模型和真实目标应用。
- 没有实测本地听写与云端全双工语音；语音模型不在包内。
- 自动更新已关闭；未验证版本迁移（0.2.0 → 0.3.0 只是两套独立安装并存，不迁移数据）。
- `Install-Tide.exe` 与 `Tide.exe` 均未做代码签名。安装器只接受与自身哈希绑定的那一份 `Tide-Windows-x64`。

## 安装后自查清单

1. 双击桌面 `Tide`：应看到 Tide 标志的引导页（顶部有 Dive 按钮），走完或点「稍后设置」进入工作区。
2. 按 `Ctrl+Alt+D`（或点左侧栏 Dive 图标）打开右侧 Dive 面板，直接点「开始离线演练」：应看到 4 步记录、两次「允许一次」确认、2 条人工复核项；勾选后「复制验收回执」得到 Markdown。
3. 想换回原入口：再次运行 `Install-Tide.exe`（或 `--silent`）。桌面应回到 Orca / openSkydive / Tide · 潮汐 三个快捷方式；再运行一次又切回单一 Tide。
4. 测真实桌面操作前，先在 openSkydive 配置模型、只开一个测试应用窗口；确认前核对窗口与步骤。`Ctrl+Alt+Esc` 只能停止后续步骤。

## 兼容基线 SHA-256

| 项 | SHA-256 |
|---|---|
| Orca 1.4.324 `resources/app.asar`（输入） | `8598ff14b3bdebc4890fff8d433d8b831b0dc8a0ffcddd076ce6810856400c5f` |
| Electron 45.8.2 win32-x64 zip（输入） | `995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3` |
| openSkydive `bridge/runtime/BUILD` | `20261215`（0.3.3） |
| Tide 0.3.0 `Tide.exe` | `85b05a56ab0f240dfe79b98b2eb5b80a1373299f9616bbeee01fabb27e8f0e35` |
| Tide 0.3.0 `resources/app.asar` | `02ce8d83ef08ef0024f1d955284df84452e4ab5e4485e4e176a4d407792fabd8` |
| `Install-Tide.exe` | `63bd8354d83acd392ddf83e6de491e5fd923839267e5b520af3f3458c7c588ba` |

安装器另在编译时钉住 15 个核心文件的哈希（`desktop/installer.py`），`SHA256SUMS.txt` 随输出目录生成。校验值用于识别已测版本，不替代代码签名。
