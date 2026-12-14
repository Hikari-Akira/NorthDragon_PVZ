# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 当前所处阶段
- **Phase 0A：工程底座与最小客户端壳**（已完成技术验收，待首次 Git 提交）
- **下一阶段：Phase 0B — 纯战斗模拟层**

## Phase 0A 完成情况
- [x] Git 初始化（`main` 分支）与 `.gitignore` 配置
- [x] 核心文档落盘（`README.md`、`AGENTS.md`、`docs/OC_SPEC.md`、`docs/PROGRESS.md`）
- [x] 工具链初始化（TS 5.9 strict / Vite 8 / electron-vite 6 / Electron 45 / electron-builder 26 / ESLint / Vitest 5 / Zod 4）
- [x] `src/content/` 自动扫描与 Zod + 交叉引用校验 + `tests/` 9 项自动化测试
- [x] Electron 安全外壳（`contextIsolation` + 受限 `preload`）+ `1600×900` 自适应 Canvas + 真图/缺图双路径验证 + `userData` 隔离与 `.bak` 存档测试
- [x] 经典 PvZ 布局视觉重构（草坪石碑主菜单、OC 图鉴、昼间 5×9 草坪、木质选卡栏、铲子、波次进度条与 `F3` 隐藏调试面板）
- [x] `npm.cmd run check` 全绿，且已在 `E:\work` 沙盒目录之外的中文含空格路径下完成独立打包运行验证

## Phase 0B 准备事项
- 在 `src/core/` 实现固定 `30 Tick/s` 战斗模拟循环、5×9 网格、产费/弹道射手/阻挡三大模板、单装备槽破甲穿透、行末保底守卫并发保护、撤回 50% 返还与视觉事件队列。
- 为上述机制补齐确定性（相同种子与操作序列）自动化测试。

## 已记录的关键工程约束
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- `electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
