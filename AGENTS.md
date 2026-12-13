# AGENTS.md — 项目施工总则与多 AI 协作契约

本文档是所有 AI 助手（Antigravity、Codex 等）在本仓库工作的**唯一核心规范来源**。接手任何任务前，请先阅读本文件与 `docs/PROGRESS.md`。

---

## 1. 项目定位与核心原则

- **项目**：《北地之龙》（“潇洒的转转笔”绘制）衍生群友同人小游戏，Windows 桌面端。
- **体验基调**：轻松、解压、易上手、OC 辨识度高；**不追求硬核竞技、重度数值养成或复杂编辑器**。
- **纯 OC 约束**：敌我双方均使用 OC，**不引入无关第三方僵尸/杂兵素材**。
  - 守方：群友独立 OC，主打技能特色、梗与演出。
  - 攻方：少数 OC 作为 `clonePrototype`（复制体原型），配合单槽装备派生不同兵种。
- **反过度工程红线**：在真实需求出现前，**禁止**引入 React/Vue、复杂 ECS、通用脚本解释器、自动波次威胁预算、复杂装备养成、联机或安装器/自动更新。

---

## 2. 技术栈与目录职责（严格分层）

技术栈：`TypeScript (strict)` + `Vite` + `electron-vite` + `Electron` + `electron-builder` + 原生 `HTML/CSS` + `Canvas 2D` + `Vitest` + `Zod` + 轻量 `ESLint`。

| 目录 | 职责 | 严格边界 |
| :--- | :--- | :--- |
| `src/core/` | 纯战斗规则模拟（网格、产费、冷却、攻击、碰撞、胜负） | **禁止**引用 DOM、`window`、`document`、`localStorage`、`Math.random()`、`render/`、`ui/`、`app/`、`electron/`。必须可脱离浏览器跑测试。 |
| `src/app/` | 游戏主循环、暂停/倍速调度、输入坐标转换、存档协调 | 轻量调度，不承载复杂数值公式。 |
| `src/content/` | 通过 `import.meta.glob` 发现并加载 `data/`，用 `Zod` 校验并检查交叉引用 | 所有内容读取与路径解析的唯一入口。 |
| `src/render/` | Canvas 2D 绘制、`1600×900` 适配与 DPR 处理、微动效与无图占位渲染 | 只读取状态与消费视觉事件，禁止修改核心战斗状态。 |
| `src/ui/` | 原生 HTML/CSS 菜单、HUD、选卡、暂停/结算弹窗 | 通过指令请求 `app/`/`core/`，禁止直接篡改单位 HP/费用等核心状态。 |
| `electron/` | 窗口管理、`contextIsolation`、`preload` 安全接口、`userData` 存档 | 禁止开启 `nodeIntegration`；开发环境与打包环境必须使用独立存档目录。 |
| `data/` | `ocs/`、`equipment/`、`levels/` 三类 JSON 数据 | 永久使用稳定内部 ID；新增 OC 不得要求修改核心逻辑代码。 |
| `public/assets/` | 图片、音频等静态资源 | 统一使用相对路径 `./assets/...` 以兼容 `file://` 及中文/空格目录。 |
| `tests/` | 纯逻辑自动化测试 + `data/` 全量配置校验测试 | 新机制/新 `customHook` 必须附带测试。 |

---

## 3. 工程与设计硬规则

### 3.1 时间、随机性与事件
- **固定时间步长**：逻辑固定 `30 Tick/s`；2x 倍速推进 `60 Tick/s`，单 Tick 物理与规则完全一致。
- **随机性**：战斗内一切随机必须使用 `src/core/` 提供的可控种子 RNG，保证相同规则+配置+种子+操作序列可复现。
- **暂停与失焦**：仅在战斗进行中失焦自动暂停（并显示明确暂停遮罩）；暂停期间允许部署与撤回，冻结移动、攻击、产费与冷却倒计时。
- **视觉事件**：由 `core` 产出并排队累积，`render` 每帧消费并清空，避免低帧率或倍速下漏播/重复播放。

### 3.2 坐标体系
- 严格区分三层坐标：
  1. **网格坐标** `(row, col)`
  2. **逻辑世界坐标** `1600 × 900`（16:9 基准画布，支持等比缩放）
  3. **屏幕像素坐标**（结合 `getBoundingClientRect` 与 `devicePixelRatio` 准确反算）

### 3.3 技能与装备约束
- **技能模板化**：优先参数化复用通用模板（Phase 0 仅实现产费、弹道射手、阻挡三种基础模板）。
- **`customHook` 安全红线**：
  - JSON 仅允许引用代码里已注册的 `hookId`，严禁在 JSON 中放可执行脚本。
  - Hook 只能通过受限战斗上下文产生标准效果，严禁触碰渲染、存档或任意内部对象。
  - 必须有防无限连锁/递归触发上限与单元测试。
- **单装备槽规则**：
  - 裸装为“未装备”，不建空装备 JSON。
  - 超额伤害穿透装备作用于本体；护甲击破后立即移除对应属性倍率，同一装备仅触发一次破甲事件与奖励。

### 3.4 资源与存档安全
- **打包与断图验收**：无图时渲染带名称与血条的占位卡；**任何打包验证不得仅靠占位兜底过关**，必须同时验证至少 1 张真实图片正常加载与 1 个缺图角色占位显示。
- **存档安全**：存档存放在 Electron `userData`（dev/prod 隔离），带版本号、`save.json.bak` 备份与损坏保护，异常存档绝不覆盖原有有效进度。

---

## 4. 变更与验收规范

1. Windows PowerShell 下若 `npm.ps1` 受限，统一使用 `npm.cmd`。
2. 任何代码或配置修改完成后，提交前**必须**保证 `npm run check`（Windows 下 `npm.cmd run check`）全部通过。
3. 重大架构或数据格式变更时，同步更新 `AGENTS.md` 或 `docs/OC_SPEC.md`，并在 `docs/PROGRESS.md` 更新当前阶段进度。
4. 在 `docs/PROGRESS.md` 保持精简（约一页长度），历史记录交给 Git commit。
5. Git 提交规范：主 `Author` 始终保持仓库所有者配置（勿修改为虚构 AI 身份）；由 AI 协助完成并代为提交时，在 commit message 末尾添加 `Co-authored-by:` 标明实际使用的具体模型与工具（例如 `Co-authored-by: Gemini 4 Hydrogen (Antigravity) <noreply@northfield.local>`、`Co-authored-by: GPT / Codex <noreply@northfield.local>`）。
