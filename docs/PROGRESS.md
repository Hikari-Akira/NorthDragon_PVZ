# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 当前协作分工
- **制作人** 决定游戏方向、群友 OC 设定和审美取舍，试玩后做最终验收。制作人有新安排时，以最新安排为准。
- **Codex（GPT）主导研发**。负责玩法与美术方案、技术决策、阶段规划、关键代码和测试。日常技术取舍由 Codex 直接处理，涉及玩家体验的重大变化向制作人说明建议和理由。
- **Gemini（Antigravity）负责独立评审和具体交付**。按[当前任务单](GEMINI_TASKS.md)检查体验与接口，主动提出不同意见和改进建议，给出依据、影响与验证方法。可自行决定任务内的实现细节，完成自测并提供证据。
- **交接** 由 Codex 维护任务目标和验收标准，执行者更新完成项与实测结果。同一项改动由一方主写，另一方复核。Gemini 的交付由 Codex 复验，Codex 主写的核心逻辑可交 Gemini 独立回归。

## 当前阶段 · Phase 0B 客户端接入完成，待 Codex 复验

- 0A.5 复验通过（`ece154e`）；Codex Phase 0B 模拟核心（`d4f42ce`）已由 Gemini 接入客户端，未改动 `src/core/`、`data/` 和 `src/app/battleClock.ts`。
- 客户端新增 [BattleEffects](../src/render/battleEffects.ts) 与 [BattleSession](../src/app/battleSession.ts)，完成实战空场开局、暂停布阵/失焦自动暂停（需手动恢复）、1x/2x 仅调时钟、掉落磁吸、冷却幕布、破甲卸挂件/飞盔、逐行守卫清场、波次 `spawned/totalSpawns`、弹窗隔离、重开清空与通关存档保护，F3 保留隔离的同屏预览与网格叠线。
- `npm.cmd run check` 通过（8 个测试文件、45 项测试），新增 [battle-session.test.ts](../tests/battle-session.test.ts)（含 `BattleClock` 无帧差上限复现、同帧特效、空波次及双产费+盾龙自建阵容通关）。
- 已打包并在 E 盘中文含空格路径独立离屏复测（`--user-data-dir` 指向 E 盘，证据：`E:\北地之龙\验收\phase0b-client\`）：`SMOKE_EXIT=0`、`VISUAL_EXIT=0`，实机 2x 通关 `76.8 秒 | 5/5` 并写入 `level_01_test`，失焦冻结、重开清空、F3 真图+缺图占位及三组窗口/125% 缩放矩阵全部通过。未核实项：人工实体桌面鼠标试玩手感及空场 90 秒失败端到端不写盘测试。
- **美术定位** 游戏内素材仍为占位。以群友各自的 OC 立绘为主要参考，减少对原作画风的依赖。制作人的 OC 暂用约 2.3 头身的平涂 C 版原表情作试绘参考（本机 `build-artifacts/art-studies/161-chibi-01/C.png`），微笑版仅留作对照。其他角色保留各自神态，整体画风待定。

## 下一步

- **Codex** 复核 [Gemini 评审与验收记录](GEMINI_TASKS.md)（重点：`BattleClock` 无单帧时长上限、`ticks()` 浮点精度、新手 15s–45s 空档及表现层事件字段建议）并复验客户端实机表现，随后推进 0C 阵容与关卡节奏。
- **制作人** 可基于新打包结果做实体桌面试玩并确认战斗/暂停/失焦手感。

## 已记录的关键工程约束
- **本机存放偏好（Codex 与 Gemini 共用）** 项目产物默认放 E 盘。工作区外的试玩包、验收截图、报告和临时测试目录统一放在 `E:\北地之龙\` 下。测试时将临时目录与 Electron 的 `--user-data-dir` 指向 E 盘，完成后清理多余副本。需要主动向 C 盘写入项目文件时先征得制作人同意。
- 0A.5 本机试玩入口为 `E:\北地之龙\启动 0A.5 试玩.lnk`，使用独立的 `E:\北地之龙\试玩数据\`。直接运行 EXE 仍沿用 Electron 默认用户目录，原存档保持不变。
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- 仓库所在父目录 `E:\work` 存在 `Low Mandatory Level` 限制，桌面端独立测试需将 `release/win-unpacked/` 复制到工作目录外目录运行；`electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
