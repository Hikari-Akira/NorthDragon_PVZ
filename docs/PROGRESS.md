# 开发进度交接页（PROGRESS）

> 本文件始终保持精简（约一页），只记录当前阶段、已落地能力和下一步动作；完整修改历史请查看 Git 提交记录。

## 制作人偏好与协作分工
- Gemini（Antigravity）主导后续开发，尤其是程序实现、调试与维护。Codex 默认协助美术方向、方案与代码评审、疑难排查，按制作人指定的任务参与实现。
- 庭院昼间手绘底图方向已获制作人认可并入库（[courtyard-ground.png](../public/assets/backgrounds/courtyard-ground.png)）；另行制作了配套主菜单背景、示范角色、行末守卫、装备与木质/羊皮纸 UI 套件。

## 当前所处阶段
- **Phase 0A.5 视觉重构已完成，待制作人与 Codex 验收后进入 Phase 0B**。
- **验收截图目录**：`C:\Users\Lenovo\.gemini\antigravity\brain\8346e3a3-f93c-4c5c-ab8a-4bd485168189\screenshots\`（含 6 张实机截图与 `verification_report.json`）。

## Phase 0A + 0A.5 完成情况
- [x] 工程底座、Git/GitHub 同步、Zod 全量配置校验、`userData` 隔离与 `.bak` 存档测试（`npm.cmd run check` 全绿，9 项测试通过）。
- [x] 独立资产接入：`public/assets/backgrounds/`（庭院底图与主菜单）、`public/assets/ocs/`（蓝龙哨兵、琥珀产费龙、夜鳞斥候纯复制体）、`public/assets/equipment/`（铁皮水桶盔）、`public/assets/ui/`（木纹/羊皮纸平铺贴图、太阳龙晶、铲子、守卫小车、波次旗）。
- [x] 图层与 UI 重构：去掉 `drawLawnGrid` 实色底块与主界面说明文字，调试信息与场景切换（`空场 / 同屏`）收进 `F3`；实现脚底阴影对齐、有图隐藏常驻名牌、缺图保留名牌血条、纯复制体原型独立渲染，以及从关卡读取初始资源 `150`。
- [x] 打包与跨分辨率验证：已通过 `npm.cmd run pack:win` 构建并将 `release/win-unpacked/` 复制到工作目录外中文含空格路径独立启动，完成真图/缺图检查、`1280×720` 与 `1024×640` 双窗口网格点击/撤回及留白防误触验证。

## Phase 0B 准备事项
- 在 `src/core/` 实现固定 `30 Tick/s` 战斗模拟循环、5×9 网格、产费/弹道射手/阻挡三大模板、单装备槽破甲穿透、行末保底守卫并发保护、撤回 50% 返还与视觉事件队列。
- 让关卡状态实际驱动波次进度、实时扣费/产费与胜负结算，并补齐确定性（相同种子与操作序列）自动化测试。

## 已记录的关键工程约束
- 本机环境为 Windows + Node `v26.13.0` + npm `11.20.0`；PowerShell 下统一使用 `npm.cmd`。
- TypeScript 固定在 `5.9.x` 以兼容 `typescript-eslint`。
- Electron 45 需按需执行 `node node_modules/electron/install.js` 拉取二进制；网络受限时使用 `npmmirror` 镜像（`ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`）。
- 仓库所在父目录 `E:\work` 存在 `Low Mandatory Level` 限制，桌面端独立测试需将 `release/win-unpacked/` 复制到工作目录外目录运行；`electron/preload.ts` 仅暴露受限接口，dev（`saves-dev`）与 prod（`saves`）存档物理隔离。
