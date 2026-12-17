# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 当前协作分工
- **制作人** 决定游戏方向、群友 OC 设定和审美取舍，试玩后做最终验收。制作人有新安排时，以最新安排为准。
- **Codex（GPT）主导研发**。负责玩法与美术方案、技术决策、阶段规划、关键代码和测试。日常技术取舍由 Codex 直接处理，涉及玩家体验的重大变化向制作人说明建议和理由。
- **Gemini（Antigravity）负责具体交付**。按[当前任务单](GEMINI_TASKS.md)实现、调试、自测并提供实机证据。可自行决定任务内的实现细节。发现方案不可行或需调整范围时，写明复现步骤、影响及替代方案，继续处理不受影响的部分。
- **交接** 由 Codex 维护任务目标和验收标准，执行者更新完成项与实测结果。同一项改动由一方主写，另一方复核。Gemini 的交付由 Codex 复验，Codex 主写的核心逻辑可交 Gemini 独立回归。

## 当前阶段 · Phase 0A.5 整改完成，待 Codex 复验
- 已按[部署交互修正与复测](GEMINI_TASKS.md)完成整改（保留[手绘庭院](../public/assets/backgrounds/courtyard-ground.png)风格与原稿参照 `docs/reference/courtyard-ground-candidate.png`）：校准棋盘内域草坪接缝、`F3` 增加网格叠加开关、部署预览改为四态严格互斥（格内虚影 / 不可部署红框 / 网格外随光标图标 / 无残留），并修复费用不足选卡取消与卡槽闪烁提示。
- **当前交接给 Codex** 复核底图对齐、交互互斥与打包验收结果，通过后再由制作人启动桌面对接实机手感；暂未进入 Phase 0B。

## 已核实的基线
- `npm.cmd run check` 通过（4 个测试文件、13 项自动化测试，含新增 `tests/preview-interaction.test.ts` 对表内坐标、内外接缝 `±1` px、预览状态互斥及 `150 -> 50 -> 200 -> 空点 -> 50 -> 100 -> 铲子 -> 125` 闭环回归）。
- 已打包 `npm.cmd run pack:win` 并复制到工作区外 `%TEMP%\北地之龙 整改验收` 执行离线验证：`--smoke-check` 退出码 `0`；`--verify-visuals` 在 `1280x720@100%`（`DPR: 1.00`）、`1024x640@100%`（`DPR: 1.00`）及 `1280x800@125%`（`DPR: 1.25`）三组条件下全部通过（`previewExclusivityOk` 与五项矩阵检查均为 `true`，真图、灰石盾龙缺图占位及菜单留白安全有效；`125%` 缩放下因单 CSS 像素约对应 `1.5625` 逻辑像素，桌面接缝采样使用 `±2` 逻辑像素）。
- 整改后 8 张实机截图与报告保存在本机 `C:\Users\Lenovo\.gemini\antigravity\brain\8346e3a3-f93c-4c5c-ab8a-4bd485168189\screenshots_v2\`（`verification_report.json` 及前后对比 `phase0a5_fix_review.md`）。原版基线仍保留在同目录下的 `screenshots\`。
- 已知未实测项：以上截图与缩放验证均在 Electron 离屏模式下完成，实体桌面窗口的人工鼠标点击手感待制作人在工作区外双击复查。

## Phase 0B 分工预案（尚未开始）
- **Codex 先交付** 可脱离客户端运行的 `src/core/` 战斗模拟及测试。先定指令、状态和事件接口，验证固定 30 Tick/s、5×9 部署、50% 撤回返还、暂停和可复现性，再补齐三类技能、波次、单槽破甲、行末守卫与胜负。
- **Gemini 后续按新任务单接入** 输入、HUD、动画事件与关卡展示，复测倍速、重开、窗口适配和打包。费用、冷却、伤害与胜负均以核心状态为准。

## 已记录的关键工程约束
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- 仓库所在父目录 `E:\work` 存在 `Low Mandatory Level` 限制，桌面端独立测试需将 `release/win-unpacked/` 复制到工作目录外目录运行；`electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
