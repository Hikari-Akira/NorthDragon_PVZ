# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 制作人偏好与协作分工
- Gemini（Antigravity）主导后续开发，尤其是程序实现、调试与维护。Codex 默认协助美术方向、方案与代码评审、疑难排查，按制作人指定的任务参与实现。
- 第一关参考[明亮庭院试稿](reference/courtyard-ground.png)，左侧木屋、中间 5×9 草坪、右侧进场小路。保留清晰的行列，用专门的图像生成工具探索更精细的原创手绘场景。试稿仅供构图参考，正式美术待制作人确认。

## 当前所处阶段
- **Phase 0A 已提交**（界面预览基线 `22c30d6`）。工程底座保留，当前地图和主菜单仍是预览。
- **建议先确认战场画面**。按 `src/render/viewport.ts` 的 1600×900 画布、网格原点 (250, 160) 和单格 118×132 试排空场与多单位画面。底图和交互高亮分开绘制，避免 `drawLawnGrid` 的色块覆盖新地面。角色、卡槽和文字保持独立。

## Phase 0A 完成情况
- [x] Git 初始化（`main` 分支）与 `.gitignore` 配置
- [x] 核心文档落盘（`README.md`、`AGENTS.md`、`docs/OC_SPEC.md`、`docs/PROGRESS.md`）
- [x] 工具链初始化（TS 5.9 strict / Vite 8 / electron-vite 6 / Electron 45 / electron-builder 26 / ESLint / Vitest 5 / Zod 4）
- [x] `src/content/` 自动扫描与 Zod + 交叉引用校验 + `tests/` 9 项自动化测试
- [x] Electron 安全外壳（`contextIsolation` + 受限 `preload`）+ `1600×900` 自适应 Canvas + 真图/缺图双路径验证 + `userData` 隔离与 `.bak` 存档测试
- [x] 主菜单、OC 图鉴、草坪部署与撤回预览、波次进度条及 `F3` 调试面板
- [x] 据 Gemini 的验证，免安装包在 `E:\work` 外的中文含空格路径可以启动。Gemini 推测仓库内启动超时与目录权限有关。若再次遇到，请将整个 `release/win-unpacked/` 复制到工作目录外，再运行 `NorthfieldDragonOC.exe`，同时核对真图与缺图显示。

## Phase 0B 准备事项
- `src/app/gameApp.ts` 暂用 250 起始资源和固定 28% 进度。接入模拟时从关卡读取初始资源（测试关为 150），让战斗状态驱动进度、扣费和退款。
- 在 `src/core/` 实现固定 `30 Tick/s` 战斗模拟循环、5×9 网格、产费/弹道射手/阻挡三大模板、单装备槽破甲穿透、行末保底守卫并发保护、撤回 50% 返还与视觉事件队列。
- 为上述机制补齐确定性（相同种子与操作序列）自动化测试。

## 已记录的关键工程约束
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- `electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
