# Gemini 任务 · Phase 0B 战斗接入与独立评审

**当前状态**　Codex 已交付可独立模拟的战斗和帧时钟。桌面入口仍显示 0A.5 静态庭院。本轮由 Gemini（Antigravity）负责把测试关接入客户端，Codex 复验，制作人最终试玩。

## 1. 先独立评审，欢迎提出不同意见

先读 [AGENTS.md](../AGENTS.md)、[进度页](PROGRESS.md)、[数据说明](OC_SPEC.md) 和 [整局回放测试](../tests/battle-replay.test.ts)。请先从自己的判断出发检查玩法和接口，尤其关注以下问题。

- 不看攻略的新玩家，什么时候能看懂第一波、产费和守卫的作用？有哪些时段会只剩等待？用具体的秒数、资源余额或操作举例。
- 尝试找出一种会让战斗出现意外结果的操作，优先检查快速暂停、失焦、同 Tick 击破装备或重开。发现实际缺陷时补一个最小复现或失败用例。没有复现也可说明检查过的范围。
- 接口是否缺少表现层必须知道的信息？例如两帧之间已经死亡的单位，能否准确播出受击和破甲？请说明最小改法及代价。也可以提出这里没有列出的建议。

将最有价值的判断写在本页末尾，区分实测事实和个人建议。可以质疑现有决策，无需凑问题数。评审完直接推进下方可独立完成的接入工作。不确定的数值、战斗规则及数据格式改动交回 Codex 评估，避免在界面里补一套规则。

## 2. 接入现有庭院

参考 [Battle](../src/core/battle.ts)、[指令与状态](../src/core/battleTypes.ts)、[BattleClock](../src/app/battleClock.ts)。主要修改 `src/app/`、`src/render/`、`src/ui/` 和相关测试。沿用现有占位美术，制作人 OC 试绘不进发行包。

```ts
import { Battle } from '@/core/battle';
import { BattleClock } from '@/app/battleClock';

const battle = new Battle(content, 'level_01_test', 2026);
const clock = new BattleClock(battle);
// 同一场战斗只创建一次。每个 requestAnimationFrame 按下列顺序取数。
clock.frame(nowMs, speedMultiplier);
const state = battle.snapshot();
const events = battle.drainEvents();
```

- [ ] 点击开始进入空场战斗，F3 如保留同屏验收场景应与实战隔离。旧 `previewState` 的扣费、退款和预设角色仅用于预览。不要启动第二条渲染循环。
- [ ] 选择、悬停、铲子归客户端。落子发送 `battle.command({ type: 'deploy', cardId, row, col })`，撤回用 `withdraw` 加行列，磁吸用 `collect` 加逻辑世界坐标 `x, y`。处理返回的 `ok` 或具体拒绝原因。冷却剩余步数取 `state.cooldownTicks[cardId] ?? 0`。费用不足、冷却中的卡清掉旧选择，保留 0A.5 的单一预览和准确落点。
- [ ] 明确区分可布阵的暂停与挡住操作的菜单。暂停/恢复用 `{ type: 'setPaused', paused: true/false }` 并调用 `clock.resetTime()`。只在战斗运行中失焦自动暂停，显示可见提示，重新聚焦后由玩家恢复。菜单、图鉴、设置及结算不穿透。1x/2x 仅改变时钟传参。
- [ ] 用快照驱动真实的单位、攻防血量、弹道、装备、掉落、资源、守卫、波次和结算。行列从 0 开始，`x` 已是世界横坐标。守方按 `cardId` 查配置，攻方按 `prototypeId` 查，`equipmentId === null` 时撤掉挂件。进度可用 `spawned / totalSpawns` 并标明出场数，注意空波次。
- [ ] 每帧只取一次事件，同帧全部处理。受击、击破、死亡等事件自带坐标，不能假定对象还活着。破甲资源由核心结算。重开时新建 Battle 和时钟，清掉旧选择、特效、掉落与结算状态。失败和重开不写通关，遵守现有存档保护。

## 3. 验收与交付

- [ ] 用真实关卡复现两个结果。空场不操作应失败。胜利样例按玩家视角从 1 数，开局在第 1 行第 1 列放琥珀小龙，第 3 行第 1 列放北地星龙。约第 27 秒和第 43 秒分别在第 2 行和第 4 行第 1 列放星龙。精确回放见测试，正常速度约 77 秒。另请尝试自己的阵容，不将这套打法写死。
- [ ] 检查 1x/2x、暂停布阵、切出窗口后恢复、连点铲除、重开、同帧事件和 0A.5 边界回归。区分自动验证和实际鼠标试玩，补输入与调度测试。
- [ ] 运行 `npm.cmd run check` 和 `npm.cmd run pack:win`。在 E 盘工作区外中文含空格路径独立启动，使用独立的 E 盘 `--user-data-dir`。同屏验证一张真图及带名称、血条的缺图占位，检查 1280×720、1024×640 和 125% 页面缩放。证据放在 `E:\北地之龙\验收\` 下的新目录，不覆盖旧试玩版。
- [ ] 在本页更新实测结果、建议、问题和证据路径，在进度页标为待复验。按仓库约定报告实际模型、提交号及同步状态，不猜测模型版本。

## Gemini 反馈

待执行者填写。
