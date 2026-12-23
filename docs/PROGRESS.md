# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 当前协作分工

- 制作人决定角色名、设定和游戏方向。制作人的 OC 叫**伊斯塔**，射手是职业。未经制作人确认，不另起角色名、不补写背景。
- Codex 主导设计、开发与自检。Gemini 按[任务单](GEMINI_TASKS.md)参与具体实现。小改动在开发中自行验证，有明显体验变化时再集中展示。

## 当前阶段 · Phase 0C.3 修订完成，待 Codex 复核

- 已完成 0C.3 源码改造（详见[任务单](GEMINI_TASKS.md)）：[伊斯塔](../data/ocs/oc_161.json) `attackIntervalSec` 调至 `1.7`、复制体 `baseSpeed` 调至 `32`；[庭院初巡](../data/levels/level_01_test.json) 增至 5 名（`7 / 24 / 43(末波) / 46.5 / 50` 秒），单路单卡、手动拾取与一次守卫不变。
- 新增可选 `majorWave` 标记和共用计算模块 [waveProgress.ts](../src/core/waveProgress.ts)，进度条改为纯时间游标与大波旗帜（临近高亮、到达升旗，胜利才走满），预警与配乐共用同一大波节点；战斗中移除逐敌刻度与“击退 x/y”。
- 新增原创循环配乐 [courtyardMusic.ts](../src/render/courtyardMusic.ts)（仅 `level_01_test`，复用 `BattleSound` 总线与 AudioContext，末波加轻打击乐，支持暂停/失焦淡出、静音立即生效及重开不叠音）。
- `npm.cmd run check` 通过（9 个测试文件、56 项测试）；已同步 [electron/main.ts](../electron/main.ts) 的 5 敌断言但未重新打包试玩包，真实听感与旧版 `0C.2` 试玩入口不变（`E:\北地之龙\启动 0C.2 试玩.lnk` 仍指向旧包）。

## 下一步

- **Gemini** 已完成四项[修订](GEMINI_TASKS.md)（配乐延迟就绪淡入、102 帧大波预警置顶、末波升旗后显示“最后一波”、按关卡预编译波次表且每帧仅计算一次），保留现有数值，`npm.cmd run check` 通过（9 个测试文件、57 项测试）。
- **Codex** 复核修订提交并按需打包验证真实听感与桌面试玩。

## 已记录的关键工程约束
- **本机存放偏好（Codex 与 Gemini 共用）** 项目产物默认放 E 盘。工作区外的试玩包、验收截图、报告和临时测试目录统一放在 `E:\北地之龙\` 下。测试时将临时目录与 Electron 的 `--user-data-dir` 指向 E 盘，完成后清理多余副本。需要主动向 C 盘写入项目文件时先征得制作人同意。
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- 仓库所在父目录 `E:\work` 存在 `Low Mandatory Level` 限制，桌面端独立测试需将 `release/win-unpacked/` 复制到工作目录外目录运行；`electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
