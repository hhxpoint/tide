# Tide 0.3.0 · Windows 组装、自检与安装

这一目录是把两套固定版本的上游安装包组装成一版独立 Tide 的全部脚本：

- 客户端主体来自本机已安装的 **Orca 1.4.324**（`resources/app.asar` 与 `app.asar.unpacked`）
- 运行时用 **Electron 45.8.2** win32-x64 压缩包，重命名为 `Tide.exe` 并写入图标与版本信息
- 桌面验收引擎来自已安装的 **openSkydive 0.3.3** 的 `bridge/`（Python 运行时 + 协议引擎）

上游安装目录只读不改。组装、审计、安装都在独立目录里进行；只有安装器自检通过后，才会切换桌面入口。这是「用官方安装包组装」，不是从 Orca / openSkydive 的源码重新编译。

## 对 Orca 客户端做的改动

`build.py --pack` 先逐文件校验 asar 头里的 SHA-256，再做精确替换；任何一处找不到原文都会中止：

| 位置 | 改动 |
|---|---|
| `package.json` | 名称 / 产品名 / 版本改为 Tide 0.3.0，去掉签名提供方字段 |
| `out/main/index.js` | 在加载 `main-runtime.js` 之前先加载 `tide.cjs` |
| `out/main/tide.cjs` | 独立数据目录（`%APPDATA%\Tide`，QA 模式为指定目录）、单例与 AUMID、Dive 引擎监督、紧急停止键、自检模式与结果文件 |
| `out/main/engine.cjs` | Dive 子进程监督：仅走 stdio JSON 协议，模式白名单、确认一次性、90 秒过期、15 分钟上限、退出即停 |
| `out/main/main-runtime.js` | 不再注册 `orca://` 协议 |
| `main-startup` / `main-lazy-backend-ready` 等 chunk | 界面文案与协议名 Orca → Tide（含「Tide is still running」） |
| `main-lazy-deferred` chunk | 关闭自动更新相关调用（`setupAutoUpdater` / `checkForUpdates` / `downloadUpdate` / `quitAndInstall` 等） |
| `packed-backend-startup` chunk | 去掉遥测绑定 ID |
| `out/preload/index.js` | 追加 Tide 预加载脚本：Dive 面板（闭合 Shadow DOM）、`Ctrl+Alt+D`、本地听写、回执复制、自检流程 |
| 渲染层 `App-*.js` | 标题与文案 Tide；左侧栏注入「Dive · 桌面验收」入口；持久化白名单加入 `tide-dive` |
| 渲染层 `OnboardingFlow-*.js` | 欢迎文案改为 Tide · 潮汐，首页顶部注入 Dive 按钮 |
| 图标 | 全部替换为 `windows/Tide.ico` 的 PNG 版本 |
| `resources/dive/tide_dictate.py` | 单句 16 kHz 听写适配器（调用 openSkydive 的本地语音模型） |

`tide.cjs` 另外做了两件与 Orca 原有逻辑有关的事：

- Windows 上 Orca 的启动代码会把 `userData` 重设为 `%APPDATA%\<应用名>`，除非命令行带 `user-data-dir`。Tide 在设置好数据目录后追加该开关，保证普通模式和 QA 模式都落在预期目录。
- `ORCA_*` 环境变量里的遥测 / 诊断开关保持打开（禁用）。

## 构建

前置条件（都已在本机验证）：

- 已安装 Orca 1.4.324 到 `%LOCALAPPDATA%\Programs\Orca`，openSkydive 0.3.3 到 `%LOCALAPPDATA%\openSkydive`
- `%LOCALAPPDATA%\electron\Cache` 下有 `electron-v45.8.2-win32-x64.zip`（或设置 `TIDE_ELECTRON_ZIP`）
- `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0\rcedit-x64.exe`（或设置 `TIDE_RCEDIT`）
- 系统 .NET Framework 4.x `csc.exe`，Python 3

```powershell
# 1) 组装：解压 Electron、复制 Orca 客户端与 openSkydive bridge、写入 Tide.cjs/engine.cjs/预加载/图标
python desktop/build.py outputs\Tide-Windows-x64        # 输出目录必须为空

# 2) 全量审计：打包条目与外部文件逐项核对 asar 头里的哈希
python desktop/audit.py outputs\Tide-Windows-x64 --full

# 3) 离线回放协议测试（不启动子进程、不需要模型或桌面）
node desktop\replay.cjs outputs\Tide-Windows-x64

# 4) 编译安装器 Install-Tide.exe 并生成 SHA256SUMS.txt
python desktop/installer.py outputs\Tide-Windows-x64
```

`build.py outputs\Tide-Windows-x64 --pack` 只重做第 1 步里的 asar 改写（修改 `desktop/` 下任意文件后使用）。

关于审计里的 4055：Orca 1.4.324 的 asar 头里有 4055 个条目标了 `unpacked`，但上游安装版的 `app.asar.unpacked` 里本来就没有这些文件（测试夹具和旧模块残留）。`audit.py --full` 会跳过它们并把数量钉死为 4055。

## 自检

真实引擎自检（安装器内部做的就是这件事）：

```powershell
$env:TIDE_QA_DIR='C:\temp\tide-qa'; $env:TIDE_SELF_CHECK='1'; $env:ORCA_BACKGROUND_LAUNCH='1'
.\Tide.exe
type C:\temp\tide-qa\Tide-smoke.json
```

流程：隐藏窗口启动 → 等主工作区出现 → 打开 Dive 面板 → 离线演练（`--fake`，不联网、不读屏、不点击）→ 自动应答两次确认 → 核对 4 步 / 2 次确认 / 2 条复核项 → 退出并写出 `Tide-smoke.json`。通过时形如：

```json
{"ok":true,"code":"desktop-and-bridge","version":"0.3.0","name":"Tide","isolated":true,"hidden":true}
```

`isolated` 表示 `userData` 确实落在 QA 目录，`hidden` 表示全程没有可见窗口。

回放测试覆盖：

- 7 类非法配置被拒（模式、目标应用、`--` 开头参数、原型链键、任意 provider、未同意、多行模型名）
- 暂停 → 继续、两次确认、确认 id 过期拒绝、重复应答拒绝、非本窗口任务的控制被拒、第二个任务被拒
- 断开 / 停止路径：`stopped`，不会自动重试

## 安装与回退

`Install-Tide.exe` 必须和 `Tide-Windows-x64` 目录放在一起。

- **双击**：确认 → 校验 15 个核心文件的 SHA-256 → `robocopy` 到 `%LOCALAPPDATA%\Programs\Tide\0.3.0-<asar 前 12 位>` → 在 `%LOCALAPPDATA%\Programs\Tide\Checks\<guid>` 这个隔离目录里后台自检（最多等 3 分钟）→ 通过后把 `Orca.lnk`、`openSkydive.lnk`、`Tide · 潮汐.lnk` 移入 `Shortcuts-<同一 id>` 备份目录，再创建指向新 `Tide.exe` 的 `Tide.lnk`。任何一步失败都不动快捷方式。
- **再运行一次**（桌面已是本版 `Tide.lnk`）：只恢复原快捷方式，把 `Tide.lnk` 移进备份，不删 Tide 或项目数据。
- **脚本模式**：`Install-Tide.exe --silent [--log=<文件>]`。退出码 0 成功，1 失败，2 已有另一个安装器在运行。

数据位置：

| 路径 | 内容 |
|---|---|
| `%APPDATA%\Tide` | 普通模式的数据目录（工作区、设置、Dive 状态） |
| `%LOCALAPPDATA%\Programs\Tide\<版本-id>` | 安装目录 |
| `%LOCALAPPDATA%\Programs\Tide\Shortcuts-<id>` | 被换下的旧快捷方式 |
| `%LOCALAPPDATA%\Programs\Tide\Checks\<guid>` | 安装时自检的隔离目录与 `Tide-smoke.json` |
| `%LOCALAPPDATA%\Orca\daemon-host-profiles\<hash>` | Orca 运行时的宿主副本机制（目录名沿用上游，Tide 每个数据目录会有自己的一份） |

## 边界

- 本目录只做「组装 + 最小必要改写」，不包含 Orca 或 openSkydive 的源码改动；两者均为独立的开源项目（MIT / Apache-2.0），许可见同目录的 `ORCA-LICENSE.txt`、`DIVE-LICENSE.txt` 与 `NOTICE.md`。
- 协议名、环境变量、内部目录名（如 `ORCA_USER_DATA_PATH`、`daemon-host-profiles`）仍保留 Orca 命名以维持兼容。
- Dive 面板只驱动 openSkydive 的 stdio 协议；真实云模型、真实桌面操作、本地听写与全双工语音仍需用户自行配置与验证，见仓库根目录的验证记录。
- 自动更新已关闭；升级 Tide 需要重新组装并再次运行安装器。
