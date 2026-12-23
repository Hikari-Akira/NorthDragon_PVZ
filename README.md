# 北地之龙 · 群友 OC 同人塔防（暂定名）

基于“潇洒的转转笔”绘制的《北地之龙》衍生同人小游戏，主要做给群友玩，采用类《植物大战僵尸》（PvZ）网格塔防玩法，**敌我双方全部使用群友 OC**（守方为各具特色的 OC，攻方为少量 OC 复制体原型 + 装备叠加）。

---

## 试玩首关

从「庭院初巡」开始。开局有 100 GP，足够部署第一名伊斯塔。可以点左上卡片再点中路草皮，也可以直接从卡槽拖到空格。她会自动向右射击。鼠标划过或点击泥地上的金币，每枚 25 GP，攒够后可补一名射手。守卫只能救场一次。右键取消选择，用铲子撤回返还一半 GP。空格暂停后仍然可以布阵，继续战斗才能捡金币。音效可在选项中静音。

图鉴使用制作人提供的原立绘，战场使用同一角色的 Q 版。旧的五路关卡和占位小龙保留在 F3 开发测试里。

## 快速开始（Windows）

> **Windows PowerShell 提示**：如果系统禁止运行 `npm.ps1`（报错 `PSSecurityException`），请在 PowerShell 中把 `npm` 换成 `npm.cmd`，或直接使用 Windows 命令提示符（CMD）运行 `npm`。

### 1. 安装依赖（首次或拉取更新后）
```bat
npm.cmd install
```
如果首次运行 `npm.cmd run dev` 提示找不到 Electron 二进制（Electron 45 不再默认自动下载），或国内直连 GitHub 超时，可在 PowerShell 中先使用国内镜像拉取一次：
```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
node node_modules/electron/install.js
```

### 2. 启动桌面客户端开发模式
```bat
npm.cmd run dev
```
> 若工作区父目录（如沙盒目录 `E:\work`）带有 `Low Mandatory Level` 权限限制导致 Electron 无法直接启动，可改用纯网页快速预览：
> ```bat
> npm.cmd run dev:web
> ```
> 然后用浏览器打开控制台显示的本地地址（默认 `http://localhost:5173/`）。

### 3. 运行全套自动化检查（每次提交前必跑）
```bat
npm.cmd run check
```
该命令依次检查：TypeScript 严格类型、ESLint 防错与架构边界、JSON 配置合法性与交叉引用、Vitest 自动化测试。

### 4. 构建 Windows 免安装桌面包
```bat
npm.cmd run pack:win
```
打包产物位于 `release/win-unpacked/`，可直接压缩发给群友解压运行（**勿将 `release/` 或 `node_modules/` 提交到 Git**）。注意：如果工作区父目录带有 `Low Mandatory Level` 沙盒权限限制，请把 `release/win-unpacked/` **复制到桌面或其他普通文件夹**后再双击 `NorthfieldDragonOC.exe` 测试。若打包时拉取二进制较慢，可在 PowerShell 中提前设置镜像：
```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
npm.cmd run pack:win
```

---

## 日常 Git 存档与 GitHub 备份

每次完成一个小功能并且 `npm.cmd run check` 全部通过后，建议及时存档：

```bat
git status
git add .
git commit -m "描述这次完成了什么功能"
git push
```

如果某次 AI 修改把游戏改乱了，可随时用 `git diff` 查看改动，或用 `git checkout -- .` / `git reset` 回到上一个稳定存档点。

---

## 目录导航

- `data/`：OC、装备与关卡 JSON 配置（`ocs/`、`equipment/`、`levels/`）
- `public/assets/`：立绘、挂件、音效等静态资源
- `src/`：游戏源码（核心模拟 `core/`、调度 `app/`、内容加载 `content/`、渲染 `render/`、界面 `ui/`）
- `electron/`：桌面端主进程、安全桥接 `preload` 与本地存档
- `tests/`：核心逻辑与全量配置校验测试
- `AGENTS.md`：给所有 AI 助手看的项目施工总则
- `docs/OC_SPEC.md`：OC / 装备 / 关卡 JSON 编写规范
- `docs/PROGRESS.md`：当前开发进度与下一步计划
