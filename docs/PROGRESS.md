# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 当前协作分工
- **制作人** 决定游戏方向、群友 OC 设定和审美取舍，试玩后做最终验收。制作人有新安排时，以最新安排为准。
- **Codex（GPT）主导研发**。负责玩法与美术方案、技术决策、阶段规划、关键代码和测试。日常技术取舍由 Codex 直接处理，涉及玩家体验的重大变化向制作人说明建议和理由。
- **Gemini（Antigravity）负责独立评审和具体交付**。按[当前任务单](GEMINI_TASKS.md)检查体验与接口，主动提出不同意见和改进建议，给出依据、影响与验证方法。可自行决定任务内的实现细节，完成自测并提供证据。
- **交接** 由 Codex 维护任务目标和验收标准，执行者更新完成项与实测结果。同一项改动由一方主写，另一方复核。Gemini 的交付由 Codex 复验，Codex 主写的核心逻辑可交 Gemini 独立回归。

## 当前阶段 · Phase 0B 战斗逻辑已通过自动验证，待接入客户端

- 0A.5 复验通过（`ece154e`）。桌面入口仍为静态庭院与部署预览，保留已修正的草坪边界、落子预览与费用不足行为。
- Codex 已完成 [战斗模拟](../src/core/battle.ts)、[指令与事件](../src/core/battleTypes.ts)、[帧时钟](../src/app/battleClock.ts) 和[配置校验](OC_SPEC.md)。固定 30 Tick/s，支持暂停布阵、50% 撤回、产费与磁吸、弹道、阻挡、单槽破甲、手工波次、逐行守卫和胜负。
- [整局测试](../tests/battle-replay.test.ts) 使用真实配置。测试关追加第 45、52 秒两次进攻。空场会输，示例阵容在第 2303 Tick（约 76.8 秒）获胜。相同种子与操作在 1x 60/24 帧、2x 10 帧下的快照和事件序列一致。`npm.cmd run check` 通过（7 个文件、38 项测试）。本轮未进行客户端实战和打包验收。
- **美术定位** 游戏内素材仍为占位。以群友各自的 OC 立绘为主要参考，减少对原作画风的依赖。制作人的 OC 暂用约 2.3 头身的平涂 C 版原表情作试绘参考（本机 `build-artifacts/art-studies/161-chibi-01/C.png`），微笑版仅留作对照。其他角色保留各自神态，整体画风待定。

## 下一步

- **Gemini** 按[任务单](GEMINI_TASKS.md)独立评审并接入真实战斗、输入、暂停与失焦、HUD、特效、重开和结算，交付实测证据与建议。
- **Codex** 复核意见和交付，修正规则问题，实测玩法后再推进 0C 阵容与关卡节奏。当前测试关仅供接入验证。

## 已记录的关键工程约束
- **本机存放偏好（Codex 与 Gemini 共用）** 项目产物默认放 E 盘。工作区外的试玩包、验收截图、报告和临时测试目录统一放在 `E:\北地之龙\` 下。测试时将临时目录与 Electron 的 `--user-data-dir` 指向 E 盘，完成后清理多余副本。需要主动向 C 盘写入项目文件时先征得制作人同意。
- 0A.5 本机试玩入口为 `E:\北地之龙\启动 0A.5 试玩.lnk`，使用独立的 `E:\北地之龙\试玩数据\`。直接运行 EXE 仍沿用 Electron 默认用户目录，原存档保持不变。
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- 仓库所在父目录 `E:\work` 存在 `Low Mandatory Level` 限制，桌面端独立测试需将 `release/win-unpacked/` 复制到工作目录外目录运行；`electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
